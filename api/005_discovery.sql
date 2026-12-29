CREATE TABLE shortlist.feed_runs (
    source text PRIMARY KEY,
    next_run timestamptz NOT NULL,
    last_success timestamptz,
    state text NOT NULL,
    failures int NOT NULL DEFAULT 0
);
CREATE TABLE shortlist.openings (
    source text REFERENCES shortlist.feed_runs,
    external_id text NOT NULL,
    listing jsonb NOT NULL,
    published timestamptz NOT NULL,
    expires timestamptz,
    first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now(),
    closed boolean NOT NULL DEFAULT false,
    PRIMARY KEY (source,external_id)
);
CREATE INDEX openings_recent ON shortlist.openings(published DESC) WHERE NOT closed;
