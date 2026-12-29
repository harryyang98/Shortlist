using System.Text.Json;
using Npgsql;

sealed class BoardStore(NpgsqlDataSource db)
{
    public async Task Initialize(CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            CREATE TABLE IF NOT EXISTS public.stage_settings (
                singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
                revision uuid NOT NULL DEFAULT gen_random_uuid(),
                options jsonb NOT NULL DEFAULT '[]'
            );
            INSERT INTO public.stage_settings(singleton) VALUES(true) ON CONFLICT DO NOTHING;
            CREATE TABLE IF NOT EXISTS board (
                id integer PRIMARY KEY CHECK(id = 1),
                revision uuid NOT NULL,
                jobs jsonb NOT NULL
            );
            INSERT INTO board (id, revision, jobs)
            VALUES (1, '00000000-0000-0000-0000-000000000000', '[]')
            ON CONFLICT DO NOTHING;
            """);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<bool> Ready(CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("SELECT 1 FROM board WHERE id=1");
        try { return await cmd.ExecuteScalarAsync(ct) is 1; }
        catch (NpgsqlException) { return false; }
    }

    public async Task<Board> Read(CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("SELECT revision, jobs::text FROM board WHERE id=1");
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) throw new InvalidDataException("Board missing.");
        return new Board(reader.GetGuid(0),
            JsonSerializer.Deserialize<Job[]>(reader.GetString(1)) ?? throw new InvalidDataException());
    }

    public async Task<bool> Replace(Guid expected, Board next, CancellationToken ct)
    {
        // Store PascalCase JSON for compatibility with existing PostgreSQL volumes.
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        if (!await StageSettings.Known(connection, next.Jobs, ct)) return false;
        await using var cmd = new NpgsqlCommand(
            "UPDATE board SET revision=$1, jobs=$2::jsonb WHERE id=1 AND revision=$3", connection);
        cmd.Parameters.AddWithValue(next.Revision);
        cmd.Parameters.AddWithValue(JsonSerializer.Serialize(next.Jobs));
        cmd.Parameters.AddWithValue(expected);
        var saved = await cmd.ExecuteNonQueryAsync(ct) == 1;
        await tx.CommitAsync(ct);
        return saved;
    }
}
