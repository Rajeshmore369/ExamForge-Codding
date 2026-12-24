import { randomBytes } from 'node:crypto';
import { Client } from 'pg';

const server = process.env.TEST_DATABASE_URL;

/**
 * Settings for an API under test. With TEST_DATABASE_URL, each test file gets its own new database on that server,
 * which is removed at the end. Without it, data is kept in memory. A DATABASE_URL from .env is never used.
 */
export async function testEnvironment(): Promise<{ NODE_ENV: string; DATABASE_URL: string }> {
  return { NODE_ENV: 'test', DATABASE_URL: server ? (await createDatabase(server)).href : '' };
}

export async function createDatabase(serverUrl: string): Promise<URL> {
  const name = `examforge_test_${randomBytes(6).toString('hex')}`;
  await query(serverUrl, `CREATE DATABASE ${name}`);
  created.push(name);
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return url;
}

export async function query(url: string | URL, sql: string) {
  const client = new Client({ connectionString: String(url) });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}

/** Ends the exam that a candidate is taking, if any, because nobody can be invited while one is running. */
export async function endRunningExam(api: string, staff: string, candidateId: string) {
  const call = async (path: string, method = 'GET') =>
    (await fetch(api + path, { method, headers: { Cookie: staff } })).json();
  await call(`/candidates/${candidateId}/stop-exam`, 'POST');
  for (let i = 0; i < 100; i++) {
    const { assignment } = (await call('/candidates')).data.find((c: any) => c.id === candidateId);
    if (assignment?.state !== 'IN_PROGRESS') return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`The exam of ${candidateId} did not end`);
}

const created: string[] = [];

export async function removeDatabases() {
  for (const name of created.splice(0)) await query(server!, `DROP DATABASE ${name} WITH (FORCE)`);
}
