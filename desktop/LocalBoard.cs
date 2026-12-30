using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Npgsql;

namespace Shortlist.Windows;

sealed class LocalBoard(string home)
{
    public string Data => Path.Combine(home, "board");
    public string Backups => Path.Combine(home, "backups");
    public string Profile => Path.Combine(home, "webview");
    string Db => Path.Combine(Data, "db");
    string Tool(string name) => Path.Combine(AppContext.BaseDirectory, "pgsql", "bin", name + ".exe");
    static readonly string[] Secrets = ["owner.dpapi", "database.dpapi"];
    bool running;
    WebApplication? service;
    public string Token { get; private set; } = "";
    public string Origin => service!.Urls.Single();
    public Func<Task<string?>>? PickModel { private get; set; }

    static void PrivateFolder(string path)
    {
        var dir = Directory.CreateDirectory(path);
        if (dir.Attributes.HasFlag(FileAttributes.ReparsePoint)) throw new IOException("Unexpected data link.");
        var acl = new DirectorySecurity();
        acl.SetAccessRuleProtection(true, false);
        acl.AddAccessRule(new FileSystemAccessRule(WindowsIdentity.GetCurrent().User!,
            FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
            PropagationFlags.None, AccessControlType.Allow));
        dir.SetAccessControl(acl);
    }

    static string ReadSecret(string path) => Encoding.Unicode.GetString(ProtectedData.Unprotect(
        Convert.FromHexString(File.ReadAllText(path).Trim()), null, DataProtectionScope.CurrentUser));

    static string CreateSecret(string path)
    {
        var value = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var protectedBytes = ProtectedData.Protect(Encoding.Unicode.GetBytes(value), null, DataProtectionScope.CurrentUser);
        File.WriteAllText(path, Convert.ToHexString(protectedBytes));
        return value;
    }

    static void CheckClosed(string path)
    {
        if (File.Exists(Path.Combine(path, "db", "postmaster.pid")))
            throw new IOException("The database is in use. Close Shortlist and the old local server before copying a board.");
        if (File.ReadAllText(Path.Combine(path, "db", "PG_VERSION")).Trim() != "17")
            throw new IOException("This version requires PostgreSQL 17.");
        foreach (var file in Secrets) _ = ReadSecret(Path.Combine(path, file));
        if (!Directory.Exists(Path.Combine(path,"keys"))) throw new IOException("Missing board keys.");
    }

    static void CopyTree(string from, string to)
    {
        if (File.GetAttributes(from).HasFlag(FileAttributes.ReparsePoint))
            throw new IOException("Linked files are not supported in a backup.");
        if (!Directory.Exists(from)) { File.Copy(from, to); return; }
        Directory.CreateDirectory(to);
        foreach (var entry in Directory.EnumerateFileSystemEntries(from))
            CopyTree(entry, Path.Combine(to, Path.GetFileName(entry)));
    }

    static void CopyBoard(string from, string to)
    {
        CheckClosed(from);
        Directory.CreateDirectory(to);
        foreach (var entry in Secrets.Concat(["keys","db"]))
            CopyTree(Path.Combine(from,entry), Path.Combine(to,entry));
        CheckClosed(from);
        CheckClosed(to);
    }

    public void Prepare(string? legacy)
    {
        PrivateFolder(home);
        Directory.CreateDirectory(Backups);
        if (Directory.Exists(Data)) return;
        if (Directory.EnumerateDirectories(Backups, "before-restore-*").Any())
            throw new IOException("Incomplete recovery. Keep the before-restore snapshot in " + Backups + " and recover the board before reopening.");
        var stage = Path.Combine(home, "new-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(stage);
        if (legacy != null && Directory.Exists(legacy)) CopyBoard(legacy, stage);
        else
        {
            Directory.CreateDirectory(Path.Combine(stage, "keys"));
            CreateSecret(Path.Combine(stage, Secrets[0]));
            string password = CreateSecret(Path.Combine(stage, Secrets[1]));
            var init = Path.Combine(stage, "init");
            try
            {
                File.WriteAllText(init, password + "\n");
                Run("initdb", "-D", Path.Combine(stage,"db"), "-U", "postgres", "--auth=scram-sha-256",
                    "--pwfile=" + init, "-E", "UTF8", "--locale=C");
            }
            finally { File.Delete(init); }
        }
        Directory.Move(stage, Data);
    }

    public string Backup()
    {
        var target = Path.Combine(Backups, DateTime.Now.ToString("yyyy-MM-dd_HH-mm-ss-fff"));
        CopyBoard(Data, target + ".partial");
        Directory.Move(target + ".partial", target);
        return target;
    }

    public void Restore(string folder)
    {
        if (Path.GetDirectoryName(Path.GetFullPath(folder)) != Backups || folder.EndsWith(".partial"))
            throw new IOException("Choose a complete snapshot from this board's backup folder.");
        var stage = Path.Combine(home, "restore-" + Guid.NewGuid().ToString("N"));
        CopyBoard(folder, stage);
        CheckClosed(Data);
        var previous = Path.Combine(Backups, "before-restore-" + Guid.NewGuid().ToString("N"));
        Directory.Move(Data, previous);
        try { Directory.Move(stage, Data); }
        catch { Directory.Move(previous, Data); throw; }
    }

    int Run(string name, params string[] args)
    {
        var start = new ProcessStartInfo(Tool(name)) {
            WorkingDirectory = home, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        foreach (var arg in args) start.ArgumentList.Add(arg);
        using var process = Process.Start(start)!;
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        if (!process.WaitForExit(120000)) throw new TimeoutException(name + " took too long.");
        if (process.ExitCode != 0 && !(args.Contains("status") && process.ExitCode == 3))
            throw new IOException(name + " failed. Check disk space and database.log in " + home);
        return process.ExitCode;
    }

    async Task<string> StartDatabase()
    {
        var password = ReadSecret(Path.Combine(Data, Secrets[1]));
        int port;
        if (Run("pg_ctl", "-D", Db, "status") == 0)
        {
            // A previous host can exit before it has stopped its cluster.
            port = int.Parse(File.ReadLines(Path.Combine(Db, "postmaster.pid")).ElementAt(3));
        }
        else
        {
            using var socket = new TcpListener(IPAddress.Loopback, 0);
            socket.Start();
            port = ((IPEndPoint)socket.LocalEndpoint).Port;
            socket.Stop();
            Run("pg_ctl","-D",Db,"-w","-l", Path.Combine(home, "database.log"),
                "-o", $"-h 127.0.0.1 -p {port}", "start");
        }
        running = true;
        var config = new NpgsqlConnectionStringBuilder {
            Host = "127.0.0.1", Port = port, Database = "postgres", Username = "postgres",
            Password = password, Pooling = false, Timeout = 8, SslMode = SslMode.Disable,
            RequireAuth = "ScramSHA256"
        };
        await using var connection = new NpgsqlConnection(config.ToString());
        await connection.OpenAsync();
        foreach (var db in new[] { "shortlist", "shortlist_member_owner" })
        {
            await using var check = new NpgsqlCommand("SELECT 1 FROM pg_database WHERE datname=$1", connection);
            check.Parameters.AddWithValue(db);
            if (await check.ExecuteScalarAsync() == null)
            {
                await using var create = new NpgsqlCommand("CREATE DATABASE " + db, connection);
                await create.ExecuteNonQueryAsync();
            }
        }
        config.Database = "shortlist";
        config.Pooling = true;
        return config.ToString();
    }

    public async Task Start(bool offline)
    {
        Token = ReadSecret(Path.Combine(Data, Secrets[0]));
        var digest = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Token)));
        service = await ShortlistHost.Create([], new() {
            ["ConnectionStrings:Shortlist"] = await StartDatabase(),
            ["SHORTLIST_STORAGE"] = "relational",
            ["SHORTLIST_MEMBERS"] = "{\"owner\":\"" + digest + "\"}",
            ["SHORTLIST_KEYRING"] = Path.Combine(Data, "keys"),
            ["JOBICY_ENABLED"] = offline ? "false" : "true"
        });
        MapModelSettings(service);
        MapJobCache(service);
        await service.StartAsync();
        if (!Origin.StartsWith("http://127.0.0.1:", StringComparison.Ordinal))
            throw new InvalidOperationException("Unexpected server address.");
    }

    // Explanations may quote a resume. Protect them like other local private data.
    void MapJobCache(WebApplication app)
    {
        const string route = "/api/v1/desktop/job-cache";
        var path = Path.Combine(Data, "job-fit.dpapi");
        app.MapGet(route, () => {
            try
            {
                if (File.Exists(path))
                    return Results.Bytes(ProtectedData.Unprotect(File.ReadAllBytes(path), null,
                        DataProtectionScope.CurrentUser), "application/json");
            }
            catch (CryptographicException) { }
            return Results.Ok(new Dictionary<string,string>());
        });
        app.MapPut(route, (Dictionary<string,string> entries) => {
            if (entries.Count > 600 || entries.Any(e => e.Key.Length != 64 || e.Value is not { Length: <= 4096 }))
                return Results.BadRequest();
            var bytes = ProtectedData.Protect(JsonSerializer.SerializeToUtf8Bytes(entries), null,
                DataProtectionScope.CurrentUser);
            lock (entriesLock)
            {
                File.WriteAllBytes(path + ".tmp", bytes);
                File.Move(path + ".tmp", path, true);
            }
            return Results.NoContent();
        });
    }
    readonly object entriesLock = new();

    // Desktop origins change on every launch. Keep the user's model choice
    // separate from their documents, snapshots and temporary writing instructions.
    sealed record ModelChoice(string Engine, string Model)
    {
        public bool Valid() => Engine == "off" ? Model == "" :
            Engine is "ollama" or "llama" && !string.IsNullOrWhiteSpace(Model) &&
            Model.Length <= 1024 && !Model.Any(char.IsControl);
    }

    void MapModelSettings(WebApplication app)
    {
        var path = Path.Combine(home, "model.json");
        const string route = "/api/v1/desktop/model";
        // The client cannot supply a path. Only inspect the file the user chose.
        app.MapPost(route + "/browse", async Task<IResult> () => {
            if (PickModel == null) return Results.NotFound();
            var file = await PickModel();
            if (file == null) return Results.NoContent();
            if (!file.EndsWith(".gguf", StringComparison.OrdinalIgnoreCase)) return Results.BadRequest();
            try
            {
                using var stream = File.Open(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                var header = new byte[4];
                if (stream.Length < 24 || stream.Read(header) != 4 || !header.AsSpan().SequenceEqual("GGUF"u8))
                    return Results.BadRequest();
                return Results.Ok(new { file });
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                return Results.BadRequest();
            }
        });
        app.MapGet(route, () => {
            try
            {
                if (File.Exists(path) && JsonSerializer.Deserialize<ModelChoice>(File.ReadAllText(path)) is { } saved && saved.Valid())
                    return saved;
            }
            catch (JsonException) { }
            return new ModelChoice("off", "");
        });
        app.MapPut(route, (ModelChoice choice) => {
            if (!choice.Valid()) return Results.BadRequest();
            File.WriteAllText(path + ".tmp", JsonSerializer.Serialize(choice));
            File.Move(path + ".tmp", path, true);
            return Results.NoContent();
        });
    }

    public async Task Stop()
    {
        try
        {
            if (service != null) { await service.StopAsync(); await service.DisposeAsync(); }
        }
        finally
        {
            Token = "";
            service = null;
            if (running)
            {
                Run("pg_ctl","-D", Db, "-m","fast","-w","stop");
                running = false;
            }
        }
    }
}
