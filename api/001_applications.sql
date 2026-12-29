CREATE TABLE shortlist.state (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    original_revision uuid NOT NULL,
    revision uuid NOT NULL,
    imported_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE shortlist.companies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL UNIQUE CHECK (name <> '')
);
CREATE TABLE shortlist.applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    position bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
    company_id uuid NOT NULL REFERENCES shortlist.companies,
    role text NOT NULL CHECK (role <> ''),
    url text NOT NULL,
    stage text NOT NULL CHECK (stage IN ('Saved','Applied','Interview','Offer','Rejected','Closed')),
    reapply_on date,
    jd text NOT NULL,
    notes text NOT NULL,
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX applications_company ON shortlist.applications(company_id);
CREATE INDEX applications_stage ON shortlist.applications(stage,position DESC);
CREATE TABLE shortlist.history (
    application_id uuid REFERENCES shortlist.applications ON DELETE CASCADE,
    version bigint NOT NULL,
    stage text NOT NULL,
    occurred_at timestamptz,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (application_id,version)
);
-- A stale legacy process must not overwrite the original snapshot after cutover.
CREATE FUNCTION shortlist.freeze_source() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Relational storage is active. Legacy board writes are disabled.';
END $$;
CREATE TRIGGER shortlist_frozen BEFORE UPDATE OR DELETE ON public.board
    FOR EACH STATEMENT EXECUTE FUNCTION shortlist.freeze_source();
