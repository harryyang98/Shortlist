CREATE TABLE shortlist.watches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company text NOT NULL,
    source text UNIQUE NOT NULL,
    added timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE shortlist.leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    identity_key text UNIQUE NOT NULL,
    source text NOT NULL,
    listing jsonb NOT NULL,
    added timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE shortlist.ranking (
    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
    preferences jsonb NOT NULL,
    resume_id uuid REFERENCES shortlist.resumes ON DELETE SET NULL
);
