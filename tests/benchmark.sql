-- Run only on an empty disposable relational test stack.
BEGIN;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM shortlist.applications) THEN RAISE EXCEPTION 'Expected an empty board'; END IF;
END $$;
INSERT INTO shortlist.companies(name) SELECT 'Synthetic ' || n FROM generate_series(1,2000) n;
INSERT INTO shortlist.applications(company_id,role,url,stage,jd,notes,version)
SELECT id,'Engineer','','Interview',repeat('PostgreSQL ',50),'Fixture',10 FROM shortlist.companies WHERE name LIKE 'Synthetic %';
INSERT INTO shortlist.history(application_id,version,stage,occurred_at)
SELECT id,n,CASE WHEN n%2=1 THEN 'Applied' ELSE 'Interview' END,now() FROM shortlist.applications CROSS JOIN generate_series(1,10) n;
INSERT INTO shortlist.interviews(application_id,round,kind,scheduled_on,status,notes,outcome,follow_up)
SELECT id,n,'Coding',current_date,'Scheduled',repeat('synthetic ',40),'','' FROM shortlist.applications CROSS JOIN generate_series(1,3) n;
COMMIT;
ANALYZE shortlist.applications;
ANALYZE shortlist.history;
ANALYZE shortlist.interviews;
