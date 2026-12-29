using Npgsql;
using NpgsqlTypes;

record LetterInput(string Name, string Body, Guid? ApplicationId);

static class Letters
{
    public static void MapLetters(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/letters");
        group.MapGet("/", async (Workspace workspace, CancellationToken ct) =>
        {
            var versions = new List<object>();
            await using var cmd = workspace.Db.CreateCommand("SELECT id,name,version,body,application_id FROM shortlist.letters ORDER BY created_at DESC");
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
                versions.Add(new { id = reader.GetGuid(0), name = reader.GetString(1), version = reader.GetInt32(2),
                    body = workspace.Open(reader.GetString(3)), applicationId = reader.IsDBNull(4) ? (Guid?)null : reader.GetGuid(4) });
            return Results.Ok(new { versions });
        });
        group.MapPost("/", async (LetterInput input, Workspace workspace, CancellationToken ct) =>
        {
            if (!Resumes.Valid(input.Name, 80) || !Resumes.Valid(input.Body, 50000)) return Results.BadRequest();
            await using var db = await workspace.Db.OpenConnectionAsync(ct);
            await using var tx = await db.BeginTransactionAsync(ct);
            await using var gate = new NpgsqlCommand("LOCK TABLE shortlist.letters IN SHARE ROW EXCLUSIVE MODE", db);
            await gate.ExecuteNonQueryAsync(ct);
            await using var insert = new NpgsqlCommand("""
                INSERT INTO shortlist.letters(name,version,body,application_id)
                SELECT $1,coalesce(max(version),0)+1,$2,$3 FROM shortlist.letters WHERE name=$1
                HAVING (SELECT count(*) FROM shortlist.letters)<50 RETURNING id
                """, db);
            insert.Parameters.AddWithValue(input.Name.Trim());
            insert.Parameters.AddWithValue(workspace.Seal(input.Body));
            insert.Parameters.AddWithValue(NpgsqlDbType.Uuid, (object?)input.ApplicationId ?? DBNull.Value);
            try
            {
                var id = await insert.ExecuteScalarAsync(ct);
                if (id == null) return Results.Conflict();
                await tx.CommitAsync(ct);
                return Results.Ok(new { id });
            }
            catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.ForeignKeyViolation) { return Results.Conflict(); }
        });
        group.MapDelete("/{id:guid}", async (Guid id, Workspace workspace, CancellationToken ct) =>
        {
            await using var cmd = workspace.Db.CreateCommand("DELETE FROM shortlist.letters WHERE id=$1");
            cmd.Parameters.AddWithValue(id);
            if (await cmd.ExecuteNonQueryAsync(ct) == 0) return Results.NotFound();
            return Results.NoContent();
        });
    }
}
