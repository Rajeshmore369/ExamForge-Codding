-- A report belonged to a candidate, so the result of a second test replaced the first. Now it belongs to one attempt.
ALTER TABLE candidate_reports DROP CONSTRAINT candidate_reports_id_fkey;
UPDATE candidate_reports SET id = data->>'assignmentId';
ALTER TABLE candidate_reports ADD CONSTRAINT candidate_reports_id_fkey FOREIGN KEY (id) REFERENCES assignments (id);
