using Npgsql;
using System.Text.Json;

record CareerUpdate(Guid Revision, Dictionary<string,string> Values);

static class Career
{
    static bool Valid(string section, Dictionary<string,string> fields)
    {
        if (fields == null || fields.Any(p => p.Value == null || p.Value.Contains('\0'))) return false;
        return section switch
        {
            "feedback" => fields.Count <= 500 && fields.All(p => p.Key.Length is > 0 and <= 4096 && p.Value is "hidden" or "favorite"),
            "learning" => fields.Count <= 80 && fields.All(p => p.Key.Length is > 0 and <= 80 && p.Value is "Planned" or "Practicing" or "Completed"),
            "profile" => fields.All(p => p.Key switch {
                "name" or "target" or "location" => p.Value.Length <= 120,
                "experience" => p.Value.Length <= 5000,
                "skills" => p.Value.Length <= 1500,
                _ => false
            }),
            _ => false
        };
    }

    public static void MapCareer(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/career");
        group.MapGet("/", async (Workspace workspace, CancellationToken ct) =>
        {
            var data = new Dictionary<string,CareerUpdate>();
            await using var cmd = workspace.Db.CreateCommand("SELECT section,revision,body FROM shortlist.career");
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
                data[reader.GetString(0)] = new(reader.GetGuid(1), JsonSerializer.Deserialize<Dictionary<string,string>>(workspace.Open(reader.GetString(2)))!);
            return Results.Ok(data);
        });
        group.MapPut("/{section}", async (string section, CareerUpdate input, Workspace workspace, CancellationToken ct) =>
        {
            if (!Valid(section, input.Values)) return Results.BadRequest();
            await using var cmd = workspace.Db.CreateCommand(input.Revision == Guid.Empty
                ? "INSERT INTO shortlist.career VALUES ($1,gen_random_uuid(),$2) ON CONFLICT DO NOTHING RETURNING revision"
                : "UPDATE shortlist.career SET revision=gen_random_uuid(),body=$2 WHERE section=$1 AND revision=$3 RETURNING revision");
            cmd.Parameters.AddWithValue(section);
            cmd.Parameters.AddWithValue(workspace.Seal(JsonSerializer.Serialize(input.Values)));
            if (input.Revision != Guid.Empty) cmd.Parameters.AddWithValue(input.Revision);
            var revision = await cmd.ExecuteScalarAsync(ct);
            if (revision == null) return Results.Conflict();
            return Results.Ok(new {revision});
        });
    }
}
