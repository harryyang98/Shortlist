using System.Text.Json;
using System.Text.Json.Serialization;
using Npgsql;

static class RowSchema
{
    public static async Task Initialize(NpgsqlDataSource source, bool enabled, CancellationToken ct)
    {
        await using var db = await source.OpenConnectionAsync(ct);
        await using var tx = await db.BeginTransactionAsync(ct);
        async Task Execute(string sql) => await new NpgsqlCommand(sql, db, tx).ExecuteNonQueryAsync(ct);
        await Execute("SELECT pg_advisory_xact_lock(20261228, 12)");
        if (!enabled)
        {
            if (await new NpgsqlCommand("SELECT to_regclass('shortlist.state') IS NOT NULL", db, tx).ExecuteScalarAsync(ct) is true)
                throw new InvalidOperationException("Relational storage already initialized. Set SHORTLIST_STORAGE=relational.");
            return;
        }
        await Execute("""
            LOCK TABLE public.board IN ACCESS EXCLUSIVE MODE;
            CREATE SCHEMA IF NOT EXISTS shortlist;
            CREATE TABLE IF NOT EXISTS shortlist.migrations (
                version integer PRIMARY KEY, script text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
            )
            """);
        var assembly = typeof(RowSchema).Assembly;
        var names = assembly.GetManifestResourceNames().Where(n => n.EndsWith(".sql")).Order(StringComparer.Ordinal).ToArray();
        var versions = new List<(int, string)>();
        await using (var reader = await new NpgsqlCommand("SELECT version,script FROM shortlist.migrations ORDER BY version", db, tx).ExecuteReaderAsync(ct))
            while (await reader.ReadAsync(ct)) versions.Add((reader.GetInt32(0), reader.GetString(1)));
        if (names.Length == 0 || versions.Count > names.Length) throw new InvalidOperationException("Unknown schema version.");
        for (var i = 0; i < names.Length; i++)
        {
            var number = i + 1;
            if (!names[i].StartsWith($"{number:D3}_", StringComparison.Ordinal)) throw new InvalidOperationException("Migration gap.");
            using var stream = new StreamReader(assembly.GetManifestResourceStream(names[i])!);
            var script = (await stream.ReadToEndAsync(ct)).ReplaceLineEndings("\n");
            if (i < versions.Count)
            {
                if (versions[i] != (number, script)) throw new InvalidOperationException("Changed migration.");
                continue;
            }
            await Execute(script);
            await using var record = new NpgsqlCommand("INSERT INTO shortlist.migrations(version,script) VALUES ($1,$2)", db, tx);
            record.Parameters.AddWithValue(number);
            record.Parameters.AddWithValue(script);
            await record.ExecuteNonQueryAsync(ct);
        }
        if (versions.Count == 0)
        {
            var raw = (string)(await new NpgsqlCommand("SELECT jobs::text FROM public.board WHERE id=1", db, tx).ExecuteScalarAsync(ct))!;
            var jobs = JsonSerializer.Deserialize<Job[]>(raw, new JsonSerializerOptions { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow })!;
            if (BoardValidation.Check(new Board(Guid.Empty, jobs)) is { } error)
                throw new InvalidDataException($"Resolve {error.Field} in legacy mode before conversion.");
            if (BoardBytes.Total(jobs) > Limits.Current.Bytes)
                throw new InvalidDataException("Reduce the legacy board below the byte limit before conversion.");
            await Execute("""
                INSERT INTO shortlist.state(original_revision,revision) SELECT revision,revision FROM public.board;
                INSERT INTO shortlist.companies(name)
                    SELECT DISTINCT item->>'Company' FROM public.board, jsonb_array_elements(jobs) item;
                INSERT INTO shortlist.applications(company_id,role,url,stage,reapply_on,jd,notes)
                    SELECT c.id,item->>'Role',item->>'Url',item->>'Stage',nullif(item->>'Until','')::date,item->>'Jd',item->>'Notes'
                    FROM public.board CROSS JOIN LATERAL jsonb_array_elements(jobs) WITH ORDINALITY src(item,pos)
                    JOIN shortlist.companies c ON c.name=item->>'Company' ORDER BY pos DESC;
                INSERT INTO shortlist.history(application_id,version,stage)
                    SELECT id,version,stage FROM shortlist.applications;
                """);
            var mapped = await Applications.Read(db, ct);
            if (!jobs.SequenceEqual(mapped.Select(r => r.Job))) throw new InvalidDataException("Conversion mismatch.");
        }
        await tx.CommitAsync(ct);
    }
}
