-- One frozen revision per source board. Subsequent edits require a new migration plan.
CREATE TABLE rehearsal.snapshots (
    board_id uuid PRIMARY KEY,
    revision uuid NOT NULL,
    jobs jsonb NOT NULL CHECK (jsonb_typeof(jobs) = 'array'),
    imported_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (board_id, revision)
);

CREATE TABLE rehearsal.applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    board_id uuid NOT NULL,
    revision uuid NOT NULL,
    ordinal integer NOT NULL CHECK (ordinal > 0),
    company text NOT NULL,
    role text NOT NULL,
    url text NOT NULL,
    stage text NOT NULL,
    reapply_on date,
    jd text NOT NULL,
    notes text NOT NULL,
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    UNIQUE (board_id, revision, ordinal),
    FOREIGN KEY (board_id, revision) REFERENCES rehearsal.snapshots
        (board_id, revision)
);

CREATE TABLE rehearsal.stage_events (
    application_id uuid NOT NULL REFERENCES rehearsal.applications,
    sequence integer NOT NULL CHECK (sequence > 0),
    stage text NOT NULL,
    kind text NOT NULL,
    occurred_at timestamptz,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (application_id, sequence)
);
