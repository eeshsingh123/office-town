import type { DatabaseSync, StatementSync } from "node:sqlite";
import {
  type FoundEntry,
  type FoundPage,
  type FoundPageQuery,
  type FoundStatus,
  foundPageQuerySchema,
} from "@office-town/contract";
import { transaction } from "./database.ts";

// A key no source has listed for this long is forgotten, so the table stays small. One that went
// into a run stays while its run does (D-145).
export const EVENTS_KEPT_MS = 30 * 24 * 60 * 60 * 1000;

const AUTOMATION = "(SELECT ref FROM automations WHERE id = ?)";

// Each listed thing with the state of the run it last went into.
const FOUND = `
  WITH found AS (
    SELECT e.ref, e.key, e.title, e.sender, e.at, r.id AS run_id, r.number, r.status AS run_status,
      r.reason, t.id AS task_id,
      CASE
        WHEN r.ref IS NULL THEN CASE WHEN e.pending = 1 THEN 'running' ELSE 'not-run' END
        WHEN r.status IN ('done', 'review') THEN 'ran'
        WHEN r.status IN ('failed', 'stopped') THEN 'failed'
        WHEN r.status = 'skipped' THEN 'not-run'
        ELSE 'running'
      END AS state
    FROM automation_events e
    LEFT JOIN automation_runs r ON r.ref = e.run_ref
    LEFT JOIN tasks t ON t.ref = r.task_ref
    WHERE e.automation_ref = ${AUTOMATION} AND e.title IS NOT NULL
  )`;

const queries = {
  insert: `
    INSERT OR IGNORE INTO automation_events
      (automation_ref, key, at, seen_at, text, title, sender, depth, pending)
    VALUES (${AUTOMATION}, ?, ?, ?, ?, ?, ?, ?, ?)`,
  // Still listed by its source, so it is not forgotten and seen again as new.
  touch: `
    UPDATE automation_events SET seen_at = ?
    WHERE automation_ref = ${AUTOMATION} AND key = ? AND pending = 0`,
  pending: `
    SELECT count(*) AS count, min(seen_at) AS first, max(depth) AS depth FROM automation_events
    WHERE automation_ref = ${AUTOMATION} AND pending = 1`,
  attach: `
    UPDATE automation_events SET pending = 0, run_ref = (SELECT ref FROM automation_runs WHERE id = ?)
    WHERE ref IN (SELECT ref FROM automation_events
      WHERE automation_ref = ${AUTOMATION} AND pending = 1
      ORDER BY ref LIMIT ?)`,
  attachKeys: `
    UPDATE automation_events SET pending = 0, run_ref = (SELECT ref FROM automation_runs WHERE id = ?)
    WHERE automation_ref = ${AUTOMATION} AND text IS NOT NULL
      AND key IN (SELECT value FROM json_each(?))`,
  ofRun: `
    SELECT key, at, text FROM automation_events
    WHERE run_ref = (SELECT ref FROM automation_runs WHERE id = ?) ORDER BY ref`,
  forget: `
    UPDATE automation_events SET text = NULL
    WHERE run_ref = (SELECT ref FROM automation_runs WHERE id = ?)`,
  found: `${FOUND}
    SELECT * FROM found
    WHERE (? = 'all' OR state = ?) AND (? = '' OR title LIKE ? OR sender LIKE ?)
    ORDER BY at DESC, ref DESC LIMIT ? OFFSET ?`,
  counts: `${FOUND} SELECT state, count(*) AS count FROM found GROUP BY state`,
  runsOf: `
    SELECT r.number, r.status AS run_status FROM automation_events e
    JOIN automation_runs r ON r.ref = e.run_ref
    WHERE e.automation_ref = ${AUTOMATION} AND e.key IN (SELECT value FROM json_each(?))`,
  kept: `
    SELECT count(*) AS count FROM automation_events
    WHERE automation_ref = ${AUTOMATION} AND text IS NOT NULL
      AND key IN (SELECT value FROM json_each(?))`,
  prune: "DELETE FROM automation_events WHERE seen_at < ? AND pending = 0 AND run_ref IS NULL",
  state: "SELECT source_state AS state FROM automations WHERE id = ?",
  setState: "UPDATE automations SET source_state = ? WHERE id = ?",
};

export interface SeenEvent {
  key: string;
  // When it happened, as far as its source knows.
  at: number;
  text: string;
  // How it is listed on the automation's page; a source's start point has none.
  title?: string | undefined;
  from?: string | undefined;
  // How many automation runs in a row led to it: a file another run wrote counts one more.
  depth?: number;
}

export interface PendingEvents {
  count: number;
  first: number;
  depth: number;
}

export interface EventText {
  key: string;
  at: number;
  text: string;
}

interface FoundRow {
  key: string;
  title: string;
  sender: string | null;
  at: number;
  run_id: string | null;
  number: number | null;
  run_status: NonNullable<FoundEntry["run"]>["status"] | null;
  reason: string | null;
  task_id: string | null;
  state: FoundStatus;
}

const OPEN_RUN = new Set(["waiting", "queued", "working", "needs"]);

function entryOf(row: FoundRow): FoundEntry {
  const run =
    row.run_id === null || row.number === null || row.run_status === null
      ? undefined
      : {
          id: row.run_id,
          number: row.number,
          status: row.run_status,
          ...(row.reason === null ? {} : { reason: row.reason }),
          ...(row.task_id === null ? {} : { taskId: row.task_id }),
        };
  return {
    key: row.key,
    title: row.title,
    ...(row.sender === null ? {} : { from: row.sender }),
    at: new Date(row.at).toISOString(),
    status: row.state,
    ...(run === undefined ? {} : { run }),
  };
}

// What each automation's source has seen (D-128), so nothing starts a second run, and what waits
// for the next run. A source's own place (an ETag, the last look) is kept beside the automation.
export class AutomationEventsStore {
  readonly #db: DatabaseSync;
  readonly #statements: Record<keyof typeof queries, StatementSync>;

  constructor(db: DatabaseSync) {
    this.#db = db;
    this.#statements = Object.fromEntries(
      Object.entries(queries).map(([name, sql]) => [name, db.prepare(sql)]),
    ) as Record<keyof typeof queries, StatementSync>;
  }

  // How many were new. A known one is only remembered, never run; one with a title keeps its text,
  // so the user can still run it from its page.
  take(automationId: string, events: readonly SeenEvent[], known = false): number {
    const now = Date.now();
    let added = 0;
    transaction(this.#db, () => {
      for (const event of events) {
        const { changes } = this.#statements.insert.run(
          automationId,
          event.key,
          event.at,
          now,
          known && event.title === undefined ? null : event.text,
          event.title ?? null,
          event.from ?? null,
          event.depth ?? 0,
          known ? 0 : 1,
        );
        if (Number(changes) > 0) added += 1;
        else this.#statements.touch.run(now, automationId, event.key);
      }
    });
    return added;
  }

  pending(automationId: string): PendingEvents | undefined {
    const row = this.#statements.pending.get(automationId) as
      | { count: number; first: number | null; depth: number | null }
      | undefined;
    if (row === undefined || row.count === 0 || row.first === null) return undefined;
    return { count: row.count, first: row.first, depth: row.depth ?? 0 };
  }

  // The oldest waiting ones join the run; how many did.
  attach(automationId: string, runId: string, most: number): number {
    if (most <= 0) return 0;
    return Number(this.#statements.attach.run(runId, automationId, most).changes);
  }

  // Chosen ones join the run, wherever they were; only those whose text is still kept.
  attachKeys(automationId: string, runId: string, keys: readonly string[]): number {
    return Number(
      this.#statements.attachKeys.run(runId, automationId, JSON.stringify(keys)).changes,
    );
  }

  ofRun(runId: string): EventText[] {
    return (
      this.#statements.ofRun.all(runId) as { key: string; at: number; text: string | null }[]
    ).flatMap((row) => (row.text === null ? [] : [{ key: row.key, at: row.at, text: row.text }]));
  }

  // Once its run finished well, only the key, title and sender are kept; a failed run keeps the
  // text, so it can be retried (D-145).
  forget(runId: string): void {
    this.#statements.forget.run(runId);
  }

  found(automationId: string, query: FoundPageQuery): FoundPage {
    const { tab, text, limit, after } = foundPageQuerySchema.parse(query);
    const like = `%${text.replace(/[%_]/g, "")}%`;
    const rows = this.#statements.found.all(
      automationId,
      tab,
      tab,
      text,
      like,
      like,
      limit + 1,
      after,
    ) as unknown as FoundRow[];
    const counts = { all: 0, ran: 0, failed: 0, "not-run": 0 };
    for (const row of this.#statements.counts.all(automationId) as {
      state: FoundStatus;
      count: number;
    }[]) {
      counts.all += row.count;
      if (row.state !== "running") counts[row.state] = row.count;
    }
    return {
      items: rows.slice(0, limit).map(entryOf),
      ...(rows.length > limit ? { next: after + limit } : {}),
      counts,
    };
  }

  // The number of a run still open that holds one of these keys.
  openRunOf(automationId: string, keys: readonly string[]): number | undefined {
    const rows = this.#statements.runsOf.all(automationId, JSON.stringify(keys)) as {
      number: number | null;
      run_status: string | null;
    }[];
    return (
      rows.find((row) => row.run_status !== null && OPEN_RUN.has(row.run_status))?.number ??
      undefined
    );
  }

  // How many of these can still be run: their text is kept.
  runnable(automationId: string, keys: readonly string[]): number {
    const row = this.#statements.kept.get(automationId, JSON.stringify(keys)) as { count: number };
    return row.count;
  }

  prune(now = Date.now()): void {
    this.#statements.prune.run(now - EVENTS_KEPT_MS);
  }

  state<T>(automationId: string): T | undefined {
    const row = this.#statements.state.get(automationId) as { state: string | null } | undefined;
    return row?.state == null ? undefined : (JSON.parse(row.state) as T);
  }

  setState(automationId: string, state: unknown): void {
    this.#statements.setState.run(state === undefined ? null : JSON.stringify(state), automationId);
  }
}
