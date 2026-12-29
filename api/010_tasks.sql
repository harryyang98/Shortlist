ALTER TABLE shortlist.applications ADD COLUMN tasks jsonb NOT NULL DEFAULT '[]'
 CHECK (jsonb_typeof(tasks)='array' AND jsonb_array_length(tasks)<=30);
ALTER TABLE shortlist.interviews ADD COLUMN follow_up_done boolean NOT NULL DEFAULT false;
