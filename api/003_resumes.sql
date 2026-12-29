CREATE TABLE shortlist.resumes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
    version integer NOT NULL CHECK(version > 0),
    body text NOT NULL CHECK(length(body) BETWEEN 1 AND 50000),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(name,version)
);
ALTER TABLE shortlist.applications ADD COLUMN resume_id uuid REFERENCES shortlist.resumes;
