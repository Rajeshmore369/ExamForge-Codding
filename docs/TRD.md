# Technical Requirements Document

## 1. Architecture
Next.js + TypeScript web application; TypeScript API; PostgreSQL/Prisma; Redis/BullMQ; isolated code-execution workers; separate proctoring service; S3-compatible object storage; transactional email provider.

## 2. Services
- Identity/Auth
- Tenant & RBAC
- Jobs & Criteria
- Candidate Management
- Assessment Authoring
- Scheduling & Notifications
- Exam Session
- Code Evaluation
- Proctoring
- Reporting/Audit

## 3. API conventions
Base path `/api/v1`; JSON; request IDs; consistent `{data, meta}` success and `{error:{code,message,details}}` failure shape; cursor pagination for large collections.

## 4. Security
TLS everywhere; Argon2id/bcrypt password hashing; short-lived access tokens + refresh rotation; RBAC enforced server-side; tenant ID never trusted from client; rate limiting; audit logs; secrets manager; encrypted storage; least-privilege IAM; CSP and secure headers.

## 5. Sandbox
Never execute candidate source in the API process. Each submission is queued and executed in a disposable isolated runtime with no network, strict CPU/memory/process/time limits, read-only base filesystem, ephemeral workspace and forced cleanup. Production hardening should evaluate gVisor/Firecracker or a mature execution service such as Judge0.

## 6. Proctoring
Browser collects permission state, camera/microphone availability, visibility/fullscreen events and sends authorized signals over a secure session channel. AI service can emit `NO_FACE`, `MULTIPLE_FACES`, `FACE_CHANGED`, `VOICE_DETECTED` and similar events. Evidence is timestamped and retained under a documented privacy policy.

## 7. State machine
INVITED → SCHEDULED → AUTHENTICATING → PRECHECK → READY → IN_PROGRESS → SUBMITTED → EVALUATING → COMPLETED. Exception states include EXPIRED, CANCELLED and TECHNICAL_FAILURE.

## 8. Reliability
Idempotent assignment/email/submission operations; queue retries with backoff; dead-letter handling; database backups; structured logs; health/readiness endpoints; metrics and alerting.

## 9. AWS production target
CloudFront/WAF → ALB → ECS/EKS services; RDS PostgreSQL; ElastiCache Redis; S3; Secrets Manager; CloudWatch/OpenTelemetry. Sandbox workloads isolated into dedicated compute/network boundaries.

## 10. Implementation phases
Foundation → HR/RBAC → Jobs/Candidates → Assessment Builder → Email/Secret Codes → Exam UI → Sandbox → Evaluation → Proctoring → Reports → Security hardening → AWS deployment.
