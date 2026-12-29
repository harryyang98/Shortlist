using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Npgsql;
using NpgsqlTypes;

static class Snapshot
{
    static readonly JsonSerializerOptions Strict = new() { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };

    // Input represents the immutable, PascalCase JSONB array stored by BoardStore.
    public static async Task<Guid[]> Import(NpgsqlConnection db, Guid board, Guid revision, string json)
    {
        if (Encoding.UTF8.GetByteCount(json) > Limits.Current.Bytes) throw new InvalidDataException("Oversized snapshot.");
        var jobs = JsonSerializer.Deserialize<Job[]>(json, Strict) ?? throw new InvalidDataException("Missing jobs.");
        if (BoardValidation.Check(new Board(revision, jobs)) is { } issue)
            throw new InvalidDataException($"Invalid snapshot field: {issue.Field}");

        await using var tx = await db.BeginTransactionAsync();
        await Schema.Ensure(db, tx);
        await using var save = new NpgsqlCommand("""
            INSERT INTO rehearsal.snapshots(board_id, revision, jobs) VALUES ($1, $2, $3)
            ON CONFLICT (board_id) DO NOTHING
            """, db, tx);
        save.Parameters.AddWithValue(board);
        save.Parameters.AddWithValue(revision);
        save.Parameters.AddWithValue(NpgsqlDbType.Jsonb, json);
        if (await save.ExecuteNonQueryAsync() == 1)
        {
            await using var copy = new NpgsqlCommand("""
                WITH inserted AS (
                    INSERT INTO rehearsal.applications
                        (board_id, revision, ordinal, company, role, url, stage, reapply_on, jd, notes)
                    SELECT board_id, revision, pos, item->>'Company', item->>'Role', item->>'Url',
                           item->>'Stage', nullif(item->>'Until', '')::date, item->>'Jd', item->>'Notes'
                    FROM rehearsal.snapshots, jsonb_array_elements(jobs) WITH ORDINALITY AS source(item,pos)
                    WHERE board_id = $1
                    RETURNING id, stage
                )
                INSERT INTO rehearsal.stage_events(application_id, sequence, stage, kind)
                SELECT id, 1, stage, 'imported' FROM inserted
                """, db, tx);
            copy.Parameters.AddWithValue(board);
            await copy.ExecuteNonQueryAsync();
        }

        // A retry must verify existing rows, never replace them or silently fill gaps.
        await using var check = new NpgsqlCommand("""
            SELECT ARRAY(SELECT id FROM rehearsal.applications WHERE board_id = s.board_id ORDER BY ordinal)
            FROM rehearsal.snapshots s
            WHERE board_id = $1 AND revision = $2 AND jobs = $3
              AND jsonb_array_length(jobs) = (SELECT count(*) FROM rehearsal.applications WHERE board_id = s.board_id)
              AND NOT EXISTS (
                  SELECT 1 FROM rehearsal.applications a
                  LEFT JOIN rehearsal.stage_events e ON e.application_id = a.id
                  WHERE a.board_id = s.board_id AND (
                      e.sequence IS DISTINCT FROM 1 OR e.stage <> a.stage OR e.kind <> 'imported'
                      OR e.occurred_at IS NOT NULL OR a.version <> 1
                      OR s.jobs->(a.ordinal - 1) IS DISTINCT FROM jsonb_build_object(
                          'Company', a.company, 'Role', a.role, 'Url', a.url, 'Stage', a.stage,
                          'Until', coalesce(to_char(a.reapply_on, 'YYYY-MM-DD'), ''),
                          'Jd', a.jd, 'Notes', a.notes)
                  )
              )
            """, db, tx);
        check.Parameters.AddWithValue(board);
        check.Parameters.AddWithValue(revision);
        check.Parameters.AddWithValue(NpgsqlDbType.Jsonb, json);
        var ids = await check.ExecuteScalarAsync() as Guid[]
            ?? throw new InvalidDataException("Source or relational projection differs from the frozen snapshot.");
        await tx.CommitAsync();
        return ids;
    }
}
