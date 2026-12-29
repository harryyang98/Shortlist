CREATE TABLE shortlist.packets(
 application_id uuid REFERENCES shortlist.applications ON DELETE CASCADE,
 version bigint NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
 metadata jsonb NOT NULL, contents text NOT NULL,
 PRIMARY KEY(application_id,version)
);
ALTER TABLE shortlist.applications ADD COLUMN channel text NOT NULL DEFAULT '', ADD COLUMN reference_code text NOT NULL DEFAULT '', ADD COLUMN referral text NOT NULL DEFAULT '';
