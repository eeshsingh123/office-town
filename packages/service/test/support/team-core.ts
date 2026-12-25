import { type DestinationKind, type HarnessCatalog, teamToolServer } from "@office-town/contract";
import { UnknownHarnessError } from "@office-town/harness";
import type { Runner } from "../../src/automations/runner.ts";
import type { Scheduler } from "../../src/chief/scheduler.ts";
import type { ConnectorHub } from "../../src/connectors/hub.ts";
import { startCore as startWiredCore } from "../../src/core.ts";
import type {
  HarnessSessionFactory,
  SessionRegistry,
} from "../../src/registry/session-registry.ts";
import { openStore } from "../../src/store/sqlite-store.ts";
import type { Store } from "../../src/store/store.ts";
import { cachedCatalogs } from "../../src/team/catalogs.ts";
import type { TeamContext } from "../../src/team/members.ts";
import type { RunningToolServer } from "../../src/tools/tool-server.ts";
import { memorySecrets } from "./connectors.ts";
import { FAILED_START, FakeSession } from "./fake-session.ts";

const TOKEN = "test-token";

export const catalogs: Record<string, HarnessCatalog> = {
  claude: { models: [{ id: "haiku", name: "Haiku", efforts: [] }] },
  opencode: {
    models: [{ id: "opencode-go/free-model", name: "Free", access: "free", efforts: ["low"] }],
  },
};

export interface Core {
  store: Store;
  registry: SessionRegistry;
  tools: RunningToolServer;
  team: TeamContext;
  connectors: ConnectorHub;
  secrets: ReturnType<typeof memorySecrets>;
  scheduler: Scheduler;
  runner: Runner;
  sessions: FakeSession[];
  // biome-ignore lint/suspicious/noExplicitAny: a test reading JSON replies
  call(method: string, path: string, body?: unknown): Promise<{ status: number; json: any }>;
  // On the team's server unless another of the session's servers is named.
  callTool(
    session: FakeSession | undefined,
    name: string,
    input: object,
    server?: string,
  ): Promise<ToolReply>;
  close(): Promise<void>;
}

export interface ToolReply {
  text: string;
  isError: boolean;
}

// The app's own core, with harness sessions the test plays and catalogs it makes up.
// `bases` points services such as Telegram at a fake server.
export async function startCore(
  dataFolder: string,
  bases: Partial<Record<DestinationKind, string>> = {},
): Promise<Core> {
  const store = openStore(dataFolder);
  const sessions: FakeSession[] = [];
  // Model "broken" fails to start; a harness with no catalog is refused, as the real factory does.
  const createSession: HarnessSessionFactory = (options, extras) => {
    if (catalogs[options.harness] === undefined) throw new UnknownHarnessError(options.harness);
    const session = new FakeSession(extras, options.model === "broken" ? FAILED_START : undefined);
    sessions.push(session);
    return session;
  };
  const secrets = memorySecrets();
  const readCatalog = cachedCatalogs(async (harness) => {
    const catalog = catalogs[harness];
    if (catalog === undefined) throw new Error("not installed");
    return catalog;
  });
  const core = await startWiredCore({
    store,
    dataFolder,
    secrets,
    createSession,
    readCatalog,
    token: TOKEN,
    port: 0,
    // Titles would start sessions of their own among those the test plays.
    nameTask: () => undefined,
    bases,
    restart: () => undefined,
  });
  const { team, toolServer: tools, connectors, scheduler, runner, server, close } = core;

  return {
    store,
    registry: team.registry,
    tools,
    team,
    connectors,
    secrets,
    scheduler,
    runner,
    sessions,
    async call(method, path, body) {
      const response = await fetch(`${server.url}${path}`, {
        method,
        headers: { authorization: `Bearer ${TOKEN}` },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const json = response.status === 204 ? {} : await response.json();
      return { status: response.status, json };
    },
    async callTool(session, name, input, server = teamToolServer) {
      const attached = session?.extras.toolServers?.find((each) => each.name === server);
      const response = await fetch(attached?.url ?? tools.url, {
        method: "POST",
        headers: { authorization: `Bearer ${attached?.token}` },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: input },
        }),
      });
      const { result, error } = (await response.json()) as {
        result?: { content: { text: string }[]; isError?: boolean };
        error?: { message: string };
      };
      // A tool not offered to the caller is refused as unknown.
      if (result === undefined) return { text: error?.message ?? "", isError: true };
      return { text: result.content[0]?.text ?? "", isError: result.isError === true };
    },
    close,
  };
}

// A turn of a session the test plays: the agent says something, and the turn ends.
export function playTurn(
  session: FakeSession | undefined,
  text: string,
  outcome: "completed" | "failed" | "interrupted" = "completed",
): void {
  session?.emit({ type: "turn.started", payload: { turnId: "turn" } });
  session?.emit({ type: "message", payload: { role: "assistant", text } });
  session?.emit({ type: "turn.ended", payload: { turnId: "turn", outcome } });
}

// The core's reactions to an event are promises; this lets them settle.
export const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

// Waits for something the core does in the background, such as running git, for up to 10 seconds.
export async function eventually(check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 200 && !check(); tries += 1) await settle();
}
