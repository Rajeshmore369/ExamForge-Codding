# Recruitment Coding Assessment & AI Proctoring Platform

Professional monorepo foundation for a multi-tenant recruitment SaaS platform with HR workflows, coding assessments, isolated code execution, candidate invitations, secret exam codes, and AI-proctoring event capture.

## Architecture
- `apps/web` — Next.js candidate + HR frontend shell
- `apps/api` — TypeScript API, authentication, tenant/RBAC, assessment and exam APIs
- `apps/worker` — asynchronous evaluation/proctoring jobs
- `apps/runner` — runs candidate code in throwaway Docker containers
- `packages/shared` — shared types/contracts
- `apps/api/migrations` — PostgreSQL tables
- `infra/docker` — local infrastructure
- `docs` — PRD, TRD, API/security/runbooks

## Core flow
Company → HR → Job/Criteria → Candidates → Assessment → Assignment/Secret Code → Email → Candidate pre-check → Proctored coding exam → Sandbox execution → Evaluation → HR review.

## Local start
1. Install Node.js 20+ and pnpm 10+.
2. Copy `.env.example` to `.env` and set `RUNNER_TOKEN` (`openssl rand -hex 32`).
3. Run `docker compose -f infra/docker/docker-compose.yml up -d`.
4. Run `pnpm install`.
   Then get the languages for the code runner: `docker pull node:22-alpine`, `docker pull python:3.13-alpine`,
   `docker pull eclipse-temurin:25-jdk-alpine` (Java) and `docker pull gcc:15` (C and C++, about 2 GB).
5. Run `pnpm dev`.
6. Sign in at http://localhost:3000 as `sarah.jenkins@nexuscloud.io` (HR manager) or `alex.recruiter@nexuscloud.io` (recruiter). The API creates this demo data in an empty database. It prints the demo password once, unless `SEED_PASSWORD` is set.

Run `pnpm test` for the API tests. Set `TEST_DATABASE_URL` to a PostgreSQL server to run them against a database as well,
for example `postgresql://postgres:postgres@localhost:5432/postgres`. They make their own databases and remove them.

The repository is intentionally production-oriented but the AI models, object storage credentials, and hardened sandbox runtime must be configured before production use.

## Going live

[docs/DEPLOY.md](docs/DEPLOY.md) has the steps for DigitalOcean, and `infra/production` has the server files. The worker and
Redis are not part of it, because nothing uses them yet.

## Data

The API keeps its data in the PostgreSQL database at `DATABASE_URL` and updates the tables itself when it starts. A change
is saved before it is confirmed. Sign-ins, running exams and typed code survive a restart. Production does not start
without `DATABASE_URL`, and begins with an empty database: register a company to create the first account.

- Run one API at a time. All records except camera pictures are also held in memory. A second API takes over the database
  and the first one stops.
- Treat the connection string as a password. Keep it in the host's secret settings, and use TLS.
- Turn on automatic backups with the database provider. The database holds candidates' names, code and camera pictures.
- Camera pictures are deleted 1 day after they were taken, or when the API next starts if it was off. The record of what
  happened stays. The provider's backups and history can hold a deleted picture for as long as they are kept.
- Other data is not deleted automatically yet.

### Neon

Run `neon login`, `neon link` and `neon deploy` in the repository root. This writes `DATABASE_URL` to `.env.local`, or to
`.env` if that exists. The API reads both, and `.env.local` wins. It keeps a small pool of ordinary connections with `pg`,
because it is a long-running server. It works with Neon's pooled address.

## Questions

A test can mix multiple choice (MCQ) and coding questions. Staff write them in Assessment Studio, add them from the
question bank, or start from a ready-made test. The bank is in `apps/api/src/questionBank.ts`. Keep it out of `apps/web`:
candidates can read everything that the web app contains.

There are also written questions. Candidates type an answer, and staff give it marks in the report, next to the model
answer. Until every written answer has marks, the report says that the score is not final.

Your own papers go into the bank with **Import questions** in the question bank window. They are kept in the database
for your company only, so **never commit them here**: this repository is public. The file is JSON, with up to 100 questions
in the same form as `POST /api/v1/assessments/:id/questions`:

```json
{
  "topic": "Sample paper",
  "questions": [
    { "type": "MCQ", "description": "2 + 2?", "marks": 1, "options": [{ "text": "3", "correct": false }, { "text": "4", "correct": true }] },
    { "type": "WRITTEN", "description": "Why is the sky blue?", "marks": 3, "explanation": "Model answer for your team" }
  ]
}
```

## Email

Emails go through [Resend](https://resend.com). Set `RESEND_API_KEY`, `EMAIL_FROM` (on a domain verified in Resend) and
`WEB_URL` (used for the links). The audit log shows for each email whether Resend accepted it. That does not prove that it
arrived. Nothing is sent to the addresses in the demo data. Notes from reviewers are never sent to candidates.

## Code runner

Candidate code runs only in `apps/runner`. Each test gets a new container with no network, no capabilities, a read-only
filesystem, a non-root user, and limits on time, memory, CPU, processes and output. If the runner is not available, the
API answers 503 and nothing is scored.

Candidates can use JavaScript, TypeScript, Python 3, Java 25, C (gnu17) and C++20. In every language they write a function
`solution` that receives the inputs of the test and returns the answer. Java, C and C++ are compiled once, in a container
of their own, and the compiled program then runs in a new container for each test. Their starter code has the right types:
`apps/api/src/starters.ts` reads them from the test cases. In C, arrays come with their sizes, and `returnSize` gives back
the size of the result. Lists that mix text and numbers, such as `["PUT", 1, 2]`, arrive as text.

The runner controls Docker, so treat it as privileged. In production, put it on its own host that holds no other secrets
or data, make it reachable only from the API, and install [gVisor](https://gvisor.dev/docs/user_guide/install/) with
`RUNNER_RUNTIME=runsc`. The runner refuses to start in production without a runtime set.

Run `pnpm test:runner` for the isolation tests. They need Docker.
