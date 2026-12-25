import type { UserRequestEvent } from "@office-town/contract";
import { type StepWords, stepWords } from "../../trace/step-words.ts";

type PermissionEvent = Extract<UserRequestEvent, { type: "permission.requested" }>;

// A connector's ask keeps its own title, which names the app.
export function askWords(event: PermissionEvent): StepWords | undefined {
  const { kind, input, locations, tool } = event.payload;
  return tool === undefined ? stepWords(kind, input, locations) : undefined;
}

// "Wants to edit todo.md", else the title the provider gave.
export function askTitle(event: PermissionEvent): string {
  const words = askWords(event);
  return words === undefined ? event.payload.title : `${words.asks} ${words.about}`;
}
