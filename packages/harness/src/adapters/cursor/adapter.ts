import { z } from "zod";
import type {
  AccountSupport,
  Adapter,
  HarnessCommand,
  InstallSupport,
  LaunchOptions,
} from "../../adapter.ts";
import { type AcpHarness, createAcpAdapter } from "../acp/adapter.ts";
import { acpCatalog } from "../acp/catalog.ts";

// Cursor became Grok Build on 2026-11-30: its CLI is now `grok`, and an installed `cursor-agent`
// keeps working. The harness id stays "cursor", as stored agents, tasks and accounts name it.

// Each CLI reads its own variable, so an account's folder is named to both.
const env = (folder: string) => ({ GROK_HOME: folder, CURSOR_CONFIG_DIR: folder });

// Neither takes the model or permissions here: the model is chosen over ACP, and a permission it
// asks for under Bypass is answered by the core.
const launch =
  (binary: string, args: string[]) =>
  (options: LaunchOptions): HarnessCommand => ({
    binary,
    args,
    ...(options.accountFolder === undefined ? {} : { env: env(options.accountFolder) }),
  });

const EMAIL = /[^\s<>()"]+@[^\s<>()"]+\.[^\s<>()"]+/;

const grokAccounts: AccountSupport = {
  env,
  credentials: "auth.json",
  login: { binary: "grok", args: ["login"] },
  status: {
    command: { binary: "grok", args: ["whoami"] },
    read(output, stderr = "") {
      const text = [...output, stderr].join("\n");
      if (/not (logged|signed) in/i.test(text)) return { signedIn: false };
      const email = EMAIL.exec(output.join("\n"))?.[0];
      return email === undefined ? undefined : { signedIn: true, email };
    },
  },
  home: ".grok",
};

const cursorStatusSchema = z.looseObject({
  isAuthenticated: z.boolean(),
  userInfo: z.looseObject({ email: z.string().optional() }).nullish(),
});

const cursorAccounts: AccountSupport = {
  env,
  login: { binary: "cursor-agent", args: ["login"] },
  status: {
    command: { binary: "cursor-agent", args: ["status", "--format", "json"] },
    read(output) {
      const status = cursorStatusSchema.parse(JSON.parse(output.join("\n")));
      const email = status.userInfo?.email;
      return { signedIn: status.isAuthenticated, ...(email === undefined ? {} : { email }) };
    },
  },
  home: ".cursor",
};

const install: InstallSupport = {
  version: { binary: "grok", args: ["--version"] },
  // An older `grok` is another product with its own sign-in.
  fromMajor: 2,
  former: { binary: "cursor-agent", args: ["--version"] },
  windows: "irm https://x.ai/cli/unified/install.ps1 | iex",
  unix: "curl -fsSL https://x.ai/cli/unified/install.sh | bash",
  page: "https://docs.grok.com/build",
  installers: {
    // Its one-line installer run from another app looks like a trojan to Defender (D-75).
    windows: [],
    unix: [
      {
        needs: "curl",
        command: {
          binary: "bash",
          args: ["-c", "curl -fsSL https://x.ai/cli/unified/install.sh | bash"],
        },
      },
    ],
  },
  folders: [".grok/bin", "AppData/Local/cursor-agent", ".local/bin"],
};

const shared = {
  harness: "cursor",
  name: "Grok Build",
  maker: "SpaceX",
  summary: "The coding agent that was called Cursor, with the models in your plan.",
  needs: "Needs a Grok Build or Cursor account",
  usagePage: "https://grok.com/dashboard",
  // It serves other makers' models under their own names.
  priceLists: ["anthropic", "openai", "google", "xai"],
  capabilities: {
    reasoning: true,
    plan: true,
    effort: true,
    modelList: true,
    resume: true,
    usageLimits: false,
    images: true,
    isolation: "partial",
    subAgents: { steps: false, wakes: false },
  },
  isolationNote: "Your own Grok Build rules and settings still load.",
  // `grok` names an MCP tool "server__tool"; `cursor-agent` used one of the other forms.
  toolPrefixes: (server: string) => [
    `${server}__`,
    `${server}-`,
    `${server}/`,
    `${server}_`,
    `mcp_${server}_`,
  ],
  allowOwnToolAsks: true,
  install,
  // Chats started on `cursor-agent` cannot be reopened by `grok`, which refuses them. A refusal
  // over the sign-in is not a lost chat.
  lostConversation: /refused "session\/(?:resume|load)"(?![\s\S]*auth)/i,
} satisfies Partial<AcpHarness>;

const cursorAgent = createAcpAdapter({
  ...shared,
  catalog: acpCatalog({ binary: "cursor-agent", args: ["acp"] }),
  accounts: cursorAccounts,
  buildCommand: launch("cursor-agent", ["acp"]),
});

const GROK_ACP = ["agent", "stdio"];

const grok = createAcpAdapter({
  ...shared,
  catalog: acpCatalog({ binary: "grok", args: GROK_ACP }),
  accounts: grokAccounts,
  buildCommand: launch("grok", GROK_ACP),
});

// `cursor-agent` is versioned by date, such as 2026.10.22.
const isCursorAgent = (version: string) => Number.parseInt(version, 10) >= 2000;

export const cursorAdapter: Adapter = {
  ...grok,
  forVersion: (version) => (isCursorAgent(version) ? cursorAgent : grok),
};
