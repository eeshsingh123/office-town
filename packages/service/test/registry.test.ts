import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionEventBody, SessionOptions } from "@office-town/contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConversationLostError,
  type PublishedEvent,
  SessionNotResumableError,
  SessionNotRunningError,
  SessionRegistry,
} from "../src/registry/session-registry.ts";
import { openStore } from "../src/store/sqlite-store.ts";
import type { Store } from "../src/store/store.ts";
import { addAgent } from "./support/agents.ts";
import { FakeSession } from "./support/fake-session.ts";

const options: SessionOptions = {
  harness: "claude",
  environment: { kind: "native" },
  permissionMode: "ask",
};

let directory: string;
let store: Store;
let sessions: FakeSession[];
let published: PublishedEvent[];
// What the next AI app reports instead of starting.
let silent: SessionEventBody[] | undefined;

function openRegistry(): SessionRegistry {
  const registry = new SessionRegistry(store, {
    createSession: () => {
      const session = new FakeSession({}, silent);
      sessions.push(session);
      return session;
    },
  });
  registry.subscribe((event) => published.push(event));
  return registry;
}

function start(registry: SessionRegistry, prompt: string) {
  const task = store.createTask(prompt);
  const agent = addAgent(store);
  return registry.start({ taskId: task.id, agentId: agent.id, options, message: { text: prompt } });
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "office-town-registry-"));
  store = openStore(directory);
  sessions = [];
  published = [];
});

afterEach(() => {
  store.close();
  rmSync(directory, { recursive: true, force: true });
});

describe("session registry", () => {
  it("stores every event before publishing it, and stores no text fragment", async () => {
    const registry = openRegistry();
    const storedWhenPublished: boolean[] = [];
    // One listener's failure hides nothing from the next.
    registry.subscribe(() => {
      throw new Error("A listener failed.");
    });
    registry.subscribe(({ position, event }) => {
      if (position === undefined) return;
      const [stored] = store.readEvents({ after: position - 1, limit: 1 });
      storedWhenPublished.push(stored?.event.id === event.id);
    });

    const record = await start(registry, "Write a report");
    const [session] = sessions;
    session?.emit({ type: "message.delta", payload: { text: "Done" } });
    session?.emit({ type: "message", payload: { role: "assistant", text: "Done" } });

    expect(session?.sent).toEqual([{ type: "start" }, { type: "prompt", text: "Write a report" }]);
    expect(record).toMatchObject({ status: "running", harnessSessionId: `harness-${record.id}` });
    expect(published.map(({ position, event }) => [event.type, position !== undefined])).toEqual([
      ["session.started", true],
      ["message", true],
      ["message.delta", false],
      ["message", true],
    ]);
    expect(storedWhenPublished).toEqual([true, true, true]);
  });

  it("carries on in a new conversation on another account once the first is used up", async () => {
    const work = store.createAccount({
      id: "work",
      harness: "claude",
      environment: { kind: "native" },
      name: "Work",
      folder: join(directory, "work"),
      createdAt: new Date().toISOString(),
    });
    mkdirSync(join(directory, "work"));
    writeFileSync(join(directory, "work", ".credentials.json"), "{}");
    const registry = openRegistry();
    const first = await start(registry, "Write a report");
    const resetsAt = new Date(Date.now() + 3600_000).toISOString();
    sessions[0]?.emit({
      type: "limits.updated",
      payload: { limits: [{ id: "five_hour", label: "five hour", usedFraction: 1, resetsAt }] },
    });
    sessions[0]?.emit({ type: "message", payload: { role: "assistant", text: "Half done." } });
    sessions[0]?.emit({ type: "session.ended", payload: { reason: "exited", exitCode: 0 } });

    const next = await registry.resume(first.id, { text: "Carry on" });
    expect(next.options).toMatchObject({ accountId: work.id, accountFolder: work.folder });
    expect(next.options.resumeSessionId).toBeUndefined();
    const prompt = sessions[1]?.sent.at(-1);
    expect(prompt).toMatchObject({ type: "prompt" });
    const text = prompt?.type === "prompt" ? prompt.text : "";
    expect(text).toContain("ran out of plan usage");
    expect(text).toContain("Half done.");
    expect(text.endsWith("Carry on")).toBe(true);
    await registry.close();
  });

  it("leaves an unfinished session interrupted after a crash or a shutdown, and resumes it in its task; one whose work was done ends as finished, at a restart or when its process dies", async () => {
    const before = openRegistry();
    const first = await start(before, "Write a report");
    const finished = await start(before, "Say hello");
    sessions[1]?.emit({ type: "turn.started", payload: { turnId: "turn" } });
    sessions[1]?.emit({ type: "turn.ended", payload: { turnId: "turn", outcome: "completed" } });

    // A new registry over the same store is what a core restarted after a crash sees.
    const registry = openRegistry();
    expect(store.getSession(first.id)?.status).toBe("interrupted");
    expect(store.getSession(finished.id)?.status).toBe("exited");
    const ended = store
      .readEvents({ after: 0, limit: 100, sessionId: finished.id })
      .find(({ event }) => event.type === "session.ended");
    expect(ended?.event.payload).toMatchObject({ reason: "exited", idle: true });
    await expect(registry.send(first.id, { type: "prompt", text: "Hello?" })).rejects.toThrow(
      SessionNotRunningError,
    );

    const resumed = await registry.resume(first.id, { text: "Continue where you left off" });
    expect(resumed).toMatchObject({
      taskId: first.taskId,
      resumedFrom: first.id,
      status: "running",
      options: { ...options, resumeSessionId: first.harnessSessionId },
    });
    expect(sessions[2]?.sent.at(-1)).toEqual({
      type: "prompt",
      text: "Continue where you left off",
    });
    await expect(registry.resume(first.id, { text: "Continue" })).rejects.toThrow(
      SessionNotResumableError,
    );

    // Between turns with nothing owed, a dying process lost nothing; mid-turn, it failed.
    const done = await start(registry, "Tidy up");
    const midTurn = await start(registry, "Tidy more");
    for (const session of [sessions[3], sessions[4]]) {
      session?.emit({ type: "turn.started", payload: { turnId: "turn" } });
    }
    sessions[3]?.emit({ type: "turn.ended", payload: { turnId: "turn", outcome: "completed" } });
    for (const session of [sessions[3], sessions[4]]) {
      session?.emit({ type: "session.ended", payload: { reason: "failed", exitCode: 1 } });
    }
    expect(store.getSession(done.id)?.status).toBe("exited");
    expect(store.getSession(midTurn.id)?.status).toBe("failed");

    // One that never answered failed, and its next start gets what it was sent and what came after.
    const mute = await start(registry, "Check the links");
    await registry.stopUnanswered(mute.id);
    expect(store.getSession(mute.id)?.status).toBe("failed");
    registry.keepUnsent(mute.id, { text: "You approved: Send" });
    await registry.resume(mute.id, { text: "Go on" });
    expect(sessions.at(-1)?.sent.at(-1)).toMatchObject({
      text: expect.stringMatching(/Check the links[^]*You approved: Send[^]*Go on/),
    });

    await registry.close();
    expect(sessions[2]?.sent.at(-1)).toEqual({ type: "stop" });
    expect(store.getSession(resumed.id)?.status).toBe("interrupted");

    // A resume that dies before its AI app answers keeps the conversation and what was sent.
    const reopened = openRegistry();
    const again = async (from: string, text: string, ...events: SessionEventBody[]) => {
      silent = events;
      const session = await reopened.resume(from, { text });
      silent = undefined;
      return session.id;
    };
    const died: SessionEventBody = {
      type: "session.ended",
      payload: { reason: "failed", exitCode: 1 },
    };
    const failedOnce = await again(resumed.id, "Add a chart", died);
    expect(store.getSession(failedOnce)?.harnessSessionId).toBeUndefined();
    const third = await reopened.resume(failedOnce, { text: "And a table" });
    expect(third.options.resumeSessionId).toBe(resumed.harnessSessionId);
    expect(sessions.at(-1)?.sent.at(-1)).toMatchObject({
      text: expect.stringMatching(/Add a chart.*And a table/s),
    });

    // One whose conversation is gone is never continued as if nothing happened.
    const error: SessionEventBody = {
      type: "error",
      payload: { message: "Gone", fatal: true, conversationLost: true },
    };
    sessions.at(-1)?.emit({ type: "session.ended", payload: { reason: "stopped", exitCode: 0 } });
    const lost = await again(third.id, "Go on", error, died);
    await expect(reopened.resume(lost, { text: "Go on" })).rejects.toThrow(ConversationLostError);

    // With no conversation at all, the task itself is sent again.
    silent = [died];
    const never = await start(reopened, "Draw a map");
    silent = undefined;
    const drawn = await reopened.resume(never.id, { text: "In colour" });
    expect(drawn.options.resumeSessionId).toBeUndefined();
    expect(sessions.at(-1)?.sent.at(-1)).toMatchObject({ text: "Draw a map\n\nIn colour" });
  });

  it("stops an agent whose work can no longer be saved, says why, and saves its end once it can", async () => {
    const registry = openRegistry();
    const record = await start(registry, "Write a report");
    vi.spyOn(store, "append").mockImplementationOnce(() => {
      throw new Error("database or disk is full");
    });

    sessions[0]?.emit({ type: "message", payload: { role: "assistant", text: "Done" } });

    expect(published.slice(2).map(({ event }) => event.type)).toEqual([
      "message",
      "error",
      "session.ended",
    ]);
    expect(published[3]?.event.payload).toEqual({
      message:
        "This agent's work could not be saved, so the agent was stopped. " +
        "Nothing it does from here on is in its history.",
      detail: "database or disk is full",
      fatal: true,
    });
    expect(sessions[0]?.sent.at(-1)).toEqual({ type: "stop" });
    await expect(registry.send(record.id, { type: "prompt", text: "Hello?" })).rejects.toThrow(
      SessionNotRunningError,
    );
    expect(published[4]?.position).toBeDefined();
    expect(store.getSession(record.id)?.status).toBe("failed");
    await store.deleteTask(record.taskId);
  });
});
