using System.Text.Json;
#if POSTGRES
using Npgsql;
#endif

interface IStore
{
    Task<Board> Read();
    Task<bool> Replace(Guid expected, Board next);
}

sealed class FileStore : IStore
{
    const string Path = "data/board.json";
    readonly object gate = new();
    public Task<Board> Read()
    {
        lock (gate) return Task.FromResult(Load());
    }

    Board Load() => File.Exists(Path)
        ? JsonSerializer.Deserialize<Board>(File.ReadAllBytes(Path)) ?? throw new InvalidDataException()
        : new Board(Guid.Empty, []);

    public Task<bool> Replace(Guid expected, Board next)
    {
        lock (gate)
        {
            if (Load().Revision != expected) return Task.FromResult(false);
            Directory.CreateDirectory("data");
            File.WriteAllBytes(Path + ".tmp", JsonSerializer.SerializeToUtf8Bytes(next));
            File.Move(Path + ".tmp", Path, true);
            return Task.FromResult(true);
        }
    }
}

#if POSTGRES
sealed class Database : IStore
{
    readonly NpgsqlDataSource db;
    public Database(string connection)
    {
        db = NpgsqlDataSource.Create(connection);
        using var init = db.CreateCommand("""
            CREATE TABLE IF NOT EXISTS board (
                id integer PRIMARY KEY CHECK(id = 1),
                revision uuid NOT NULL,
                jobs jsonb NOT NULL
            );
            INSERT INTO board VALUES (1, '00000000-0000-0000-0000-000000000000', '[]')
            ON CONFLICT DO NOTHING;
            """);
        init.ExecuteNonQuery();
    }

    public async Task<Board> Read()
    {
        await using var cmd = db.CreateCommand("SELECT revision, jobs::text FROM board WHERE id=1");
        await using var reader = await cmd.ExecuteReaderAsync();
        if (!await reader.ReadAsync()) throw new InvalidDataException();
        return new Board(reader.GetGuid(0), JsonSerializer.Deserialize<Job[]>(reader.GetString(1))!);
    }

    public async Task<bool> Replace(Guid expected, Board next)
    {
        await using var cmd = db.CreateCommand(
            "UPDATE board SET revision=$1, jobs=$2::jsonb WHERE id=1 AND revision=$3");
        cmd.Parameters.AddWithValue(next.Revision);
        cmd.Parameters.AddWithValue(JsonSerializer.Serialize(next.Jobs));
        cmd.Parameters.AddWithValue(expected);
        return await cmd.ExecuteNonQueryAsync() == 1;
    }
}
#endif
