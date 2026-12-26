import { randomUUID } from "node:crypto";
import type { AgentRecord, SessionRecord } from "@office-town/contract";
import { findNamed } from "@office-town/contract";
import { z } from "zod";
import { levelOf } from "../autonomy/policy.ts";
import type { SessionActivity } from "../registry/activity.ts";
import { SessionNotRunningError } from "../registry/session-registry.ts";
import type { Store } from "../store/store.ts";
import { type Caller, defineTool, ToolError } from "../tools/tools.ts";
import { isLead, NOT_YET, teamOf } from "./delegate.ts";
import { noteLead } from "./direct-message.ts";
import { isOpen } from "./lead.ts";
import { CORE_ASKS, type TeamContext } from "./members.ts";
import { checkedSettings } from "./propose-team.ts";
import { finishedWork } from "./team-tasks.ts";

const betweenTurns = (store: Store, session: SessionRecord) =>
  finishedWork(
    store,
    session,
    new Set(store.listPendingRequests().requests.map(({ event }) => event.sessionId)),
  );

// An agent between turns closes, so its next message resumes it on the new model. One at work is
// never cut off: it closes once its turn ends (`applyModelsAfterTurns`).
async function applyModelChange({ store, registry }: TeamContext, agentId: string) {
  const [latest] = store.listAgentSessions(agentId, { limit: 1 }).sessions;
  if (latest === undefined || !isOpen(latest)) return;
  if (!betweenTurns(store, latest)) return;
  await registry.stop(latest.id, true);
}

// A model picked while its agent worked applies as soon as that work is finished. Left open, the
// session would take messages on the old one until it is stopped for being idle.
export function applyModelsAfterTurns(
  { store, registry }: TeamContext,
  activity: SessionActivity,
  handingOver: (sessionId: string) => boolean,
): void {
  const apply = async (sessionId: string, failed: boolean) => {
    const session = store.getSession(sessionId);
    if (session === undefined || !registry.isRunning(sessionId) || handingOver(sessionId)) return;
    const picked = store.getAgent(session.agentId)?.settings;
    const { harness, model, effort } = session.options;
    const same =
      picked === undefined ||
      (picked.harness === harness && picked.model === model && picked.effort === effort);
    // Stopping the process would end its sub-agents (D-71).
    if (same || (activity.of(sessionId)?.subAgents.size ?? 0) > 0) return;
    // A lead's failed turn is tried again in this session (D-120).
    if (failed && store.getTask(session.taskId)?.leadAgentId === session.agentId) return;
    if (betweenTurns(store, session)) await registry.stop(sessionId, true);
  };
  registry.subscribe(({ event }) => {
    if (event.type !== "turn.ended") return;
    const { sessionId, payload } = event;
    // After every listener has taken in the turn's end, such as a worker's result.
    queueMicrotask(() => {
      apply(sessionId, payload.outcome === "failed").catch((error: unknown) => {
        if (error instanceof SessionNotRunningError) return;
        console.error("Could not move an agent to its new model.", error);
      });
    });
  });
}

function changed(worker: AgentRecord, model: string | undefined, effort: string | undefined) {
  const { model: _, effort: __, ...settings } = worker.settings;
  return {
    ...settings,
    ...(model === undefined ? {} : { model }),
    ...(effort === undefined ? {} : { effort }),
  };
}

// The user changed it, on the run card or in the agent's profile. The lead hears, as the worker is
// its to hand work to.
export async function modelChangedByUser(context: TeamContext, agent: AgentRecord) {
  await applyModelChange(context, agent.id);
  const [latest] = context.store.listAgentSessions(agent.id, { limit: 1 }).sessions;
  if (latest === undefined) return;
  const { harness, model = "the default model" } = agent.settings;
  await noteLead(
    context,
    agent,
    latest.taskId,
    `The user moved ${agent.name} to ${model} on ${harness}. If its last piece failed, call resume_work to have it carry on.`,
    `The user changed the model of ${agent.name}`,
  );
}

// It follows the department's level (D-77): a failed worker has no work to cut off, and Don't ask
// means the team fixes itself. The user can change it back on the run card.
export function changeWorker(context: TeamContext) {
  const { store, registry } = context;
  return defineTool({
    name: "change_worker",
    description:
      "Move a worker to another model or effort of the AI app it runs on, such as when its " +
      "model keeps refusing the work. Then have it carry on with resume_work. If the user must " +
      "approve it, it returns at once and their answer reaches you later as a message.",
    input: z.object({
      agent: z.string().min(1).describe("The worker's handle, such as @maya-patel."),
      model: z.string().min(1).describe("A model of that worker's AI app."),
      effort: z.string().min(1).optional().describe("An effort value of that model."),
      reason: z.string().trim().min(1).describe("Why, in a sentence, for the user."),
    }),
    offeredTo: isLead(context),
    async call({ agent, model, effort, reason }, caller: Caller) {
      const team = teamOf(context, caller);
      if (team === undefined) throw new ToolError(NOT_YET);
      const worker = findNamed(team.workers, agent);
      if (worker === undefined) throw new ToolError(`${agent} is not on your team.`);
      const { harness, environment } = worker.settings;
      await checkedSettings(context, { harness, model, effort }, environment);
      // Read again when it applies: the user may have edited the worker while the ask waited.
      const apply = async () => {
        const current = store.getAgent(worker.id);
        const same =
          current !== undefined &&
          current.settings.harness === harness &&
          JSON.stringify(current.settings.environment) === JSON.stringify(environment);
        if (!same) return false;
        store.updateAgent(current.id, { ...current, settings: changed(current, model, effort) });
        await applyModelChange(context, current.id);
        return true;
      };
      if (levelOf(store, caller.agentId) !== "supervised") {
        if (!(await apply()))
          throw new ToolError(`${worker.name} was changed meanwhile; try again.`);
        return `${worker.name} now runs on ${model}. Call resume_work to have it carry on.`;
      }
      const requestId = `${CORE_ASKS.change}${randomUUID()}`;
      registry.askApproval(
        caller.sessionId,
        {
          requestId,
          title: `Move ${worker.name} to ${model}, asked by ${team.lead.name}. ${reason}`,
          input: { agent, model, effort, reason },
          approve: "Change it",
          decline: "Keep it",
        },
        async (approved) => {
          const moved = approved && (await apply());
          const text = moved
            ? `The user approved: ${worker.name} now runs on ${model}. Call resume_work to have it carry on.`
            : approved
              ? `The user approved, but ${worker.name} was changed meanwhile, so it keeps its model.`
              : `The user kept ${worker.name} on its model.`;
          await registry.tell(caller.sessionId, {
            text,
            origin: {
              kind: "notice",
              summary: moved ? "You changed the model" : "You kept the model",
            },
          });
        },
      );
      return "Your request is with the user. Their answer will reach you as a message.";
    },
  });
}
