using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;

record Workspace(string Id, NpgsqlDataSource Db, IDataProtector? Protector)
{
    public string Seal(string body) => Protector?.Protect(body) ?? body;
    public string Open(string body) => Protector?.Unprotect(body) ?? body;
}

sealed class Accounts : IAsyncDisposable
{
    readonly Dictionary<string, Workspace> members = new(StringComparer.OrdinalIgnoreCase);
    public IEnumerable<NpgsqlDataSource> Databases => members.Values.Select(w => w.Db);
    public bool Enabled => members.Count != 0;
    static string Digest(string key) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key)));

    public static void Issue()
    {
        var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        Console.WriteLine("Private access key (store in password manager): " + key);
        Console.WriteLine("Server digest: " + Digest(key));
    }

    public async Task Initialize(string connectionString, string? configuration, IDataProtectionProvider provider, CancellationToken ct)
    {
        var builder = new NpgsqlConnectionStringBuilder(connectionString);
        var root = builder.Database;
        if (root == null || root.Contains("_member_", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("A member database cannot be the primary database.");
        if (configuration == null) return;
        var entries = JsonSerializer.Deserialize<Dictionary<string, string>>(configuration);
        if (entries is not { Count: > 0 and <= 20 } || !Regex.IsMatch(root, "^[a-z0-9_]{1,30}$"))
            throw new InvalidOperationException("Invalid private workspace configuration.");
        foreach (var (id, hash) in entries)
        {
            if (!Regex.IsMatch(id, @"\A[a-z0-9_]{1,20}\z") || !Regex.IsMatch(hash, @"\A[0-9a-fA-F]{64}\z"))
                throw new InvalidOperationException("Invalid member ID or access digest.");
            builder.Database = root + "_member_" + id;
            var db = NpgsqlDataSource.Create(builder.ConnectionString);
            members.Add(hash, new(id, db, provider.CreateProtector("Shortlist.Resume.v1", builder.Database)));
            // Never adopt a pre-existing personal board as an account.
            await using var guard = db.CreateCommand("""
                SELECT to_regclass('public.board') IS NULL OR to_regclass('public.member_state') IS NOT NULL
                """);
            if (await guard.ExecuteScalarAsync(ct) is not true) throw new InvalidOperationException("Expected an empty member database.");
            await using var init = db.CreateCommand("""
                CREATE TABLE IF NOT EXISTS public.member_state (
                    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), deleted boolean NOT NULL DEFAULT false);
                INSERT INTO public.member_state(singleton) VALUES (true) ON CONFLICT DO NOTHING;
                """);
            await init.ExecuteNonQueryAsync(ct);
            await new BoardStore(db).Initialize(ct);
            await RowSchema.Initialize(db, true, ct);
        }
    }

    public async Task Authorize(HttpContext context, RequestDelegate next)
    {
        if (!Enabled || !context.Request.Path.StartsWithSegments("/api"))
        {
            await next(context);
            return;
        }
        var auth = context.Request.Headers.Authorization.ToString();
        if (auth.Length != 71 || !auth.StartsWith("Bearer ", StringComparison.Ordinal) ||
            !members.TryGetValue(Digest(auth[7..]), out var member))
        {
            context.Response.StatusCode = 401;
            return;
        }
        var ct = context.RequestAborted;
        // Shared row locks guard all in-flight requests against concurrent account deletion.
        await using var connection = await member.Db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        var deleting = HttpMethods.IsDelete(context.Request.Method) && context.Request.Path.Value?.TrimEnd('/').Equals("/api/account", StringComparison.OrdinalIgnoreCase) == true;
        await using var active = new NpgsqlCommand("SELECT deleted FROM public.member_state WHERE singleton FOR " +
            (deleting ? "UPDATE" : "SHARE"), connection, tx);
        if (await active.ExecuteScalarAsync(ct) is not false) { context.Response.StatusCode = 401; return; }
        if (deleting)
        {
            if (context.Request.Headers["X-Confirm-Delete"] != "DELETE") { context.Response.StatusCode = 400; return; }
            await using var remove = new NpgsqlCommand("""
                DELETE FROM public.stage_settings;
                DELETE FROM shortlist.watches;
                DELETE FROM shortlist.leads;
                DELETE FROM shortlist.ranking;
                DELETE FROM shortlist.career;
                DELETE FROM shortlist.letters;
                DELETE FROM shortlist.applications;
                DELETE FROM shortlist.companies;
                DELETE FROM shortlist.resumes;
                UPDATE public.member_state SET deleted=true;
                """, connection, tx);
            await remove.ExecuteNonQueryAsync(ct);
            await tx.CommitAsync(ct);
            Matching.ClearCache();
            context.Response.StatusCode = 204;
            return;
        }
        context.Items[typeof(Workspace)] = member;
        await next(context);
    }
    public async ValueTask DisposeAsync()
    {
        foreach (var member in members.Values) await member.Db.DisposeAsync();
    }
}
