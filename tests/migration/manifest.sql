-- Stable ordering and UTC make full row comparisons independent of restore order.
SET TIME ZONE 'UTC';
SELECT jsonb_build_object(
    'migrations', (SELECT jsonb_agg(m ORDER BY version) FROM rehearsal.migrations m),
    'snapshots', (SELECT jsonb_agg(s ORDER BY board_id) FROM rehearsal.snapshots s),
    'applications', (SELECT jsonb_agg(a ORDER BY board_id, ordinal) FROM rehearsal.applications a),
    'events', (SELECT jsonb_agg(e ORDER BY application_id, sequence) FROM rehearsal.stage_events e),
    'constraints', (
        SELECT jsonb_agg(jsonb_build_array(rel.relname, c.conname, pg_get_constraintdef(c.oid))
                         ORDER BY rel.relname, c.conname)
        FROM pg_constraint c JOIN pg_class rel ON rel.oid = c.conrelid
        WHERE rel.relnamespace = 'rehearsal'::regnamespace
    )
);
