-- Each row holds one record as JSON. Columns that link records are generated from it, so PostgreSQL checks the links.
-- "seq" keeps the order in which records were made.

CREATE TABLE companies (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL
);

CREATE TABLE users (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL,
  company_id text GENERATED ALWAYS AS (data->>'companyId') STORED REFERENCES companies (id),
  email text GENERATED ALWAYS AS (lower(data->>'email')) STORED NOT NULL UNIQUE
);

-- Kept apart from users so that reading a user never returns a password hash.
CREATE TABLE password_hashes (
  id text PRIMARY KEY REFERENCES users (id),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL
);

CREATE TABLE jobs (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL,
  company_id text GENERATED ALWAYS AS (data->>'companyId') STORED NOT NULL REFERENCES companies (id)
);
CREATE INDEX ON jobs (company_id);

CREATE TABLE assessments (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL,
  company_id text GENERATED ALWAYS AS (data->>'companyId') STORED NOT NULL REFERENCES companies (id)
);
CREATE INDEX ON assessments (company_id);

CREATE TABLE candidates (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL,
  company_id text GENERATED ALWAYS AS (data->>'companyId') STORED NOT NULL REFERENCES companies (id)
);
CREATE INDEX ON candidates (company_id);

CREATE TABLE assignments (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL,
  candidate_id text GENERATED ALWAYS AS (data->>'candidateId') STORED NOT NULL REFERENCES candidates (id),
  assessment_id text GENERATED ALWAYS AS (data->>'assessmentId') STORED NOT NULL REFERENCES assessments (id),
  secret_code text GENERATED ALWAYS AS (data->>'secretCode') STORED NOT NULL UNIQUE
);
CREATE INDEX ON assignments (candidate_id);

CREATE TABLE exam_sessions (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL,
  assignment_id text GENERATED ALWAYS AS (data->>'assignmentId') STORED NOT NULL UNIQUE REFERENCES assignments (id),
  state text GENERATED ALWAYS AS (data->>'state') STORED NOT NULL
);

-- Pictures are read only when somebody opens a report.
CREATE TABLE proctoring_events (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  exam_session_id text NOT NULL REFERENCES exam_sessions (id) ON DELETE CASCADE,
  data jsonb NOT NULL,
  evidence text
);
CREATE INDEX ON proctoring_events (exam_session_id, seq);

CREATE TABLE candidate_reports (
  id text PRIMARY KEY REFERENCES candidates (id),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL,
  exam_session_id text GENERATED ALWAYS AS (data->>'sessionId') STORED NOT NULL REFERENCES exam_sessions (id)
);

CREATE TABLE audit_logs (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL,
  company_id text GENERATED ALWAYS AS (data->>'companyId') STORED REFERENCES companies (id)
);
CREATE INDEX ON audit_logs (company_id);

-- The id is a hash of the cookie, so this table never holds a usable sign-in.
CREATE TABLE logins (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL
);

-- The API that wrote its token here last is the only one that may write.
CREATE TABLE api_owner (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  token text NOT NULL
);
