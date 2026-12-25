import {
  type ActionKind,
  appsToolServer,
  queuedDelegation,
  teamToolServer,
} from "@office-town/contract";

type Input = Record<string, unknown>;

const words = (value: unknown) => (typeof value === "string" ? value : "");
const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);

// Whichever harness called them.
const TEAM_TOOLS: Record<string, { kind: ActionKind; title: (input: Input) => string }> = {
  ask_user: { kind: "other", title: (input) => `Asked you: ${words(input.question)}` },
  propose_team: { kind: "other", title: () => "Proposed a team" },
  delegate: { kind: "delegate", title: (input) => `Delegated to ${words(input.agent)}` },
  team_status: { kind: "other", title: () => "Checked on the team" },
  change_worker: {
    kind: "other",
    title: (input) => `Changed the model of ${words(input.agent)}`,
  },
  propose_change: { kind: "other", title: () => "Asked you about a change of direction" },
  // Kept for traces from before D-73.
  outsource: { kind: "delegate", title: () => "Sent the work for review" },
  write_checklist: {
    kind: "other",
    title: (input) => `Wrote a checklist of ${count(input.items)} checks`,
  },
  propose_checks: {
    kind: "other",
    title: (input) => `Proposed ${count(input.items)} checks for you to approve`,
  },
  report_check: { kind: "other", title: (input) => `Reported ${count(input.results)} results` },
  propose_plan: { kind: "other", title: () => "Proposed a plan" },
  show_result: { kind: "other", title: (input) => `Showed you ${words(input.title)}` },
  message_lead: {
    kind: "other",
    title: (input) => `Messaged the lead of ${words(input.department)}`,
  },
  set_milestones: {
    kind: "other",
    title: (input) =>
      count(input.milestones) === 1
        ? "Wrote a milestone"
        : `Wrote ${count(input.milestones)} milestones`,
  },
  report_milestone: {
    kind: "other",
    title: (input) => `Reported ${words(input.id)} as ${input.met === true ? "met" : "not met"}`,
  },
  resume_work: { kind: "other", title: (input) => `Let ${words(input.agent)} go on` },
  stop_work: { kind: "other", title: () => "Asked to stop part of the team" },
  hand_over: { kind: "other", title: () => "Wrote down where the work stands" },
  keep_notes: { kind: "other", title: () => "Kept notes on the work" },
  propose_schedule: { kind: "other", title: () => "Proposed an automation" },
  report_found: { kind: "other", title: () => "Reported what it found" },
  report_nothing_new: { kind: "other", title: () => "Found nothing new" },
  add_to_library: { kind: "other", title: () => "Added a file to the Library" },
  change_library: {
    kind: "other",
    title: (input) => `Asked to change ${words(input.item)} in the Library`,
  },
  request_app: { kind: "other", title: (input) => `Asked for ${words(input.app)}` },
  send_back: { kind: "other", title: (input) => `Sent ${words(input.agent)}'s part back` },
  // Feed posts (D-138, D-141).
  post_update: { kind: "other", title: (input) => `Heads-up: ${words(input.title)}` },
  post_progress: {
    kind: "other",
    title: (input) => `Posted a progress update: ${words(input.title)}`,
  },
};

export function teamToolAction(name: string, input: unknown) {
  const tool = TEAM_TOOLS[name];
  if (tool === undefined) return undefined;
  const fields = input !== null && typeof input === "object" ? (input as Input) : {};
  return { kind: tool.kind, title: tool.title(fields) };
}

// Some CLIs name only the tool in the title, with or without its server, such as
// "mcp__office-town__resume_work" or "write_checklist".
const BARE_NAME = /^(?:mcp__)?(?:office-town(?:__|_| ))?([a-z]+(?:_[a-z]+)*)$/;

export function bareToolAction(title: string, input: unknown) {
  const name = BARE_NAME.exec(title)?.[1];
  if (name === undefined) return undefined;
  return teamToolAction(name, input) ?? { kind: undefined, title: callTitle(name, input) };
}

export function delegatedTo(input: unknown): string {
  return words(input !== null && typeof input === "object" ? (input as Input).agent : undefined);
}

export function queuedTitle(input: unknown): string {
  return `${queuedDelegation}${delegatedTo(input)}`;
}

// "create_page" reads as "Create page"; a short text it was given is quoted after it.
function callTitle(tool: string, input: unknown): string {
  const words = tool.replaceAll(/[_-]+/g, " ").trim();
  const title = words.charAt(0).toUpperCase() + words.slice(1);
  const fields = input !== null && typeof input === "object" ? Object.values(input) : [];
  const text = fields.find(
    (value): value is string => typeof value === "string" && value.length > 0 && value.length <= 60,
  );
  return text === undefined ? title : `${title}: "${text}"`;
}

// Claude Code loads a tool's description before its first use.
export const isToolLookup = (title: string) => title.startsWith("ToolSearch");

// A connector's call, named by its app and tool; one through the hub by the app it reached (D-67).
export function appAction(tool: { server: string; name: string }, input: unknown) {
  if (tool.server === teamToolServer) return undefined;
  if (tool.server !== appsToolServer) {
    return { app: tool.server, title: callTitle(tool.name, input) };
  }
  const fields = input !== null && typeof input === "object" ? (input as Input) : {};
  if (tool.name !== "use_app_tool") return { app: words(fields.app), title: "Looked up its apps" };
  return { app: words(fields.app), title: callTitle(words(fields.tool), fields.arguments) };
}

// What a show_result call showed, as the agent gave it (M8).
export interface ShownInput {
  title: string;
  path?: string;
  url?: string;
}

export function shownInput(input: unknown): ShownInput | undefined {
  if (input === null || typeof input !== "object") return undefined;
  const { title, path, url } = input as Input;
  if (typeof title !== "string" || title.trim() === "") return undefined;
  return {
    title: title.trim(),
    ...(typeof path === "string" ? { path } : {}),
    ...(typeof url === "string" ? { url } : {}),
  };
}
