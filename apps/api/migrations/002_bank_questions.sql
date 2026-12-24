-- Questions that a company imported into its own question bank.
CREATE TABLE bank_questions (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  data jsonb NOT NULL,
  company_id text GENERATED ALWAYS AS (data->>'companyId') STORED NOT NULL REFERENCES companies (id)
);
CREATE INDEX ON bank_questions (company_id);
