using Npgsql;

static class Schema
{
    // Serialize bootstrap, version checks and snapshot imports across connections.
    public static async Task Ensure(NpgsqlConnection db, NpgsqlTransaction transaction)
    {
        await using var setup = new NpgsqlCommand("""
            SELECT pg_advisory_xact_lock(20261228, 10);
            CREATE SCHEMA IF NOT EXISTS rehearsal;
            CREATE TABLE IF NOT EXISTS rehearsal.migrations (
                version integer PRIMARY KEY,
                script text NOT NULL,
                applied_at timestamptz NOT NULL DEFAULT now()
            )
            """, db, transaction);
        await setup.ExecuteNonQueryAsync();

        var files = Directory.GetFiles(AppContext.BaseDirectory, "???_*.sql").Order(StringComparer.Ordinal).ToArray();
        if (files.Length == 0) throw new InvalidOperationException("Missing SQL migrations.");
        var applied = new List<(int Version, string Script)>();
        await using var history = new NpgsqlCommand(
            "SELECT version, script FROM rehearsal.migrations ORDER BY version", db, transaction);
        await using (var reader = await history.ExecuteReaderAsync())
            while (await reader.ReadAsync()) applied.Add((reader.GetInt32(0), reader.GetString(1)));
        if (applied.Count > files.Length) throw new InvalidOperationException("Unknown schema version.");

        for (var i = 0; i < files.Length; i++)
        {
            var version = i + 1;
            if (!Path.GetFileName(files[i]).StartsWith($"{version:D3}_", StringComparison.Ordinal))
                throw new InvalidOperationException("Migration numbering must be contiguous.");
            var script = (await File.ReadAllTextAsync(files[i])).ReplaceLineEndings("\n");
            if (i < applied.Count)
            {
                if (applied[i] != (version, script))
                    throw new InvalidOperationException("Applied migration differs from the supplied SQL.");
                continue;
            }
            await using var migration = new NpgsqlCommand(script, db, transaction);
            await migration.ExecuteNonQueryAsync();
            await using var record = new NpgsqlCommand(
                "INSERT INTO rehearsal.migrations(version, script) VALUES ($1, $2)", db, transaction);
            record.Parameters.AddWithValue(version);
            record.Parameters.AddWithValue(script);
            await record.ExecuteNonQueryAsync();
        }
    }
}
