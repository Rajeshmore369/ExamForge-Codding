import { randomUUID } from 'crypto';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { Pool, PoolClient } from 'pg';
import type { ExamSession, ProctoringEvent } from '@platform/shared';

/**
 * Records are read from memory and written to PostgreSQL before a request is answered. This keeps exam rules
 * simple, because no other request can change a record between two steps. The cost is that only one API may run
 * at a time: a newer one takes over, and the older one stops at its next write.
 */
export class Table<T> extends Map<string, T> {
  readonly changed = new Set<string>();
  readonly removed = new Set<string>();

  constructor(
    readonly name: string,
    /** What is stored. Leaves out other records that this one points to. */
    readonly toRow: (record: T) => unknown = (record) => record,
  ) {
    super();
  }

  override set(id: string, record: T): this {
    this.changed.add(id);
    this.removed.delete(id);
    return super.set(id, record);
  }

  override delete(id: string): boolean {
    this.changed.delete(id);
    this.removed.add(id);
    return super.delete(id);
  }

  /** Call this after changing a record in place. */
  save(id: string) {
    if (this.has(id)) this.changed.add(id);
  }

  /** Adds a record that came from the database. */
  load(id: string, record: T) {
    super.set(id, record);
  }
}

// PostgreSQL cannot store these in JSON, and candidates control some of the text.
const storable = (_key: string, value: unknown) =>
  typeof value === 'string'
    ? value.replace(/\0/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd')
    : value;
const toJson = (value: unknown) => JSON.stringify(value, storable);

class ReplacedError extends Error {}

type Write = { sql: string; values: unknown[] };

export class Store {
  private pool: Pool | undefined;
  private readonly token = randomUUID();
  private queue: Promise<void> = Promise.resolve();
  private nextWrite: Promise<void> | undefined;
  private replaceAll = false;
  private savedEvents = new Map<string, number>();
  // Only used by tests, to find records that were changed without being saved.
  private lastJson = process.env.NODE_ENV === 'test' ? new Map<string, string>() : undefined;

  constructor(
    /** In an order where a record comes after the records it points to. */
    private tables: Table<any>[],
    private sessions: Table<ExamSession>,
  ) {}

  /** Connects, updates the tables and takes over writing. Returns whether the database already had data. */
  async open(url: string, loaders: Map<Table<any>, (id: string, data: any) => void>): Promise<boolean> {
    this.pool = new Pool({ connectionString: url, max: 3, connectionTimeoutMillis: 10_000 });
    this.pool.on('error', (err) => console.error('Database connection lost:', err.message));
    await this.inTransaction(async (client) => {
      await migrate(client);
      await client.query(
        'INSERT INTO api_owner (token) VALUES ($1) ON CONFLICT (id) DO UPDATE SET token = EXCLUDED.token',
        [this.token],
      );
    });

    let found = false;
    for (const table of this.tables) {
      const { rows } = await this.pool.query(`SELECT id, data FROM ${table.name} ORDER BY seq`);
      for (const { id, data } of rows) loaders.get(table)!(id, data);
      found ||= rows.length > 0;
      if (table === this.sessions) await this.loadEvents();
    }
    return found;
  }

  private async loadEvents() {
    const { rows } = await this.pool!.query(
      'SELECT exam_session_id, data, evidence IS NOT NULL AS pictured FROM proctoring_events ORDER BY seq',
    );
    for (const { exam_session_id: id, data, pictured } of rows) {
      const { events } = this.sessions.get(id)!.proctoringSession;
      events.push(pictured ? { ...data, hasEvidence: true } : data);
      this.savedEvents.set(id, events.length);
    }
  }

  /** The next save removes everything in the database first, except sign-ins. */
  replaceEverything() {
    this.replaceAll = true;
    this.savedEvents.clear();
  }

  /**
   * Writes every change made so far. Fails if that is not possible, and the changes stay waiting. Everyone who asks
   * before the next write starts shares it. With a write for each request, a busy exam would fall further and further behind.
   */
  save(): Promise<void> {
    this.nextWrite ??= this.enqueue(() => {
      this.nextWrite = undefined;
      return this.write();
    });
    return this.nextWrite;
  }

  private enqueue(job: () => Promise<void>): Promise<void> {
    const work = this.queue.then(job);
    this.queue = work.catch(() => {});
    return work;
  }

  /**
   * Finds old pictures in memory, so the database is asked only when there is something to delete. A serverless
   * database such as Neon can then sleep.
   */
  deletePicturesBefore(time: number): Promise<void> {
    return this.enqueue(async () => {
      const old = [...this.sessions.values()]
        .flatMap((session) => session.proctoringSession.events)
        // With a database, a picture that is still in memory is not saved yet. It is deleted after that.
        .filter((e) => (this.pool ? e.hasEvidence : e.evidenceUrl) && Date.parse(e.occurredAt) < time);
      if (!old.length) return;
      const evidenceDeletedAt = new Date().toISOString();
      if (this.pool) {
        await this.writeAsOwner([
          {
            sql: `UPDATE proctoring_events SET evidence = NULL, data = data || jsonb_build_object('evidenceDeletedAt', $2::text)
                  WHERE id = ANY($1)`,
            values: [old.map((e) => e.id), evidenceDeletedAt],
          },
        ]);
      }
      for (const event of old) {
        delete event.evidenceUrl;
        delete event.hasEvidence;
        event.evidenceDeletedAt = evidenceDeletedAt;
      }
      console.log(`Deleted ${old.length} old camera pictures`);
    });
  }

  private async write() {
    const { writes, commit, undo } = this.takeChanges();
    if (!this.pool || !writes.length) return commit();
    try {
      await this.writeAsOwner(writes);
      commit();
    } catch (err) {
      undo();
      throw err;
    }
  }

  private async writeAsOwner(writes: Write[]) {
    try {
      await this.inTransaction(async (client) => {
        // The lock makes a newer API wait for this write, and so read it.
        const owner = await client.query('SELECT token FROM api_owner FOR SHARE');
        if (owner.rows[0]?.token !== this.token) throw new ReplacedError();
        for (const { sql, values } of writes) await client.query(sql, values);
      });
    } catch (err) {
      if (err instanceof ReplacedError) {
        console.error('Another API has taken over this database. This one stops now.');
        process.exit(1);
      }
      throw err;
    }
  }

  /** Copies all waiting changes at one moment. Later changes wait for the next write. */
  private takeChanges() {
    this.findUnsavedChanges();
    const writes: Write[] = [];
    const taken = this.tables.map((table) => ({ table, changed: [...table.changed], removed: [...table.removed] }));
    const { replaceAll } = this;
    const pictures: { event: ProctoringEvent; evidence: string }[] = [];
    const eventCounts = new Map<string, number>();

    if (replaceAll) {
      const names = this.tables.filter((t) => t.name !== 'logins').map((t) => t.name);
      writes.push({ sql: `TRUNCATE ${names.join(', ')}, proctoring_events`, values: [] });
    }
    for (const { table, removed } of [...taken].reverse()) {
      if (removed.length) writes.push({ sql: `DELETE FROM ${table.name} WHERE id = ANY($1)`, values: [removed] });
      table.removed.clear();
    }
    for (const { table, changed } of taken) {
      table.changed.clear();
      if (!changed.length || !this.pool) continue;
      writes.push({
        sql: `INSERT INTO ${table.name} (id, data) SELECT * FROM unnest($1::text[], $2::text[]::jsonb[])
              ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
        values: [changed, changed.map((id) => toJson(table.toRow(table.get(id))))],
      });
      if (table !== this.sessions) continue;
      for (const id of changed) {
        const { events } = this.sessions.get(id)!.proctoringSession;
        const added = events.slice(this.savedEvents.get(id) ?? 0);
        if (!added.length) continue;
        eventCounts.set(id, events.length);
        writes.push({
          sql: `INSERT INTO proctoring_events (id, exam_session_id, data, evidence)
                SELECT e.id, $1, e.data, e.evidence FROM unnest($2::text[], $3::text[]::jsonb[], $4::text[]) AS e (id, data, evidence)
                ON CONFLICT (id) DO NOTHING`,
          values: [
            id,
            added.map((e) => e.id),
            added.map(({ evidenceUrl: _evidence, ...event }) => toJson(event)),
            added.map((e) => e.evidenceUrl ?? null),
          ],
        });
        for (const event of added) if (event.evidenceUrl) pictures.push({ event, evidence: event.evidenceUrl });
      }
    }
    this.replaceAll = false;

    return {
      writes,
      commit: () => {
        eventCounts.forEach((count, id) => this.savedEvents.set(id, count));
        // Pictures would fill the memory, so they stay in the database until a report needs them.
        for (const { event } of pictures) {
          delete event.evidenceUrl;
          event.hasEvidence = true;
        }
      },
      undo: () => {
        this.replaceAll ||= replaceAll;
        for (const { table, changed, removed } of taken) {
          for (const id of changed) table.save(id);
          for (const id of removed) if (!table.has(id)) table.removed.add(id);
        }
      },
    };
  }

  private findUnsavedChanges() {
    if (!this.lastJson) return;
    for (const table of this.tables) {
      for (const [id, record] of table) {
        const key = `${table.name}/${id}`;
        const json = toJson(table.toRow(record));
        const last = this.lastJson.get(key);
        if (last !== undefined && last !== json && !table.changed.has(id)) {
          throw new Error(`${key} was changed without being saved`);
        }
        this.lastJson.set(key, json);
      }
    }
  }

  /** The events of an exam with their pictures. */
  async eventsWithEvidence(session: ExamSession): Promise<ProctoringEvent[]> {
    const { events } = session.proctoringSession;
    if (!this.pool || !events.some((e) => e.hasEvidence)) return events;
    const { rows } = await this.pool.query(
      'SELECT id, evidence FROM proctoring_events WHERE exam_session_id = $1 AND evidence IS NOT NULL',
      [session.id],
    );
    const evidence = new Map<string, string>(rows.map((row) => [row.id, row.evidence]));
    return events.map((event) => ({ ...event, evidenceUrl: event.evidenceUrl ?? evidence.get(event.id) }));
  }

  async close() {
    await this.save().finally(() => this.pool?.end());
  }

  private async inTransaction(work: (client: PoolClient) => Promise<void>) {
    const client = await this.pool!.connect();
    let broken: Error | undefined;
    try {
      await client.query('BEGIN');
      await work(client);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch((e: Error) => (broken = e));
      throw err;
    } finally {
      client.release(broken);
    }
  }
}

/** Runs each new file in apps/api/migrations once, in the order of their names. */
async function migrate(client: PoolClient) {
  await client.query('SELECT pg_advisory_xact_lock(4127001)');
  await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const { rows } = await client.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map((row) => row.name));
  const folder = join(__dirname, '..', 'migrations');
  for (const name of readdirSync(folder).filter((f) => f.endsWith('.sql')).sort()) {
    if (applied.has(name)) continue;
    await client.query(readFileSync(join(folder, name), 'utf8'));
    await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
  }
}
