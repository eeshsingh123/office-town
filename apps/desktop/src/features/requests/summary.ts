import type { UserRequestEvent } from "@office-town/contract";
import { askTitle } from "./ask-words.ts";

export function requestSummary(event: UserRequestEvent): string {
  switch (event.type) {
    case "permission.requested":
      return askTitle(event);
    case "question.requested":
      return event.payload.questions[0]?.text ?? "A question";
    case "proposal.requested":
      return event.payload.departmentId === undefined
        ? `Proposes a team: ${event.payload.team.name}`
        : "Wants to change the team";
    case "plan.requested":
      return event.payload.replan ? "Wants to change the plan" : "Proposes a plan";
    case "checklist.requested":
      return `Wants ${event.payload.items.length} checks approved`;
    case "retry.requested":
      return "Stopped after an error";
  }
}
