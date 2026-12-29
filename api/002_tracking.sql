ALTER TABLE shortlist.applications
    ADD COLUMN rejected_on date,
    ADD COLUMN role_only boolean NOT NULL DEFAULT false;
CREATE TABLE shortlist.interviews (
    application_id uuid REFERENCES shortlist.applications ON DELETE CASCADE,
    round integer NOT NULL CHECK (round BETWEEN 1 AND 30),
    kind text NOT NULL,
    scheduled_on date NOT NULL,
    status text NOT NULL CHECK (status IN ('Scheduled','Completed','Cancelled')),
    notes text NOT NULL,
    outcome text NOT NULL,
    follow_up text NOT NULL,
    due_on date,
    PRIMARY KEY(application_id,round)
);
