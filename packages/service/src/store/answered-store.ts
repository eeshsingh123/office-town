import { randomUUID } from "node:crypto";
import type { DatabaseSync, StatementSync } from "node:sqlite";
import {
  ANSWERED_PAGE,
  type AnsweredPage,
  type AnsweredQuery,
  type AnsweredRequest,
  type AnsweredType,
  EXCHANGE_CHARS,
  EXCHANGE_LINES,
  type ExchangeLine,
  type SessionEvent,
  type UserRequestEvent,
} from "@office-town/contract";

export const REQUEST_TYPES = new Set<string>([
  "permission.requested",
  "question.requested",
  "proposal.requested",
  "plan.requested",
  "checklist.requested",
  "retry.requested",
]);

export interface Answered {
  type: AnsweredType;
  want: string;
  lines: ExchangeLine[];
}

const clip = (text: string) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= EXCHANGE_CHARS ? flat : `${flat.slice(0, EXCHANGE_CHARS - 1).trimEnd()}…`;
};

const line = (asked: string, answer: string): ExchangeLine => ({
  asked: clip(asked) || "Something",
  answer: clip(answer) || "Answered",
});

// "Sent back" carries the user's note, which is the answer itself.
function verdict(outcome: string, note: string | undefined): string {
  if (outcome === "approved") return "Approved";
  if (outcome === "declined") return "Declined";
  return note === undefined || note.trim() === "" ? "Sent back" : `Sent back: ${note}`;
}

// A few names, then how many more.
function listed(names: string[]): string {
  const shown = names.slice(0, 3).join("; ");
  return names.length > 3 ? `${shown} and ${names.length - 3} more` : shown;
}

// What the user answered, in plain lines; undefined when the user did not answer it themself
// (the level, an automation or a connector's permission did, or it was cancelled).
export function answeredOf(
  request: UserRequestEvent,
  resolution: SessionEvent,
): Answered | undefined {
  const payload = resolution.payload as { outcome?: string; answeredBy?: unknown };
  if (payload.outcome === undefined || payload.outcome === "cancelled") return undefined;
  if (payload.answeredBy !== undefined && payload.answeredBy !== "user") return undefined;
  switch (request.type) {
    case "question.requested": {
      if (resolution.type !== "question.resolved") return undefined;
      const answers = resolution.payload.answers ?? [];
      return {
        type: "question",
        want: "asked a question",
        lines: request.payload.questions.map((question) =>
          line(
            question.text,
            answers.find((one) => one.questionId === question.questionId)?.selected.join(", ") ??
              "No answer",
          ),
        ),
      };
    }
    case "permission.requested": {
      if (resolution.type !== "permission.resolved") return undefined;
      const allowed = resolution.payload.outcome === "allowed";
      return {
        type: "approval",
        want: request.payload.tool === undefined ? "asked for your OK" : "asked to use an app",
        lines: [line(request.payload.title, allowed ? "Allowed" : "Denied")],
      };
    }
    case "proposal.requested": {
      if (resolution.type !== "proposal.resolved") return undefined;
      const { team, departmentId } = request.payload;
      return {
        type: "decisions",
        want: departmentId === undefined ? "proposed a team" : "asked to change the team",
        lines: [
          line(
            `${team.name}: ${listed(team.roles.map((one) => one.role))}`,
            verdict(resolution.payload.outcome, resolution.payload.note),
          ),
        ],
      };
    }
    case "plan.requested": {
      if (resolution.type !== "plan.resolved") return undefined;
      return {
        type: "decisions",
        want: request.payload.replan ? "asked to change the plan" : "proposed a plan",
        lines: [
          line(
            listed(request.payload.pieces.map((piece) => piece.title)),
            verdict(resolution.payload.outcome, resolution.payload.note),
          ),
        ],
      };
    }
    case "checklist.requested": {
      if (resolution.type !== "checklist.resolved") return undefined;
      return {
        type: "decisions",
        want: "had a checklist to approve",
        lines: [
          line(
            listed(request.payload.items.map((item) => item.check)),
            verdict(resolution.payload.outcome, undefined),
          ),
        ],
      };
    }
    case "retry.requested": {
      if (resolution.type !== "retry.resolved") return undefined;
      return {
        type: "decisions",
        want: "stopped after an error",
        lines: [
          line(
            request.payload.error ?? "It stopped after an error.",
            resolution.payload.outcome === "retried" ? "Tried again" : "Stopped",
          ),
        ],
      };
    }
  }
}

export const INSERT_ANSWERED = `
  INSERT INTO answered_requests
    (id, session_ref, request_id, type, data, search, asked_at, answered_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;

const queries = {
  insert: INSERT_ANSWERED,
  latestOf: `
    SELECT data FROM answered_requests a
    WHERE a.session_ref = (SELECT ref FROM sessions WHERE id = ?) AND a.request_id = ?
    ORDER BY a.ref DESC LIMIT 1`,
};

const PAGE_SELECT = `
  SELECT a.id, a.request_id AS requestId, a.type, a.data, a.asked_at AS askedAt,
    a.answered_at AS answeredAt, s.id AS sessionId, t.id AS taskId, ag.id AS agentId
  FROM answered_requests a
  JOIN sessions s ON s.ref = a.session_ref
  JOIN tasks t ON t.ref = s.task_ref
  JOIN agents ag ON ag.ref = s.agent_ref`;

interface Row {
  id: string;
  requestId: string;
  type: AnsweredType;
  data: string;
  askedAt: number;
  answeredAt: number;
  sessionId: string;
  taskId: string;
  agentId: string;
}

interface Data {
  want: string;
  lines: ExchangeLine[];
}

function toAnswered(row: Row): AnsweredRequest {
  const { want, lines } = JSON.parse(row.data) as Data;
  const more = lines.length - EXCHANGE_LINES;
  return {
    id: row.id,
    taskId: row.taskId,
    sessionId: row.sessionId,
    agentId: row.agentId,
    requestId: row.requestId,
    type: row.type,
    want,
    exchange: lines.slice(0, EXCHANGE_LINES),
    ...(more > 0 ? { more } : {}),
    askedAt: new Date(row.askedAt).toISOString(),
    answeredAt: new Date(row.answeredAt).toISOString(),
  };
}

// Requests the user answered, kept with their task's sessions (D-148), read a page at a time.
export class AnsweredStore {
  readonly #db: DatabaseSync;
  readonly #statements: Record<keyof typeof queries, StatementSync>;

  constructor(db: DatabaseSync) {
    this.#db = db;
    this.#statements = Object.fromEntries(
      Object.entries(queries).map(([name, sql]) => [name, db.prepare(sql)]),
    ) as Record<keyof typeof queries, StatementSync>;
  }

  // Called inside the event's own write, so an answer and its record land together.
  record(sessionRef: number, request: StoredRequest, resolution: SessionEvent): void {
    insertAnswered(this.#statements.insert, sessionRef, request, resolution);
  }

  // The newest answer to a request, as a Feed post shows it.
  exchangeOf(sessionId: string, requestId: string): ExchangeLine[] | undefined {
    const row = this.#statements.latestOf.get(sessionId, requestId) as { data: string } | undefined;
    if (row === undefined) return undefined;
    return (JSON.parse(row.data) as Data).lines.slice(0, EXCHANGE_LINES);
  }

  page({ before, type, search }: AnsweredQuery): AnsweredPage {
    const where: string[] = [];
    const values: (string | number)[] = [];
    if (type !== undefined) {
      where.push("a.type = ?");
      values.push(type);
    }
    if (search !== undefined) {
      // Its task and agent by name too, as the list shows them.
      where.push(
        "(instr(a.search, ?) > 0 OR instr(lower(coalesce(t.title, t.prompt)), ?) > 0 OR instr(lower(ag.name), ?) > 0)",
      );
      const lower = search.toLowerCase();
      values.push(lower, lower, lower);
    }
    if (before !== undefined) {
      // An id, so a page never skips or repeats one.
      where.push(
        "(a.answered_at, a.ref) < (SELECT answered_at, ref FROM answered_requests WHERE id = ?)",
      );
      values.push(before);
    }
    const sql = `${PAGE_SELECT}
      ${where.length === 0 ? "" : `WHERE ${where.join(" AND ")}`}
      ORDER BY a.answered_at DESC, a.ref DESC LIMIT ?`;
    const rows = this.#db.prepare(sql).all(...values, ANSWERED_PAGE + 1) as unknown as Row[];
    return {
      items: rows.slice(0, ANSWERED_PAGE).map(toAnswered),
      more: rows.length > ANSWERED_PAGE,
    };
  }
}

export interface StoredRequest {
  event: UserRequestEvent;
  // Milliseconds.
  at: number;
}

export function insertAnswered(
  insert: StatementSync,
  sessionRef: number,
  request: StoredRequest,
  resolution: SessionEvent,
): void {
  const answered = answeredOf(request.event, resolution);
  if (answered === undefined) return;
  const { type, want, lines } = answered;
  const search = [want, ...lines.flatMap(({ asked, answer }) => [asked, answer])]
    .join("\n")
    .toLowerCase();
  insert.run(
    randomUUID(),
    sessionRef,
    request.event.payload.requestId,
    type,
    JSON.stringify({ want, lines }),
    search,
    request.at,
    Date.parse(resolution.timestamp),
  );
}

export const ANSWERED_TABLE = `
  -- Requests the user answered (D-148), with what was asked and answered as plain lines. They go
  -- with their session, so with their task.
  CREATE TABLE IF NOT EXISTS answered_requests (
    ref         INTEGER PRIMARY KEY,
    id          TEXT NOT NULL UNIQUE,
    session_ref INTEGER NOT NULL REFERENCES sessions (ref) ON DELETE CASCADE,
    request_id  TEXT NOT NULL,
    type        TEXT NOT NULL,
    data        TEXT NOT NULL,
    search      TEXT NOT NULL,
    asked_at    INTEGER NOT NULL,
    answered_at INTEGER NOT NULL
  ) STRICT;

  CREATE INDEX IF NOT EXISTS answered_by_time ON answered_requests (answered_at, ref);
  CREATE INDEX IF NOT EXISTS answered_by_session ON answered_requests (session_ref, request_id);
  CREATE INDEX IF NOT EXISTS answered_by_type ON answered_requests (type, answered_at, ref);
  `;
