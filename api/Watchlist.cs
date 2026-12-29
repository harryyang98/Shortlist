using System.Text.Json;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Text;
using Npgsql;

record WatchInput(string Company, string Provider, string Board, bool Permitted);
record Watch(Guid Id, string Company, string Source, DateTime Added);
record ManualLead(string Company, string Role, string Url, string Location, string Description, string Platform);
record Ranking(string Roles, string Skills, string Location, string Mode, string Cad, string Authorization, string Level, string[] Alerts, string Digest,string[]? Required=null);
record RankingInput(Ranking Preferences, Guid? ResumeId);

static class Watchlist
{
    static readonly JsonSerializerOptions Json = JsonSerializerOptions.Web;
    static bool Company(string? value) => value != null && BoardValidation.ValidName(value, Limits.Current.Company);

    public static async Task<List<Watch>> Read(NpgsqlDataSource db, CancellationToken ct)
    {
        var result = new List<Watch>();
        await using var cmd = db.CreateCommand("SELECT id,company,source,added FROM shortlist.watches ORDER BY added");
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) result.Add(new(reader.GetGuid(0), reader.GetString(1), reader.GetString(2), reader.GetDateTime(3)));
        return result;
    }

    public static void MapWatchlist(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/discovery");
        group.MapPost("/watches", async (WatchInput input, Workspace workspace, CancellationToken ct) =>
        {
            if (!input.Permitted || !Company(input.Company) || !CompanyBoards.Valid(input.Provider, input.Board))
                return Results.BadRequest();
            var source = input.Provider + ":" + input.Board;
            return await Insert(workspace.Db, true, source, input.Company.Trim(), null, ct);
        });
        group.MapPost("/leads", AddLead);
        group.MapDelete("/watches/{id:guid}", (Guid id, Workspace workspace, CancellationToken ct) => Remove(workspace.Db, true, id, ct));
        group.MapDelete("/leads/{id:guid}", (Guid id, Workspace workspace, CancellationToken ct) => Remove(workspace.Db, false, id, ct));
        group.MapPut("/ranking", SaveRanking);
    }

    static async Task<IResult> Remove(NpgsqlDataSource db, bool watch, Guid id, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(watch ? "DELETE FROM shortlist.watches WHERE id=$1" : "DELETE FROM shortlist.leads WHERE id=$1");
        cmd.Parameters.AddWithValue(id);
        return await cmd.ExecuteNonQueryAsync(ct) == 1 ? Results.NoContent() : Results.NotFound();
    }

    static async Task<IResult> Insert(NpgsqlDataSource db, bool watch, string source, string key, Opening? item, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        await using var gate = new NpgsqlCommand(watch ? "LOCK TABLE shortlist.watches IN SHARE ROW EXCLUSIVE MODE" :
            "LOCK TABLE shortlist.leads IN SHARE ROW EXCLUSIVE MODE", connection);
        await gate.ExecuteNonQueryAsync(ct);
        await using var cmd = new NpgsqlCommand(watch ?
            "INSERT INTO shortlist.watches(source,company) SELECT $1,$2 WHERE (SELECT count(*) FROM shortlist.watches)<30 ON CONFLICT DO NOTHING RETURNING id" :
            "INSERT INTO shortlist.leads(source,identity_key,listing) SELECT $1,$2,$3::jsonb WHERE (SELECT count(*) FROM shortlist.leads)<100 ON CONFLICT DO NOTHING RETURNING id", connection);
        cmd.Parameters.AddWithValue(source);
        cmd.Parameters.AddWithValue(key);
        if (item != null) cmd.Parameters.AddWithValue(JsonSerializer.Serialize(item, Json));
        var id = await cmd.ExecuteScalarAsync(ct);
        if (id == null) return Results.Conflict();
        await tx.CommitAsync(ct);
        return Results.Ok(new { id });
    }

    static async Task<IResult> AddLead(ManualLead data, Workspace workspace, CancellationToken ct)
    {
        if (data.Platform is not ("LinkedIn" or "Indeed") || data.Url == null || data.Description == null ||
            data.Description.Length > 20000 || data.Location is not { Length: <= 240 } || data.Location.Contains('\0') ||
            !Company(data.Company) || !Resumes.Valid(data.Role, Limits.Current.Role)) return Results.BadRequest();
        var job = new Job(data.Company.Trim(), data.Role.Trim(), data.Url.Trim(), "Saved", "", data.Description, "");
        if (BoardValidation.Check(new(Guid.Empty, [job])) != null) return Results.BadRequest();
        string key;
        var url = job.Url;
        if (url.Length == 0)
        {
            if (!Resumes.Valid(job.Jd, 20000)) return Results.BadRequest();
            key = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new { job.Company, job.Role, data.Location, job.Jd })));
        }
        else
        {
            var uri = new Uri(url);
            if (uri.Scheme != "https" || !uri.IsDefaultPort) return Results.BadRequest();
            var host = uri.Host;
            if (data.Platform == "LinkedIn")
            {
                var id = Regex.Match(uri.AbsolutePath, @"^/jobs/view/(?:[^/]+-)?([0-9]{1,20})/?$").Groups[1].Value;
                if (!(host == "linkedin.com" || host.EndsWith(".linkedin.com", StringComparison.Ordinal)) || id == "") return Results.BadRequest();
                url = "https://www.linkedin.com/jobs/view/" + id;
            }
            else
            {
                if (!Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(uri.Query).TryGetValue("jk", out var values)) return Results.BadRequest();
                var id = values.ToString();
                if (!(host is "indeed.com" or "indeed.ca" || host.EndsWith(".indeed.com", StringComparison.Ordinal) || host.EndsWith(".indeed.ca", StringComparison.Ordinal))
                    || !Regex.IsMatch(id, @"\A[a-zA-Z0-9_-]{1,80}\z")) return Results.BadRequest();
                url = "https://" + host + "/viewjob?jk=" + id;
            }
            key = data.Platform + ":" + url[(url.LastIndexOfAny(['=', '/']) + 1)..];
        }
        var item = new Opening(Guid.NewGuid().ToString(), job.Company, job.Role, url, data.Location.Trim(), "Unspecified", job.Jd,
            DateTimeOffset.UtcNow, null, null, null, null, null, true);
        return await Insert(workspace.Db, false, data.Platform, key, item, ct);
    }

    static async Task<IResult> SaveRanking(RankingInput input, Workspace workspace, CancellationToken ct)
    {
        var p = input.Preferences;
        if (p == null || new[] { p.Roles, p.Skills, p.Location, p.Authorization, p.Level }.Any(s => s == null || s.Length > 500 || s.Contains('\0')) ||
            p.Required is {Length:>4} || p.Required?.Any(x=>x is not ("cad" or "mode" or "location" or "authorization"))==true ||
            p.Mode is not ("" or "Hybrid" or "On-site" or "Remote") || p.Digest is not ("" or "Daily" or "Weekly") ||
            p.Cad == null || !Regex.IsMatch(p.Cad, @"\A[0-9]{0,9}\z") || p.Alerts is not { Length: <= 5 } ||
            p.Alerts.Any(a => a is not ("New matches" or "Interviews" or "Follow-ups" or "Cooldowns" or "Deadlines"))) return Results.BadRequest();
        await using var cmd = workspace.Db.CreateCommand("""
            INSERT INTO shortlist.ranking(preferences,resume_id) VALUES($1::jsonb,$2)
            ON CONFLICT(singleton) DO UPDATE SET preferences=excluded.preferences,resume_id=excluded.resume_id
            """);
        cmd.Parameters.AddWithValue(JsonSerializer.Serialize(p, Json));
        cmd.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Uuid, (object?)input.ResumeId ?? DBNull.Value);
        try { await cmd.ExecuteNonQueryAsync(ct); return Results.NoContent(); }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation) { return Results.BadRequest(); }
    }

    public static async Task<object?> Personal(Workspace workspace, List<object> jobs, CancellationToken ct)
    {
        await using var cmd = workspace.Db.CreateCommand("SELECT id,source,listing::text,added FROM shortlist.leads ORDER BY added DESC");
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
            while (await reader.ReadAsync(ct)) jobs.Add(new
            {
                manualId = reader.GetGuid(0),
                source = reader.GetString(1),
                opening = JsonSerializer.Deserialize<Opening>(reader.GetString(2), Json),
                first = reader.GetDateTime(3),
                seen = reader.GetDateTime(3)
            });
        await using var ranking = workspace.Db.CreateCommand("SELECT preferences::text,resume_id FROM shortlist.ranking");
        await using var row = await ranking.ExecuteReaderAsync(ct);
        if (!await row.ReadAsync(ct)) return null;
        return new { preferences = JsonSerializer.Deserialize<Ranking>(row.GetString(0), Json), resumeId = row.IsDBNull(1) ? (Guid?)null : row.GetGuid(1) };
    }
}
