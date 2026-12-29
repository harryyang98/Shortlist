ALTER TABLE shortlist.applications ADD COLUMN prior_application uuid REFERENCES shortlist.applications(id) ON DELETE SET NULL;
CREATE INDEX prior_application_idx ON shortlist.applications(prior_application);
