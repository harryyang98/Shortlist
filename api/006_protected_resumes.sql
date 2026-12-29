-- Protected member text expands after authenticated encryption and base64 encoding.
ALTER TABLE shortlist.resumes DROP CONSTRAINT resumes_body_check;
ALTER TABLE shortlist.resumes ADD CONSTRAINT resumes_body_check CHECK (length(body) BETWEEN 1 AND 300000);
