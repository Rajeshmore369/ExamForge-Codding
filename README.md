# Recruitment Coding Assessment & AI Proctoring Platform

Professional monorepo foundation for a multi-tenant recruitment SaaS platform with HR workflows, coding assessments, isolated code execution, candidate invitations, secret exam codes, and AI-proctoring event capture.

## Architecture
- `apps/web` — Next.js candidate + HR frontend shell
- `apps/api` — TypeScript API, authentication, tenant/RBAC, assessment and exam APIs
- `apps/worker` — asynchronous evaluation/proctoring jobs
- `packages/shared` — shared types/contracts
- `prisma` — PostgreSQL schema
- `infra/docker` — local infrastructure
- `docs` — PRD, TRD, API/security/runbooks

## Core flow
Company → HR → Job/Criteria → Candidates → Assessment → Assignment/Secret Code → Email → Candidate pre-check → Proctored coding exam → Sandbox execution → Evaluation → HR review.

## Local start
1. Install Node.js 20+ and pnpm 10+.
2. Copy `.env.example` to `.env`.
3. Run `docker compose -f infra/docker/docker-compose.yml up -d`.
4. Run `pnpm install`.
5. Run `pnpm db:generate` and `pnpm db:migrate`.
6. Run `pnpm dev`.
7. Sign in at http://localhost:3000 as `sarah.jenkins@nexuscloud.io` (HR manager) or `alex.recruiter@nexuscloud.io` (recruiter). The API prints the demo password on start unless `SEED_PASSWORD` is set.

Run `pnpm test` for the login and access tests.

The repository is intentionally production-oriented but the AI models, email provider, object storage credentials, and hardened sandbox runtime must be configured before production use.
