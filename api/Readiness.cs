using Npgsql;
using System.Text.Json;

record Readiness(bool Evidence, bool Resume, string Letter, string Export)
{
    public static async Task<IResult> Save(Guid id, Readiness checks, HttpContext context, Workspace workspace, CancellationToken ct)
    {
        if (checks.Letter is not ("pending" or "done" or "skipped") ||
            checks.Export is not ("pending" or "done" or "skipped")) return Results.BadRequest();
        var match = context.Request.Headers.IfMatch;
        if (match.Count == 0) return Results.StatusCode(428);
        await using var db = await workspace.Db.OpenConnectionAsync(ct);
        await using var tx = await db.BeginTransactionAsync(ct);
        var previous = (Guid)(await new NpgsqlCommand("SELECT revision FROM shortlist.state FOR UPDATE", db).ExecuteScalarAsync(ct))!;
        await using var update = new NpgsqlCommand("""
            UPDATE shortlist.applications SET readiness=$1, version=version+1, updated_at=clock_timestamp()
            WHERE id=$2 AND '"'||version::text||'"'=$3
            """, db);
        update.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Jsonb, JsonSerializer.Serialize(checks, JsonSerializerOptions.Web));
        update.Parameters.AddWithValue(id);
        update.Parameters.AddWithValue(match.ToString());
        if (await update.ExecuteNonQueryAsync(ct) != 1) return Results.StatusCode(412);
        var revision = (Guid)(await new NpgsqlCommand("UPDATE shortlist.state SET revision=gen_random_uuid() RETURNING revision", db).ExecuteScalarAsync(ct))!;
        var result = (await Applications.Read(db, ct, id)).Single();
        await tx.CommitAsync(ct);
        Applications.Revisions(context.Response, previous, revision);
        return Results.Ok(result);
    }
}
