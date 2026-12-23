import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { ExamSession } from '@platform/shared';
import { query, removeDatabases, testEnvironment } from './environment';

const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';
let url = '';
let api: typeof import('../src/db') & typeof import('../src/proctoring');

before(async () => {
  Object.assign(process.env, await testEnvironment());
  url = process.env.DATABASE_URL!;
  api = { ...(await import('../src/db')), ...(await import('../src/proctoring')) };
  await api.db.open();
});
after(async () => {
  await api.db.close();
  await removeDatabases();
});

test('pictures are deleted after 1 day and their events stay', async () => {
  const { db, recordEvent, PICTURE_LIFETIME_MS } = api;
  assert.equal(PICTURE_LIFETIME_MS, 86_400_000);
  const session = [...db.examSessions.values()][0] as ExamSession;
  recordEvent(session, { type: 'NO_FACE', evidenceBase64: JPEG });
  recordEvent(session, { type: 'MULTIPLE_FACES', evidenceBase64: JPEG });
  recordEvent(session, { type: 'TAB_SWITCH' });
  const events = session.proctoringSession.events.slice(-3);
  events[0].occurredAt = new Date(Date.now() - PICTURE_LIFETIME_MS - 1000).toISOString();
  events[1].occurredAt = new Date(Date.now() - PICTURE_LIFETIME_MS + 60_000).toISOString();
  await db.save();
  const pictures = async () => (await db.withEvidence(session)).proctoringSession.events.slice(-3).map((e) => e.evidenceUrl);
  assert.deepEqual(await pictures(), [JPEG, JPEG, undefined]);

  await db.deletePicturesBefore(Date.now() - PICTURE_LIFETIME_MS);
  assert.deepEqual(await pictures(), [undefined, JPEG, undefined]);
  assert.deepEqual(events.map((e) => [e.type, Boolean(e.evidenceDeletedAt)]), [
    ['NO_FACE', true],
    ['MULTIPLE_FACES', false],
    ['TAB_SWITCH', false],
  ]);
  if (url) {
    const rows = await query(
      url,
      `SELECT evidence, data->>'evidenceDeletedAt' AS deleted FROM proctoring_events WHERE id = '${events[0].id}'`,
    );
    assert.deepEqual(rows, [{ evidence: null, deleted: events[0].evidenceDeletedAt }]);
  }
});
