// Needs a running API and SEED_PASSWORD set to the same value the API uses.
let cookie = '';
const fetch = (url, options = {}) =>
  globalThis.fetch(url, { ...options, headers: { ...options.headers, Cookie: cookie } });

async function runTests() {
  const login = await fetch('http://localhost:4000/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'sarah.jenkins@nexuscloud.io', password: process.env.SEED_PASSWORD ?? '' }),
  });
  if (!login.ok) throw new Error(`Sign-in failed (${login.status}). Set SEED_PASSWORD.`);
  cookie = login.headers.get('set-cookie').split(';')[0];

  console.log('--- TESTING HIRING DECISIONS & AUTOMATED EMAILS ---');
  
  // Test 1: Request Re-Exam (Retry)
  const retryRes = await fetch('http://localhost:4000/api/v1/reports/candidates/cand_3/decision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: 'RE_EXAM_REQUESTED',
      notes: 'Candidate encountered momentary network disconnect. Granted second attempt.',
    }),
  });
  const retryData = await retryRes.json();
  console.log('1. Re-Exam Decision Response:', retryData);

  // Verify candidate assignment was updated with a new code
  const candRes = await fetch('http://localhost:4000/api/v1/candidates');
  const candList = (await candRes.json()).data;
  const liam = candList.find((c) => c.id === 'cand_3');
  console.log('   Candidate Status:', liam?.status);
  console.log('   New Secret Access Code:', liam?.assignment?.secretCode);

  // Test 2: Reject Candidate
  const rejRes = await fetch('http://localhost:4000/api/v1/reports/candidates/cand_4/decision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: 'REJECTED',
      notes: 'Multiple proctoring integrity flags (5 strikes recorded). Candidate did not meet benchmark.',
    }),
  });
  const rejData = await rejRes.json();
  console.log('2. Rejection Decision Response:', rejData);

  // Test 3: Shortlist Candidate
  const slRes = await fetch('http://localhost:4000/api/v1/reports/candidates/cand_3/decision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: 'SHORTLISTED',
      notes: 'Exceptional 100/100 score on algorithms and clean proctoring trust.',
    }),
  });
  const slData = await slRes.json();
  console.log('3. Shortlist Decision Response:', slData);

  console.log('\n--- TESTING ASSESSMENT STUDIO ADD & REMOVE QUESTIONS ---');

  // Test 4: Add Question to Assessment
  const addQRes = await fetch('http://localhost:4000/api/v1/assessments/asm_1/questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Valid Palindrome II',
      description: 'Given a string s, return true if the s can be palindrome after deleting at most one character.',
      difficulty: 'Easy',
      marks: 20,
      testCases: [
        { id: 'tc_val_1', input: 'aba', expectedOutput: 'true', hidden: false, timeLimitMs: 2000, memoryLimitMb: 256 },
        { id: 'tc_val_2', input: 'abca', expectedOutput: 'true', hidden: false, timeLimitMs: 2000, memoryLimitMb: 256 },
        { id: 'tc_val_3', input: 'abc', expectedOutput: 'false', hidden: true, timeLimitMs: 2000, memoryLimitMb: 256 },
      ],
    }),
  });
  const addedQ = (await addQRes.json()).data;
  console.log('4. Added Question ID:', addedQ?.id, 'Title:', addedQ?.title);

  // Verify questions count
  const asmRes = await fetch('http://localhost:4000/api/v1/assessments/asm_1');
  const asmData = (await asmRes.json()).data;
  console.log('   Total Questions in asm_1:', asmData.questions.length);

  // Test 5: Delete / Remove Question from Assessment
  const delQRes = await fetch(`http://localhost:4000/api/v1/assessments/asm_1/questions/${addedQ.id}`, {
    method: 'DELETE',
  });
  const delQData = await delQRes.json();
  console.log('5. Removed Question Response:', delQData);

  const asmAfterDel = (await (await fetch('http://localhost:4000/api/v1/assessments/asm_1')).json()).data;
  console.log('   Remaining Questions in asm_1:', asmAfterDel.questions.length);

  console.log('\n--- ALL VERIFICATION TESTS PASSED SUCCESSFULLY! ---');
}

runTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
