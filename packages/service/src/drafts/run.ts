import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type {
  ActionKind,
  EnvironmentSpec,
  HarnessModel,
  RoleSettings,
  SessionEvent,
} from "@office-town/contract";
import type { Session } from "@office-town/harness";
import { type ZodType, z } from "zod";
import { chooseAccount } from "../accounts/accounts.ts";
import type { PromptAttachment } from "../attachments/attachments.ts";
import type { TeamContext } from "../team/members.ts";
import { holdDraft, progressPublisher, type StepNames, withoutSteps } from "./progress.ts";

const TIMEOUT_MS = 4 * 60 * 1000;

export const NATIVE: EnvironmentSpec = { kind: "native" };

// A small job on a cheap model, at low thinking where it has that.
export function draftSettings(harness: string, model: HarnessModel): RoleSettings {
  return {
    harness,
    environment: NATIVE,
    model: model.resolvedId ?? model.id,
    ...(model.efforts.includes("low") ? { effort: "low" } : {}),
  };
}

export class DraftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DraftError";
  }
}

// The object may come inside a code fence or after a sentence.
function readJson<T>(reply: string, schema: ZodType<T>): { value: T } | { problem: string } {
  const text = withoutSteps(reply);
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end < start) return { problem: "there was no JSON object" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch (error) {
    return { problem: error instanceof Error ? error.message : String(error) };
  }
  const result = schema.safeParse(parsed);
  return result.success ? { value: result.data } : { problem: z.prettifyError(result.error) };
}

// A draft needs no tools beyond those allowed, so anything else the model tries is refused.
function refuse(session: Session, event: SessionEvent, allowed: readonly ActionKind[]): void {
  if (event.type !== "permission.requested") return;
  const { kind } = event.payload;
  const allow = kind !== undefined && allowed.includes(kind);
  const option = event.payload.options.find((each) =>
    allow ? each.kind === "allow_once" : each.kind.startsWith("reject"),
  );
  if (option === undefined) return;
  const { requestId } = event.payload;
  void session.send({ type: "answerPermission", requestId, optionId: option.optionId });
}

// One short run outside any task: only its tokens are stored, and the session ends with the reply.
export function askForJson<T>(
  { store, dataFolder, createSession }: Pick<TeamContext, "store" | "dataFolder" | "createSession">,
  drafter: RoleSettings,
  prompt: string,
  schema: ZodType<T>,
  // Such as web search and fetch, for a draft that looks things up (D-67).
  allowed: readonly ActionKind[] = [],
  // Given to the model with the prompt, such as an image to describe.
  attachments: PromptAttachment[] = [],
  // Set when the user follows the draft as it is written and may stop it (D-156).
  follow?: { draftId: string; steps: readonly StepNames[] },
): Promise<T> {
  const folder = join(dataFolder, "drafts");
  mkdirSync(folder, { recursive: true });
  const account = chooseAccount(store, drafter);
  const session = createSession(
    {
      ...drafter,
      ...account,
      permissionMode: "ask",
      isolated: true,
      workspacePath: folder,
    },
    {},
  );
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  let reply = "";
  let retried = false;
  let settled = false;
  const progress =
    follow === undefined ? undefined : progressPublisher(follow.draftId, follow.steps);
  const finish = (settle: () => void) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    unsubscribe();
    release();
    progress?.end();
    settle();
    void session.send({ type: "stop" }).catch(() => undefined);
  };
  const fail = (message: string) => finish(() => reject(new DraftError(message)));
  const timer = setTimeout(
    () => fail("The draft took too long. Try again, or pick a faster model."),
    TIMEOUT_MS,
  );
  const release =
    follow === undefined
      ? () => undefined
      : holdDraft(follow.draftId, () => fail("Stopped. The last finished version is kept."));
  const unsubscribe = session.subscribe((event) => {
    refuse(session, event, allowed);
    if (event.type === "message.delta") progress?.text(event.payload.text);
    if (event.type === "reasoning.delta") progress?.thinking(event.payload.text);
    if (event.type === "message" && event.payload.role === "assistant") reply = event.payload.text;
    if (event.type === "session.ended") fail("The provider stopped before the draft was ready.");
    if (event.type !== "turn.ended") return;
    const { usage } = event.payload;
    if (usage !== undefined) {
      store.keepDraftUsage({ accountId: account.accountId, model: drafter.model, usage });
    }
    if (event.payload.outcome !== "completed") return fail("The draft could not be written.");
    const read = readJson(reply, schema);
    if ("value" in read) return finish(() => resolve(read.value));
    if (retried) return fail("The model did not reply with a usable draft. Try again.");
    retried = true;
    const text = `That reply was not the JSON object asked for (${read.problem}). Reply with the JSON object only.`;
    void session.send({ type: "prompt", text }).catch((error: unknown) => fail(String(error)));
  });
  session
    .send({ type: "start" })
    .then(() =>
      settled
        ? undefined
        : session.send({
            type: "prompt",
            text: prompt,
            ...(attachments.length === 0 ? {} : { attachments }),
          }),
    )
    .catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
  return promise;
}
