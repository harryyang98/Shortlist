-- Offline only. Set shortlist.expected_revision on this session after reviewing a full backup.
BEGIN;
SELECT pg_advisory_xact_lock(20261228,12);
LOCK TABLE public.board, shortlist.state, shortlist.applications, shortlist.companies,
           shortlist.history IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
    frozen uuid;
    current_revision uuid;
    projection jsonb;
BEGIN
    SELECT original_revision, revision INTO STRICT frozen, current_revision FROM shortlist.state;
    IF current_setting('shortlist.expected_revision')::uuid IS DISTINCT FROM current_revision
       OR (SELECT revision FROM public.board WHERE id=1) IS DISTINCT FROM frozen THEN
        RAISE EXCEPTION 'Snapshot changed. Stop and review both stores.';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'Company', c.name, 'Role', a.role, 'Url', a.url, 'Stage', a.stage,
        'Until', coalesce(to_char(a.reapply_on, 'YYYY-MM-DD'), ''),
        'Jd', a.jd, 'Notes', a.notes
    ) ORDER BY a.position DESC), '[]'::jsonb)
    INTO projection FROM shortlist.applications a JOIN shortlist.companies c ON a.company_id=c.id;
    IF jsonb_array_length(projection) <> (SELECT count(*) FROM shortlist.applications) THEN
        RAISE EXCEPTION 'Missing application';
    END IF;
    CREATE TABLE shortlist.original_board AS TABLE public.board;
    DROP TRIGGER shortlist_frozen ON public.board;
    UPDATE public.board SET revision=gen_random_uuid(), jobs=projection WHERE id=1;
    IF (SELECT jobs FROM public.board WHERE id=1) IS DISTINCT FROM projection THEN
        RAISE EXCEPTION 'Projection mismatch';
    END IF;
END $$;
ALTER SCHEMA shortlist RENAME TO shortlist_archive;
COMMIT;
