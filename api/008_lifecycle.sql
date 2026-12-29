-- Existing eligibility dates have no provenance. Treat them as manual.
ALTER TABLE shortlist.applications ADD COLUMN cooldown_months integer
    CHECK (cooldown_months BETWEEN 1 AND 120 AND rejected_on IS NOT NULL AND reapply_on IS NOT NULL
           OR cooldown_months IS NULL);
ALTER TABLE shortlist.history ADD COLUMN rejection_date date;

-- Preserve a known date when a pre-upgrade rejection is later reopened.
UPDATE shortlist.history h
SET rejection_date = a.rejected_on
FROM shortlist.applications a
WHERE a.id = h.application_id AND a.stage IN ('Rejected','Closed')
  AND a.rejected_on IS NOT NULL AND h.stage = 'Rejected'
  AND h.version = (SELECT max(version) FROM shortlist.history prior
                   WHERE prior.application_id = a.id AND prior.stage = 'Rejected');
