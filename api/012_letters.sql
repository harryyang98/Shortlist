CREATE TABLE shortlist.letters (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
 version integer NOT NULL CHECK(version>0),
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 300000),
 application_id uuid REFERENCES shortlist.applications ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(name,version)
);
