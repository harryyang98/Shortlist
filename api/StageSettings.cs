using System.Text.Json;
using System.Text.RegularExpressions;
using Npgsql;

record StageOption(string Id, string Name, string Color);
record StageSettings(Guid Revision, StageOption[] Stages)
{
    bool Valid()
    {
        var defaults = Limits.Current.Stages;
        if (Stages == null || Stages.Length < defaults.Length || Stages.Length > 24) return false;
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var ids = new HashSet<string>();
        foreach (var option in Stages)
        {
            if (option == null || !StageKey.Valid(option.Id) || !ids.Add(option.Id) ||
                option.Name is not { Length: > 0 and <= 32 } || option.Name.Trim() != option.Name ||
                Regex.IsMatch(option.Name, @"[\p{Cc}\p{Cf}]") || !names.Add(option.Name) ||
                option.Color == null || !Regex.IsMatch(option.Color, @"\A#[0-9A-Fa-f]{6}\z")) return false;
        }
        return defaults.All(ids.Contains);
    }

    static async Task<StageSettings> Read(NpgsqlConnection db, CancellationToken ct, string rowLock = "")
    {
        await using var cmd = new NpgsqlCommand("SELECT revision, options::text FROM public.stage_settings WHERE singleton " + rowLock, db);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) throw new InvalidOperationException("Missing stage settings.");
        return new(reader.GetGuid(0), JsonSerializer.Deserialize<StageOption[]>(reader.GetString(1))!);
    }

    // Hold a shared lock until commit so a concurrent settings edit cannot drop a new reference.
    public static async Task<bool> Known(NpgsqlConnection db, Job[] jobs, CancellationToken ct)
    {
        if (!jobs.Any(j => j.Stage.Contains(':'))) return true;
        var settings = await Read(db, ct, "FOR SHARE");
        var ids = settings.Stages.Select(x => x.Id).ToHashSet();
        return jobs.All(j => ids.Contains(j.Stage));
    }

    public static void Map(WebApplication app, bool relational)
    {
        app.MapGet("/api/v1/stages", async (Workspace workspace, CancellationToken ct) =>
        {
            await using var db = await workspace.Db.OpenConnectionAsync(ct);
            return await Read(db, ct);
        });
        app.MapPut("/api/v1/stages", async (StageSettings input, Workspace workspace, CancellationToken ct) =>
        {
            if (!input.Valid()) return Results.BadRequest();
            await using var db = await workspace.Db.OpenConnectionAsync(ct);
            await using var tx = await db.BeginTransactionAsync(ct);
            var previous = await Read(db, ct, "FOR UPDATE");
            if (previous.Revision != input.Revision) return Results.Conflict();
            var removed = previous.Stages.Select(s => s.Id).Except(input.Stages.Select(s => s.Id)).ToArray();
            if (removed.Length > 0)
            {
                await using var used = new NpgsqlCommand(relational
                    ? "SELECT EXISTS (SELECT FROM shortlist.history WHERE stage=ANY($1) UNION ALL SELECT FROM shortlist.applications WHERE stage=ANY($1))"
                    : "SELECT EXISTS (SELECT FROM public.board, jsonb_array_elements(jobs) j WHERE j->>'Stage'=ANY($1))", db);
                used.Parameters.AddWithValue(removed);
                if (await used.ExecuteScalarAsync(ct) is true)
                    return Results.ValidationProblem(new Dictionary<string,string[]> { ["stage"] = ["A saved application or its history uses this stage."] });
            }
            var next = input with { Revision = Guid.NewGuid() };
            await using var update = new NpgsqlCommand("UPDATE public.stage_settings SET revision=$1, options=$2::jsonb WHERE singleton", db);
            update.Parameters.AddWithValue(next.Revision);
            update.Parameters.AddWithValue(JsonSerializer.Serialize(input.Stages));
            await update.ExecuteNonQueryAsync(ct);
            await tx.CommitAsync(ct);
            return Results.Ok(next);
        });
    }
}
