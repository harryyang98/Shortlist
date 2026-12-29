-- Synthetic fixtures only. No persistent objects or access to the live board.
BEGIN;
SET LOCAL search_path = pg_temp, pg_catalog;
SET LOCAL DateStyle = 'ISO, YMD';

DO $$
BEGIN
    IF current_database() <> 'shortlist_test' THEN
        RAISE EXCEPTION 'Use the disposable shortlist_test database';
    END IF;
END $$;

CREATE TEMP TABLE snapshots (
    board_id integer PRIMARY KEY,
    revision uuid NOT NULL DEFAULT gen_random_uuid(),
    jobs jsonb NOT NULL
);

-- One local owner. An ordinal is meaningful only within a locked source revision.
CREATE TEMP TABLE applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    board_id integer NOT NULL,
    source_revision uuid NOT NULL,
    ordinal integer NOT NULL CHECK (ordinal > 0),
    company text NOT NULL,
    role text NOT NULL,
    url text NOT NULL,
    stage text NOT NULL,
    reapply_on date,
    jd text NOT NULL,
    notes text NOT NULL,
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    UNIQUE (board_id, source_revision, ordinal)
);

CREATE TEMP TABLE stage_events (
    application_id uuid REFERENCES applications,
    sequence integer NOT NULL,
    stage text NOT NULL CHECK (stage IN ('Saved','Applied','Interview','Offer','Rejected','Closed')),
    kind text NOT NULL,
    occurred_at timestamptz,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (application_id, sequence)
);

CREATE FUNCTION pg_temp.copy_snapshot(source_id integer, expected uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    original jsonb;
    reconstructed jsonb;
BEGIN
    SELECT jobs INTO STRICT original FROM snapshots
    WHERE board_id = source_id AND revision = expected FOR UPDATE;

    INSERT INTO applications (board_id, source_revision, ordinal, company, role, url, stage, reapply_on, jd, notes)
    SELECT source_id, expected, pos, item->>'Company', item->>'Role', item->>'Url',
           item->>'Stage', nullif(item->>'Until', '')::date, item->>'Jd', item->>'Notes'
    FROM jsonb_array_elements(original) WITH ORDINALITY AS rows(item, pos)
    ON CONFLICT (board_id, source_revision, ordinal) DO NOTHING;

    INSERT INTO stage_events (application_id, sequence, stage, kind)
    SELECT id, 1, stage, 'imported' FROM applications
    WHERE board_id = source_id AND source_revision = expected
    ON CONFLICT (application_id, sequence) DO NOTHING;

    -- Match Store.cs casing and preserve all fields, including blank dates and original URLs.
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'Company', company, 'Role', role, 'Url', url, 'Stage', a.stage,
        'Until', coalesce(reapply_on::text, ''), 'Jd', jd, 'Notes', notes
    ) ORDER BY ordinal), '[]'::jsonb)
    INTO reconstructed
    FROM applications a
    WHERE board_id = source_id AND source_revision = expected;

    IF reconstructed IS DISTINCT FROM original THEN
        RAISE EXCEPTION 'Lossy round trip for fixture %', source_id USING ERRCODE = 'P1001';
    END IF;
END $$;

-- Repeated companies and titles with distinct links, all stages and a near-limit board.
INSERT INTO snapshots (board_id, jobs)
SELECT n, coalesce((
    SELECT jsonb_agg(jsonb_build_object(
        'Company', '示例 Labs', 'Role', 'C++ Developer',
        'Url', 'https://Example.org/jobs/%41?id=' || i || '&utm_source=test#apply',
        'Stage', (ARRAY['Saved','Applied','Interview','Offer','Rejected','Closed'])[1 + (i-1)%6],
        'Until', CASE WHEN i%2 = 1 THEN '2028-02-29' ELSE '' END,
        'Jd', repeat('x', CASE WHEN n = 2000 THEN 8100 ELSE 30 END),
        'Notes', E'  first\n🧪 café  '
    ) ORDER BY i) FROM generate_series(1,n) AS g(i)
), '[]'::jsonb)
FROM unnest(ARRAY[0,1,10,100,1000,2000]) AS sizes(n);

DO $$
DECLARE
    fixture record;
    ids uuid[];
    bytes integer;
BEGIN
    FOR fixture IN SELECT * FROM snapshots ORDER BY board_id LOOP
        bytes := octet_length(fixture.jobs::text);
        IF bytes > 16777216 OR (fixture.board_id = 2000 AND bytes < 16000000) THEN
            RAISE EXCEPTION 'Unexpected synthetic snapshot size %', bytes;
        END IF;
        PERFORM pg_temp.copy_snapshot(fixture.board_id, fixture.revision);
        SELECT array_agg(id ORDER BY ordinal) INTO ids FROM applications WHERE board_id = fixture.board_id;
        PERFORM pg_temp.copy_snapshot(fixture.board_id, fixture.revision);
        IF coalesce(cardinality(ids), 0) <> fixture.board_id OR
           ids IS DISTINCT FROM (SELECT array_agg(id ORDER BY ordinal) FROM applications WHERE board_id = fixture.board_id)
        THEN RAISE EXCEPTION 'Retry changed application identities'; END IF;
        RAISE NOTICE '% rows, % JSONB text bytes, round trip and retry passed', fixture.board_id, bytes;
    END LOOP;

    IF EXISTS (
        SELECT 1 FROM applications a LEFT JOIN stage_events e ON e.application_id = a.id
        WHERE e.sequence IS DISTINCT FROM 1 OR e.stage <> a.stage OR e.kind <> 'imported'
           OR e.occurred_at IS NOT NULL OR a.version <> 1
    ) THEN RAISE EXCEPTION 'Incorrect imported history'; END IF;
END $$;

DO $$
DECLARE
    rev uuid;
BEGIN
    -- Inject a rejected event after the application insert. The subtransaction must undo both.
    INSERT INTO snapshots (board_id, jobs)
    SELECT -1, jsonb_set(jobs, '{0,Stage}', '"Invalid"') FROM snapshots WHERE board_id = 1
    RETURNING revision INTO rev;
    BEGIN
        PERFORM pg_temp.copy_snapshot(-1, rev);
        RAISE EXCEPTION 'Invalid event was accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        PERFORM pg_temp.copy_snapshot(-1, gen_random_uuid());
        RAISE EXCEPTION 'Stale revision was accepted';
    EXCEPTION WHEN no_data_found THEN NULL;
    END;
    -- A future JSON field cannot be silently discarded by an older projection.
    INSERT INTO snapshots (board_id, jobs)
    SELECT -2, jsonb_set(jobs, '{0,Extra}', 'true') FROM snapshots WHERE board_id = 1
    RETURNING revision INTO rev;
    BEGIN
        PERFORM pg_temp.copy_snapshot(-2, rev);
        RAISE EXCEPTION 'Unmapped field was discarded';
    EXCEPTION WHEN SQLSTATE 'P1001' THEN NULL;
    END;
    IF EXISTS (SELECT 1 FROM applications WHERE board_id < 0) THEN
        RAISE EXCEPTION 'Failed copy left partial data';
    END IF;
END $$;
ROLLBACK;

DO $$
BEGIN
    IF to_regclass('pg_temp.applications') IS NOT NULL OR
       to_regclass('pg_temp.stage_events') IS NOT NULL OR
       to_regclass('pg_temp.snapshots') IS NOT NULL THEN
        RAISE EXCEPTION 'Rehearsal objects survived rollback';
    END IF;
END $$;
