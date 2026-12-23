# API Surface (planned)

## Auth
POST /api/v1/auth/register-company
POST /api/v1/auth/login
POST /api/v1/auth/refresh
POST /api/v1/auth/logout

## HR
GET/POST /api/v1/company/users
PATCH/DELETE /api/v1/company/users/:id

## Jobs/Candidates
GET/POST /api/v1/jobs
GET/PATCH/DELETE /api/v1/jobs/:id
GET/POST /api/v1/candidates
POST /api/v1/candidates/import
PATCH /api/v1/candidates/:id

## Assessments
GET/POST /api/v1/assessments
GET/PATCH/DELETE /api/v1/assessments/:id
POST /api/v1/assessments/:id/questions
POST /api/v1/assessments/:id/assign
POST /api/v1/assessments/:id/schedule

## Candidate exam
POST /api/v1/exam/authenticate
POST /api/v1/exam/precheck
POST /api/v1/exam/start
POST /api/v1/exam/:sessionId/draft — saves code as it is typed; graded when the exam ends
POST /api/v1/exam/:sessionId/submissions
POST /api/v1/exam/:sessionId/submit

## Proctoring
POST /api/v1/proctoring/:sessionId/events — type, optional JPEG and detail; the server sets severity, trust and strikes
POST /api/v1/proctoring/:sessionId/heartbeat — every 10 seconds; time without it is reported as not monitored
GET /api/v1/proctoring/:sessionId/timeline

Five strikes end the exam. Only events the browser knows for certain give a strike: leaving the page, outside paste or copy, developer tools, and a camera or microphone that stops. Face and voice signals can be wrong, so they only lower the trust score, up to a limit, for a person to review. All of these signals come from the candidate's own browser and can be forged.

## Reports
GET /api/v1/reports/candidates/:id
GET /api/v1/reports/assessments/:id
