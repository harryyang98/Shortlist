-- Keep the lifecycle kind in the key so past events retain their meaning.
ALTER TABLE shortlist.applications DROP CONSTRAINT applications_stage_check;
ALTER TABLE shortlist.applications ADD CONSTRAINT applications_stage_check
    CHECK (stage ~ '^(Saved|Applied|Interview|Offer|Rejected|Closed)(:[0-9a-f]{32})?$');
