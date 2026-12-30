ALTER TABLE shortlist.applications ADD COLUMN readiness jsonb;

CREATE FUNCTION shortlist.reset_readiness() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.jd IS DISTINCT FROM OLD.jd OR NEW.resume_id IS DISTINCT FROM OLD.resume_id
       OR (split_part(NEW.stage, ':', 1) = 'Saved' AND split_part(OLD.stage, ':', 1) <> 'Saved') THEN
        NEW.readiness := NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER reset_readiness BEFORE UPDATE OF jd, resume_id, stage ON shortlist.applications
    FOR EACH ROW EXECUTE FUNCTION shortlist.reset_readiness();
