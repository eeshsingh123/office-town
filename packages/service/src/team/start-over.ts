import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { SessionRecord } from "@office-town/contract";
import { environmentPath } from "@office-town/harness";
import { sessionOptionsFor } from "../agents/options.ts";
import { ConversationLostError, type Message } from "../registry/session-registry.ts";
import { eventsOf } from "../store/session-events.ts";
import {
  briefOf,
  recordsOf,
  sessionsOfAgent,
  transcriptOf,
  withCurrentPiece,
} from "./carry-over.ts";
import { roleOf } from "./handover.ts";
import { handoverFolder } from "./handover-files.ts";
import type { TeamContext } from "./members.ts";

// For a message from the user, who the chat has told what a new conversation may miss.
export async function resumeOrStartOver(
  context: TeamContext,
  session: SessionRecord,
  message: Message,
): Promise<SessionRecord> {
  try {
    return await context.registry.resume(session.id, message);
  } catch (error) {
    if (!(error instanceof ConversationLostError)) throw error;
    return startOver(context, session, message);
  }
}

// The AI app no longer has the conversation, so a new one starts from the task's records. The
// message follows on its own, so the chat shows it as sent.
export async function startOver(
  context: TeamContext,
  old: SessionRecord,
  message: Message,
): Promise<SessionRecord> {
  const { store, registry } = context;
  const agent = store.getAgent(old.agentId);
  const role = roleOf(store, { ...old, sessionId: old.id });
  if (agent === undefined || role === undefined) throw new ConversationLostError();
  const sessions = sessionsOfAgent(store, old.taskId, old.agentId).map((session) =>
    eventsOf(store, session.id),
  );
  const events = sessions.flat();
  const folder = handoverFolder(context.dataFolder, old.taskId);
  const file = join(folder, `${old.id}.md`);
  await mkdir(folder, { recursive: true });
  await writeFile(
    file,
    `# ${agent.name}'s earlier chat\n\n${transcriptOf(sessions, agent.name)}\n`,
  );
  const { environment, workspacePath, additionalPaths = [], readOnlyPaths = [] } = old.options;
  const brief = briefOf(role, events) ?? "";
  const text = `${role === "worker" ? withCurrentPiece(store, old, brief) : brief}

You worked on this before, but your AI app no longer has that conversation, so this is a new one. Your folders and files are as you left them: check what is already done before you carry on.

What the records say:${recordsOf(store, role, old, events)}

The earlier conversation is in ${environmentPath(environment, file)}. Read its end to see where you were; search it for a detail you need, and do not read it whole.

The next message says what to do now.`;
  const next = await registry.start({
    taskId: old.taskId,
    agentId: old.agentId,
    options: sessionOptionsFor(store, agent, {
      workspacePath,
      additionalPaths,
      readOnlyPaths: [...new Set([...readOnlyPaths, folder])],
    }),
    message: { text, origin: { kind: "handover", fromSessionId: old.id } },
  });
  await registry.tell(next.id, message);
  return next;
}
