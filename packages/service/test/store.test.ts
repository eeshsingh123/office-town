import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Change, SessionEvent, SessionEventBody, SessionOptions } from "@office-town/contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recoverStore } from "../src/store/backups.ts";
import { DailyBackups } from "../src/store/daily-backups.ts";
import { openDatabase } from "../src/store/database.ts";
import { openStore } from "../src/store/sqlite-store.ts";
import {
  RecordNotFoundError,
  type Store,
  StoreDamagedError,
  StoreFileError,
  TaskActiveError,
} from "../src/store/store.ts";
import { addAgent } from "./support/agents.ts";

const options: SessionOptions = {
  harness: "claude",
  environment: { kind: "native" },
  permissionMode: "ask",
};

let directory: string;
let store: Store;

function startSession(
  taskId: string,
  { harness = "claude", agentId = addAgent(store).id } = {},
): { id: string; emit: (body: SessionEventBody) => void } {
  const id = randomUUID();
  store.createSession({ id, taskId, agentId, options: { ...options, harness } });
  let sequence = 0;
  const emit = (body: SessionEventBody) => {
    sequence += 1;
    const timestamp = new Date().toISOString();
    store.append({ id: randomUUID(), sessionId: id, sequence, timestamp, ...body } as SessionEvent);
  };
  return { id, emit };
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "office-town-store-"));
  store = openStore(directory);
});

afterEach(() => {
  store.close();
  rmSync(directory, { recursive: true, force: true });
});

describe("store", () => {
  // Rewinding the version reruns every later migration, so each one must be rerunnable.
  it("keeps its data across a reopen, reruns its migrations (Trusted becomes Full, Scratch leaves a folder's side), refuses a file it cannot read or another core holds, and goes back to a daily copy, also once damaged", async () => {
    const agent = addAgent(store);
    const task = store.createTask("Edit the report");
    const session = startSession(task.id, { agentId: agent.id });
    session.emit({
      type: "permission.resolved",
      payload: { requestId: "r", outcome: "allowed", answeredBy: { autonomy: "full" } },
    });
    const scratch = store.listWorkspaces().find((workspace) => workspace.kind === "scratch");
    if (scratch === undefined) throw new Error("Scratch always exists.");
    const folder = store.createWorkspace({
      name: "Site",
      kind: "folders",
      folders: [{ path: directory, access: "edit" }],
    });
    const departmentIn = (name: string, workspaceIds: string[]) =>
      store.createDepartment({
        name,
        workspaceIds,
        autonomy: "full",
        leadAgentId: addAgent(store).id,
        branchPerWorker: false,
        codeFlow: false,
      });
    const mixed = departmentIn("Mixed", [scratch.id, folder.id]);
    const empty = departmentIn("Empty", [scratch.id]);
    store.close();
    const old = new DatabaseSync(join(directory, "store.db"));
    old.exec(`
      UPDATE agents SET autonomy = 'trusted',
        settings = json_set(settings, '$.autonomy', 'trusted');
      UPDATE events SET payload = replace(payload, '"full"', '"trusted"');
      PRAGMA user_version = 11;
    `);
    old.close();

    store = openStore(directory);
    expect(store.getAgent(agent.id)).toMatchObject({
      autonomy: "full",
      settings: { autonomy: "full" },
    });
    const [resolved] = store.readEvents({ sessionId: session.id, after: 0, limit: 10 });
    expect(resolved?.event.payload).toMatchObject({ answeredBy: { autonomy: "full" } });
    expect(store.getDepartment(mixed.id)?.workspaceIds).toEqual([folder.id]);
    expect(store.getDepartment(empty.id)?.workspaceIds).toEqual([scratch.id]);
    expect(store.getTask(task.id)?.prompt).toBe("Edit the report");

    expect(() => openStore(directory)).toThrow(StoreFileError);
    store.close();
    const raw = new DatabaseSync(join(directory, "store.db"));
    raw.exec("PRAGMA user_version = 99");
    raw.close();
    expect(() => openStore(directory)).toThrow(StoreFileError);
    const unrelated = join(directory, "unrelated.db");
    const other = new DatabaseSync(unrelated);
    other.exec("CREATE TABLE notes (text TEXT)");
    other.close();
    expect(() => openDatabase(unrelated)).toThrow(StoreFileError);
    // The cleanup after each test closes whichever store is open.
    store = openStore(join(directory, "fresh"));

    // Copies: made while in use, the newest three kept, each one to go back to, and undo.
    const home = join(directory, "fresh");
    const copied = store.createTask("Before the copy");
    let restarts = 0;
    const backups = () => new DailyBackups(store, home, () => (restarts += 1));
    const reopen = () => {
      store.close();
      store = openStore(home);
    };
    // Older ones, whose names say when.
    await backups().now();
    const [first] = backups().list().backups;
    if (first === undefined) throw new Error("A copy was made.");
    const copies = join(home, "backups");
    for (const day of ["01", "02", "03"]) {
      copyFileSync(join(copies, first.name), join(copies, `store-2026-12-${day}T09-00-00Z.db`));
    }
    writeFileSync(join(copies, "store.part"), "cut off half-way");
    const working = store.createTask("After the copy");
    const busy = startSession(working.id);
    await expect(backups().restore(first.name)).rejects.toThrow("still working");
    busy.emit({ type: "session.ended", payload: { reason: "exited", exitCode: 0 } });

    vi.setSystemTime(Date.now() + 1000);
    await backups().restore(first.name);
    vi.useRealTimers();
    expect(restarts).toBe(1);
    expect(readdirSync(copies)).toHaveLength(3);
    const undo = backups().list().backups[0];
    reopen();
    expect(store.getTask(copied.id)?.prompt).toBe("Before the copy");
    expect(store.getTask(working.id)).toBeUndefined();
    await backups().restore(undo?.name ?? "");
    reopen();
    expect(store.getTask(working.id)?.prompt).toBe("After the copy");

    // Damaged: refused with its own error, then the newest copy that opens is used.
    store.close();
    writeFileSync(join(home, "store.db"), Buffer.alloc(8192, "damaged"));
    writeFileSync(join(copies, "store-2099-01-01T09-00-00Z.db"), "damaged too");
    expect(() => openStore(home)).toThrow(StoreDamagedError);
    await recoverStore(home, "newest");
    store = openStore(home);
    expect(store.getTask(copied.id)?.prompt).toBe("Before the copy");
    expect(readdirSync(home).some((name) => name.startsWith("store-damaged-"))).toBe(true);
  });

  // The search counts what the app does not follow live, with the Tasks page's status rule.
  it("searches every task, then deletes a finished one with its sessions, events and files", async () => {
    const finished = store.createTask("Draft the launch post");
    startSession(finished.id).emit({
      type: "session.ended",
      payload: { reason: "exited", exitCode: 0 },
    });
    store.setTaskState(finished.id, "ended");
    const agent = addAgent(store);
    const task = store.createTask("Delete me");
    const session = startSession(task.id, { agentId: agent.id });
    session.emit({ type: "session.started", payload: { harnessSessionId: "native-1" } });
    session.emit({
      type: "action.ended",
      payload: { actionId: "read-1", outcome: "completed", result: "x".repeat(20_000) },
    });
    // More than one delete chunk, so the delete lets live updates through between them.
    for (let reply = 0; reply < 2500; reply += 1) {
      session.emit({ type: "message", payload: { role: "assistant", text: "x".repeat(100) } });
    }
    await expect(store.deleteTask(task.id)).rejects.toThrow(TaskActiveError);
    const search = (text: string, tab: "all" | "review" | "ended" = "all") =>
      store.searchTasks({ text, textTeams: [], tab, teams: [], limit: 1 });
    const all = search("");
    expect(all.tasks.map(({ id }) => id)).toEqual([task.id]);
    expect(all.next).toBeDefined();
    expect(all.counts).toMatchObject({ all: 1, review: 1, ended: 0 });
    expect(search("", "review").tasks.map(({ id }) => id)).toEqual([finished.id]);

    session.emit({ type: "session.ended", payload: { reason: "stopped", exitCode: 0 } });
    store.setTaskState(task.id, "ended");
    expect(search(agent.name, "ended").tasks.map(({ id }) => id)).toEqual([task.id]);
    expect(search("").counts).toMatchObject({ all: 2, review: 1, ended: 1 });
    const before = await store.size();
    expect(before.resultBytes).toBe(20_000);
    const deleting = store.deleteTask(task.id);
    expect(() => startSession(task.id)).toThrow(RecordNotFoundError);
    await deleting;

    expect(store.getTask(task.id)).toBeUndefined();
    expect(store.getSession(session.id)).toBeUndefined();
    const events = store.readEvents({ after: 0, limit: 5000 });
    expect(events.filter(({ event }) => event.sessionId === session.id)).toEqual([]);
    expect(existsSync(join(directory, "results", session.id))).toBe(false);
    const after = await store.size();
    expect(after.resultBytes).toBe(0);
    expect(after.databaseBytes).toBeLessThan(before.databaseBytes);
  });

  it("sums each task's tokens by harness and keeps each harness's latest limits, telling listeners", () => {
    const changes: Change[] = [];
    store.subscribe((change) => changes.push(change));
    const task = store.createTask("Write a report");
    const claude = startSession(task.id);
    const opencode = startSession(task.id, { harness: "opencode" });
    const turnEnded = (inputTokens: number, cachedInputTokens?: number): SessionEventBody => ({
      type: "turn.ended",
      payload: {
        turnId: "turn",
        outcome: "completed",
        usage: {
          inputTokens,
          outputTokens: 1,
          ...(cachedInputTokens ? { cachedInputTokens } : {}),
        },
      },
    });
    const limits = (usedFraction: number): SessionEventBody => ({
      type: "limits.updated",
      payload: { limits: [{ id: "five_hour", label: "5 hours", usedFraction }] },
    });
    claude.emit(turnEnded(100, 40));
    claude.emit(limits(0.2));
    opencode.emit(turnEnded(7));
    claude.emit(turnEnded(50));
    claude.emit(limits(0.3));

    const usage = [
      { harness: "claude", inputTokens: 150, outputTokens: 2, cachedInputTokens: 40 },
      { harness: "opencode", inputTokens: 7, outputTokens: 1, cachedInputTokens: 0 },
    ];
    expect(store.getTask(task.id)?.usage).toEqual(usage);
    expect(store.listLimits()).toEqual([
      {
        accountId: "claude",
        harness: "claude",
        limits: [{ id: "five_hour", label: "5 hours", usedFraction: 0.3 }],
        reportedAt: expect.any(String),
      },
    ]);
    expect(changes.at(-2)).toEqual({ type: "task", task: store.getTask(task.id) });
    expect(changes.at(-1)).toEqual({ type: "limits", limits: store.listLimits()[0] });
  });
});
