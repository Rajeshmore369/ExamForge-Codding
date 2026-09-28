# Product Requirements Document
## Recruitment Coding Assessment & AI Proctoring Platform

### 1. Objective
Provide companies with a secure multi-tenant recruitment workflow for candidate eligibility, coding assessments, scheduled invitations, isolated code execution, and reviewable AI-proctoring evidence.

### 2. Actors
Super Admin, Company Admin, HR Manager, Recruiter, Candidate.

### 3. Core capabilities
- Company registration and tenant isolation
- HR team and RBAC management
- Job creation and eligibility criteria
- Candidate import and lifecycle management
- Assessment/question/test-case authoring
- Candidate assignment and unique secret codes
- Scheduled invitation/reminder/completion emails
- Candidate pre-check for camera, microphone and browser requirements
- Proctored coding IDE with timer and supported languages
- Queue-backed sandbox execution with CPU/memory/time/network controls
- Automated scoring and submission history
- Proctoring event timeline and evidence review
- HR reporting and audit logs

### 4. Non-goals for MVP
- Autonomous hiring decisions
- Guaranteed cheat detection
- Unrestricted code execution
- Long-term storage of raw camera/audio without explicit retention policy

### 5. Candidate journey
Invitation → eligibility confirmation → scheduled email → email + secret code → authentication → pre-check → proctored exam → sandbox evaluation → submission → completion email.

### 6. HR journey
Company → job → criteria → candidates → assessment → questions → schedule → assign → monitor status → review coding results/proctoring events → recruitment action.

### 7. Proctoring principle
The system records objective browser/device events and model-generated signals. Signals are evidence for human review, not an automatic assertion of cheating.

### 8. MVP acceptance criteria
A company can create an HR user, create a job, import candidates, create an assessment, assign candidates, generate candidate-specific codes, send an invitation, run a coding exam, execute code in an isolated worker, store results, capture proctoring events, and review a candidate report.
