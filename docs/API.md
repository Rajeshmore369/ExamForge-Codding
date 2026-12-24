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
GET /api/v1/question-bank — ready-made questions and tests, for staff only because it holds correct answers
POST /api/v1/question-bank/import — `topic` and up to 100 `questions` for your company's own bank; skips those already there
POST /api/v1/question-bank/delete — `ids` of questions that your company imported
POST /api/v1/assessments/:id/questions — `type` is `MCQ`, `CODING` or `WRITTEN`
POST /api/v1/assessments/:id/questions/from-bank — `ids` from the question bank
DELETE /api/v1/assessments/:id/questions/:questionId
POST /api/v1/assessments/:id/assign — `candidateIds`; emails each one a new code and answers with those who were invited. It leaves out anyone who is taking an exam, already has a code for this test or has finished it. An unused code for another test stops working
PATCH /api/v1/assessments/:id — `phonesAllowed`, `schedule` or both
POST /api/v1/assessments/:id/stop — ends the exam for everyone taking the test and lets nobody else start; answers `stopped`, the number of exams it ended
POST /api/v1/assessments/:id/reopen — lets candidates start again; ended exams stay ended
POST /api/v1/candidates/:id/stop-exam — ends the running exam of one candidate

## Candidate exam
POST /api/v1/exam/authenticate
POST /api/v1/exam/precheck
POST /api/v1/exam/start
POST /api/v1/exam/:sessionId/draft — saves code as it is typed; graded when the exam ends
POST /api/v1/exam/:sessionId/choice — saves the chosen options of a multiple choice question, and optionally the candidate's `explanation` of the choice (up to 2,000 characters); never says whether they are right
POST /api/v1/exam/:sessionId/written-answer — saves the `text` of a written answer (up to 20,000 characters); staff mark it after the exam
POST /api/v1/exam/:sessionId/submissions — `language` is javascript, typescript, python, java, c or cpp
POST /api/v1/exam/:sessionId/submit

A multiple choice question gives its marks only when all correct options and no others are chosen. The candidate's explanation never changes the marks and is shown to staff in the report. Candidates never get the correct options, and the total they see during the exam leaves out multiple choice. The questions of a test cannot change while a candidate is taking it.

## Proctoring
POST /api/v1/proctoring/:sessionId/events — type, optional JPEG and detail; the server sets severity, trust and strikes
POST /api/v1/proctoring/:sessionId/heartbeat — every 10 seconds; time without it is reported as not monitored
GET /api/v1/proctoring/:sessionId/timeline

Five strikes end the exam. Only events the browser knows for certain give a strike: leaving the page, outside paste or copy, developer tools, and a camera or microphone that stops. Face and voice signals can be wrong, so they only lower the trust score, up to a limit, for a person to review. All of these signals come from the candidate's own browser and can be forged. An event can carry an `eventId` (a UUID), and the same `eventId` counts once.

A test with a `schedule` (`opensAt`, `lastStartAt`, `timeZone`) can be started only between the two times. Before that, a right code gets `403 EXAM_NOT_OPEN` with the times and the server's clock, but no questions. Afterwards it gets `403 EXAM_CLOSED`. Everyone has the full time limit from their own start. Codes for such a test work until `lastStartAt` instead of 7 days, also when the schedule is changed after the invitation. `schedule: null` removes it and gives waiting candidates 7 more days. A new attempt that staff grant after the test has opened can be started at any time.

Administrators and HR managers can stop a test. Running exams end at that moment with the answers saved so far and are graded as at the deadline. Codes given before then get `403 EXAM_STOPPED`, also when the schedule is changed, until the test is reopened. A new attempt that staff grant after the stop can be started. A stopped exam has `endedByStaff`, and the audit log names who stopped it.

Candidates can use a phone, unless `phonesAllowed` is false on the test (`PATCH /api/v1/assessments/{id}`). Then phones and tablets get `403 PHONE_NOT_ALLOWED`. The browser says what it is, so this can be got around. Leaving the page, which includes answering a call or locking the screen, is one strike there too, and the camera gets a few seconds to come back afterwards. On touch screens, losing focus counts after 2 seconds instead of 0.3, because brushing the notification bar takes focus. A phone keyboard's own paste button sends no paste event, so only pastes over 80 characters are noticed. The report says when a phone was used.

## Reports
GET /api/v1/reports/candidates/:id — the exam that the candidate finished last
POST /api/v1/reports/candidates/:id/marks — `questionId` and `score` for one written answer, in whole or half marks
GET /api/v1/reports/export — an Excel file with the latest report of every student for each test they finished; `assessmentId` limits it to one test, `timeZone` (such as `Asia/Kolkata`) sets the clock for its times

A candidate can take more than one test, and each attempt has its own report. The report, its marks and its decision take `?assignmentId=` to name the attempt. `GET /api/v1/candidates` lists the latest result of each test in `results`. A new attempt at a test replaces the earlier result only in these lists and in the Excel file.
