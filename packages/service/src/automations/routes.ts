import {
  type AutomationList,
  type AutomationSuggestionList,
  automationDraftRequestSchema,
  automationModelRequestSchema,
  automationPreviewRequestSchema,
  automationRequestSchema,
  checkTrialRequestSchema,
  enabledRequestSchema,
  foundPageQuerySchema,
  newAutomationRequestSchema,
  notesRequestSchema,
  runFoundRequestSchema,
  runPageQuerySchema,
  type Trigger,
} from "@office-town/contract";
import { RequestError } from "../api/errors.ts";
import type { Route } from "../api/routes.ts";
import type { Unattended } from "../api/unattended-routes.ts";
import { draftAutomation } from "../drafts/automations.ts";
import { RecordNotFoundError } from "../store/store.ts";
import type { TeamContext } from "../team/members.ts";
import { keepFiles, preview, problemWith } from "./checks.ts";
import { moveOffGoneModel } from "./run-task.ts";
import { SUGGESTION_ANSWERS } from "./suggestions.ts";

export function automationRoutes(
  context: TeamContext,
  { runner, checks, suggestions }: Pick<Unattended, "runner" | "checks" | "suggestions">,
): Route[] {
  const { store } = context;
  const { automations } = store;
  const found = (id: string) => {
    const automation = automations.get(id);
    if (automation === undefined) throw new RecordNotFoundError("automation");
    return automation;
  };
  const refuse = (problem: string | undefined) => {
    if (problem !== undefined) throw new RequestError(400, "invalid_request", problem);
  };
  const checked = (
    fields: { trigger: Trigger; task: Parameters<typeof problemWith>[3] },
    id?: string,
  ) => refuse(problemWith(store, id, fields.trigger, fields.task));
  const started = (run: ReturnType<typeof runner.runFound>) => {
    if (typeof run === "string") throw new RequestError(409, "conflict", run);
    return run;
  };
  return [
    {
      method: "GET",
      path: "/automations",
      reply: () => {
        const list: AutomationList = { automations: automations.list() };
        return { status: 200, json: list };
      },
    },
    {
      method: "POST",
      path: "/automations",
      // What Check now found is kept as seen, or run at once; a suggestion it came from is answered.
      reply: async ({ body }) => {
        const { seen, runSeen, suggestionId, ...fields } = newAutomationRequestSchema.parse(
          await body(),
        );
        checked(fields);
        // A suggestion whose question went with its agent still saves; there is no one to tell.
        const answering =
          suggestionId !== undefined && suggestions.has(suggestionId) ? suggestionId : undefined;
        const created = automations.create(fields, keepFiles(store, fields));
        if (seen !== undefined) runner.takeSeen(created.id, seen, runSeen === true);
        runner.refreshNext(created.id);
        if (answering !== undefined) {
          await suggestions.answer(answering, SUGGESTION_ANSWERS.setUp);
        }
        return { status: 201, json: automations.get(created.id) };
      },
    },
    {
      method: "POST",
      path: "/automations/login-offered",
      // Open at login is offered once, when the first automation is saved.
      reply: () => {
        store.saveSettings({ loginOffered: true });
        return { status: 204 };
      },
    },
    {
      method: "POST",
      path: "/automations/preview",
      reply: async ({ body }) => ({
        status: 200,
        json: preview(store, automationPreviewRequestSchema.parse(await body())),
      }),
    },
    {
      method: "POST",
      path: "/automations/check-now",
      // One real look before saving, by whoever would do it; it starts no run (D-144).
      reply: async ({ body }) => {
        const { name, task, source } = checkTrialRequestSchema.parse(await body());
        if (source.kind !== "check") {
          throw new RequestError(400, "invalid_request", "Only an app watch can be checked now.");
        }
        refuse(problemWith(store, undefined, { kind: "event", source }, task));
        try {
          return { status: 200, json: await checks.trial(name || "New automation", task, source) };
        } catch (error) {
          throw new RequestError(
            409,
            "conflict",
            error instanceof Error ? error.message : String(error),
          );
        }
      },
    },
    {
      method: "GET",
      path: "/automation-suggestions",
      reply: () => {
        const list: AutomationSuggestionList = { suggestions: suggestions.list() };
        return { status: 200, json: list };
      },
    },
    {
      method: "POST",
      path: "/automation-suggestions/:id/dismiss",
      // The same as Don't create it in Needs you; its agent hears it (D-146).
      reply: async ({ param }) => {
        await suggestions.answer(param("id"), SUGGESTION_ANSWERS.decline);
        return { status: 204 };
      },
    },
    {
      method: "POST",
      path: "/drafts/automations",
      reply: async ({ body }) => ({
        status: 200,
        json: await draftAutomation(context, automationDraftRequestSchema.parse(await body())),
      }),
    },
    {
      method: "GET",
      path: "/automations/:id",
      reply: ({ param }) => ({ status: 200, json: found(param("id")) }),
    },
    {
      method: "PUT",
      path: "/automations/:id",
      // Edits apply from the next run; a run at work finishes as it began.
      reply: async ({ param, body }) => {
        const id = found(param("id")).id;
        const fields = automationRequestSchema.parse(await body());
        checked(fields, id);
        automations.update(id, fields, keepFiles(store, fields));
        automations.setPaused(id, undefined);
        automations.setFailures(id, 0);
        if (!fields.enabled) runner.cancelWaiting(id, "It was turned off.");
        runner.refreshNext(id);
        return { status: 200, json: automations.get(id) };
      },
    },
    {
      method: "POST",
      path: "/automations/:id/enabled",
      // Turning it on again clears a pause; its next run is from now.
      reply: async ({ param, body }) => {
        const { enabled } = enabledRequestSchema.parse(await body());
        const id = found(param("id")).id;
        automations.setEnabled(id, enabled);
        if (enabled) {
          automations.setPaused(id, undefined);
          automations.setFailures(id, 0);
        } else runner.cancelWaiting(id, "It was turned off.");
        runner.refreshNext(id);
        return { status: 200, json: automations.get(id) };
      },
    },
    {
      method: "DELETE",
      path: "/automations/:id",
      // A run at work finishes; its task keeps the automation's name.
      reply: ({ param }) => {
        const id = found(param("id")).id;
        runner.cancelWaiting(id, "Its automation was deleted.");
        automations.remove(id);
        return { status: 204 };
      },
    },
    {
      method: "PUT",
      path: "/automations/:id/notes",
      // The user reads, edits and clears what its runs keep (D-133).
      reply: async ({ param, body }) => {
        const { notes } = notesRequestSchema.parse(await body());
        const id = found(param("id")).id;
        automations.setNotes(id, notes);
        return { status: 200, json: automations.get(id) };
      },
    },
    {
      method: "POST",
      path: "/automations/:id/run",
      reply: ({ param }) => {
        const run = runner.runNow(found(param("id")).id);
        if (run === undefined)
          throw new RequestError(409, "conflict", "It is already running now.");
        return { status: 201, json: run };
      },
    },
    {
      method: "POST",
      path: "/automations/:id/model",
      // Needs you's answer to a model that is gone (D-155).
      reply: async ({ param, body }) => {
        const { runNow, ...pick } = automationModelRequestSchema.parse(await body());
        const automation = found(param("id"));
        await moveOffGoneModel(context, automation, pick);
        automations.setPaused(automation.id, undefined);
        runner.refreshNext(automation.id);
        if (runNow) runner.runNow(automation.id);
        return { status: 200, json: automations.get(automation.id) };
      },
    },
    {
      method: "GET",
      path: "/automations/:id/runs",
      reply: ({ param, query }) => ({
        status: 200,
        json: automations.runs(
          found(param("id")).id,
          runPageQuerySchema.parse(Object.fromEntries(query)),
        ),
      }),
    },
    {
      method: "POST",
      path: "/automations/:id/check",
      reply: ({ param }) => {
        if (!checks.lookNow(found(param("id")).id)) {
          throw new RequestError(
            409,
            "conflict",
            "It isn't watching an app now. Turn it on first.",
          );
        }
        return { status: 204 };
      },
    },
    {
      method: "GET",
      path: "/automations/:id/found",
      reply: ({ param, query }) => ({
        status: 200,
        json: store.automationEvents.found(
          found(param("id")).id,
          foundPageQuerySchema.parse(Object.fromEntries(query)),
        ),
      }),
    },
    {
      method: "POST",
      path: "/automations/:id/found/run",
      // Retry or Run now: one run with just these (D-145).
      reply: async ({ param, body }) => {
        const { keys } = runFoundRequestSchema.parse(await body());
        return { status: 201, json: started(runner.runFound(found(param("id")).id, keys)) };
      },
    },
    {
      method: "POST",
      path: "/automation-runs/:id/cancel",
      reply: ({ param }) => {
        if (automations.getRun(param("id")) === undefined) {
          throw new RecordNotFoundError("run");
        }
        runner.cancel(param("id"));
        return { status: 204 };
      },
    },
  ];
}
