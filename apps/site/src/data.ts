// Everything the page shows, taken from the showcase runs and the app itself. Nothing here runs a
// model: the site only replays these fixed lines.

export const REPO = "https://github.com/eeshsingh123/office-town";
export const RELEASES = `${REPO}/releases`;

// The intro video, once there is one: its file and poster in public/, and its captions. Until
// then the page shows nothing in its place.
export const INTRO_VIDEO: { src: string; poster: string; captions: string } | undefined = undefined;

export type ProviderId = "claude" | "codex" | "opencode" | "copilot" | "cursor" | "muse";

// Logos drawn in the ink colour, so they read in both themes; the rest keep their own colour.
export const MONO_LOGOS: ProviderId[] = ["codex", "copilot", "cursor", "opencode"];

export const PROVIDER_NAME: Record<ProviderId, string> = {
  claude: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
  copilot: "GitHub Copilot",
  cursor: "Cursor",
  muse: "Muse",
};

export const PROVIDERS: { id: ProviderId; by: string; url: string; free?: true }[] = [
  { id: "claude", by: "Anthropic", url: "https://claude.com/claude-code" },
  { id: "codex", by: "OpenAI", url: "https://developers.openai.com/codex/cli" },
  { id: "opencode", by: "Free models included", url: "https://opencode.ai", free: true },
  { id: "copilot", by: "GitHub", url: "https://github.com/github/copilot-cli" },
  { id: "cursor", by: "Anysphere", url: "https://cursor.com/cli" },
  { id: "muse", by: "Meta", url: "https://dev.meta.ai/docs/muse-code" },
];

// The Office floor in the first screen: the Sunrise Bakery run as the app drew it.
export interface FloorAgent {
  handle: string;
  role: string;
  dept: string;
  colour: string;
  provider: ProviderId;
  model: string;
  effort: string;
  chief?: true;
  steps: string[];
  done: string[];
}

export const AGENTS: Record<string, FloorAgent> = {
  chief: {
    handle: "chief",
    role: "Chief",
    dept: "Chief",
    colour: "#4b6488",
    provider: "claude",
    model: "Sonnet 5.5",
    effort: "High",
    chief: true,
    steps: [],
    done: ["Planned 3 parts", "You approved the plan"],
  },
  r1: {
    handle: "ivo-4022",
    role: "Lead",
    dept: "Research",
    colour: "#5f8159",
    provider: "claude",
    model: "Sonnet 5.5",
    effort: "High",
    steps: [],
    done: ["Read the three research notes", "Wrote research-findings.md"],
  },
  r2: {
    handle: "ezra-5343",
    role: "Market researcher",
    dept: "Research",
    colour: "#a8664e",
    provider: "opencode",
    model: "DeepSeek V4.1 Flash",
    effort: "High",
    steps: [],
    done: ["Found 6 sources on delivery", "Wrote the order-size notes"],
  },
  r3: {
    handle: "jem-4885",
    role: "Competitor scout",
    dept: "Research",
    colour: "#4b6488",
    provider: "opencode",
    model: "DeepSeek V4.1 Flash Free",
    effort: "Low",
    steps: [],
    done: ["Listed 5 bakeries nearby", "Noted their delivery fees"],
  },
  f1: {
    handle: "rae-5536",
    role: "Lead",
    dept: "Finance",
    colour: "#76649c",
    provider: "claude",
    model: "Haiku 5.5",
    effort: "Medium",
    steps: ["Step 2 of 3 · Options", "Step 3 of 3 · Checks"],
    done: ["Read research-findings.md", "Split the work with the analyst"],
  },
  f2: {
    handle: "sol-3242",
    role: "Analyst",
    dept: "Finance",
    colour: "#5f8159",
    provider: "opencode",
    model: "GLM-5.3-Flash",
    effort: "High",
    steps: ["Step 2 of 4 · $4 fee", "Step 3 of 4 · Break-even", "Step 4 of 4 · Totals"],
    done: ["Read research-findings.md", "Built the cost table"],
  },
  m1: {
    handle: "wes-3448",
    role: "Lead",
    dept: "Marketing",
    colour: "#a8664e",
    provider: "claude",
    model: "Sonnet 5.5",
    effort: "Medium",
    steps: ["Step 1 of 3 · Split work", "Step 2 of 3 · Briefs"],
    done: ["Read the Finance options"],
  },
  m2: {
    handle: "yuri-4148",
    role: "Copywriter",
    dept: "Marketing",
    colour: "#4b6488",
    provider: "opencode",
    model: "MiniMax M3.1 Flash",
    effort: "Medium",
    steps: ["Launch email", "Step 2 of 4 · Posts"],
    done: ["Read brand-guide.pdf"],
  },
  m3: {
    handle: "opal-2686",
    role: "Designer",
    dept: "Marketing",
    colour: "#76649c",
    provider: "opencode",
    model: "MiMo-V2.6-Flash",
    effort: "None",
    steps: ["Post cards", "Step 2 of 3 · Page"],
    done: ["Read brand-guide.pdf"],
  },
};

export const ROOMS = [
  {
    key: "res",
    name: "Research",
    task: "Online bakery market research",
    agents: ["r1", "r2", "r3"],
  },
  { key: "fin", name: "Finance", task: "Price local delivery", agents: ["f1", "f2"] },
  {
    key: "mkt",
    name: "Marketing",
    task: "Launch page, email and three posts",
    agents: ["m1", "m2", "m3"],
  },
] as const;

export type RoomKey = (typeof ROOMS)[number]["key"];

// The app's own ready-made teams (D-136): who is on each, and whether a role gets the user's best
// model or a lighter one.
export const READY_TEAMS = [
  {
    name: "Research desk",
    icon: "telescope",
    colour: "#3A6EA5",
    does: "Looks into a question from several sides and writes up what it found.",
    crew: [
      ["Lead", 1, "strong"],
      ["Researcher", 2, "light"],
      ["Writer", 1, "light"],
    ],
    youGet: "A one-page summary with sources",
  },
  {
    name: "Content team",
    icon: "pen",
    colour: "#B5602B",
    does: "Turns an idea or rough notes into a polished piece of writing.",
    crew: [
      ["Lead", 1, "strong"],
      ["Writer", 1, "light"],
      ["Editor", 1, "light"],
    ],
    youGet: "A finished, edited post or article",
  },
  {
    name: "Code review team",
    icon: "scan",
    colour: "#6553AE",
    does: "Reviews the recent changes in your project and ranks what needs fixing.",
    crew: [
      ["Lead", 1, "strong"],
      ["Correctness reviewer", 1, "light"],
      ["Test checker", 1, "light"],
    ],
    youGet: "A ranked list of problems and where they are",
    project: true,
  },
  {
    name: "Bug-fix team",
    icon: "bug",
    colour: "#A2456E",
    does: "Finds the cause of a bug you describe, fixes it and proves the fix.",
    crew: [
      ["Lead", 1, "strong"],
      ["Fixer", 1, "light"],
      ["Tester", 1, "light"],
    ],
    youGet: "The fix, a test that shows it works, and the cause",
    project: true,
  },
] as const;

// The four showcase teams and what each made.
export type Plan = "claude" | "go" | "free" | "chatgpt";
export type TeamTint = "res" | "fin" | "mkt" | "chf";

export const PLAN_NAME: Record<Plan, string> = {
  claude: "Your Claude plan",
  go: "OpenCode Go",
  free: "Free model",
  chatgpt: "Your ChatGPT plan",
};
export const PLAN_LOGO: Record<Plan, ProviderId> = {
  claude: "claude",
  go: "opencode",
  free: "opencode",
  chatgpt: "codex",
};

export interface Member {
  role: string;
  model: string;
  effort: "None" | "Default" | "Low" | "Medium" | "High" | "Max";
  plan: Plan;
  tint: TeamTint;
  job?: string;
}

export interface ShowcaseTeam {
  tab: string;
  task: string;
  ask: string;
  groups: { name: string; tint: TeamTint; members: Member[] }[];
  result: {
    img: string;
    width: number;
    height: number;
    narrow?: true;
    name: string;
    by: string;
    open?: { label: string; src: string };
  };
}

const m = (
  role: string,
  model: string,
  effort: Member["effort"],
  plan: Plan,
  tint: TeamTint,
  job?: string,
): Member =>
  job === undefined
    ? { role, model, effort, plan, tint }
    : { role, model, effort, plan, tint, job };

export const TEAMS: ShowcaseTeam[] = [
  {
    tab: "Bakery launch",
    task: "Sunrise Bakery goes online",
    ask: "Find out if local delivery is worth it, price it, and get a page, an email and three posts ready.",
    groups: [
      { name: "Chief", tint: "chf", members: [m("Chief", "Sonnet 5.5", "High", "claude", "chf")] },
      {
        name: "Research",
        tint: "res",
        members: [
          m("Lead", "Sonnet 5.5", "High", "claude", "res"),
          m("Market researcher", "DeepSeek V4.1 Flash", "High", "go", "res"),
          m("Competitor scout", "DeepSeek V4.1 Flash Free", "Low", "free", "res"),
        ],
      },
      {
        name: "Finance",
        tint: "fin",
        members: [
          m("Lead", "Haiku 5.5", "Medium", "claude", "fin"),
          m("Analyst", "GLM-5.3-Flash", "High", "go", "fin"),
        ],
      },
      {
        name: "Marketing",
        tint: "mkt",
        members: [
          m("Lead", "Sonnet 5.5", "Medium", "claude", "mkt"),
          m("Copywriter", "MiniMax M3.1 Flash", "Medium", "go", "mkt"),
          m("Designer", "MiMo-V2.6-Flash", "None", "go", "mkt"),
        ],
      },
    ],
    result: {
      img: "calc",
      width: 960,
      height: 503,
      name: "Break-even calculator",
      by: "Made by the analyst",
      open: { label: "Open the calculator", src: "results/bakery/break-even-calculator.html" },
    },
  },
  {
    tab: "Paper-boat game",
    task: "A paper-boat river game",
    ask: "Guide a paper boat down a river and dodge the rocks. Three levels that get faster, a score and a high-score list.",
    groups: [
      {
        name: "Game studio",
        tint: "fin",
        members: [
          m("Lead", "GLM-5.3-Flash", "High", "go", "fin", "Plans the game and sends fixes back"),
          m("Game builder", "DeepSeek V4.1 Flash", "Max", "go", "res", "Writes the code"),
          m("Artist", "MiMo-V2.6-Flash", "None", "go", "mkt", "Draws the boat, river and rocks"),
          m("Playtester", "Hy4 Flash", "High", "go", "chf", "Plays it and reports what breaks"),
        ],
      },
    ],
    result: {
      img: "game",
      width: 710,
      height: 860,
      narrow: true,
      name: "The paper-boat game",
      by: "Built, drawn and playtested by the team",
      open: { label: "Play the game", src: "results/paper-boat/index.html" },
    },
  },
  {
    tab: "Kyoto trip",
    task: "Four autumn days in Kyoto",
    ask: "Plan a 4-day autumn trip for two, mid budget, as a page I can open on my phone with each day, a map and the costs.",
    groups: [
      {
        name: "Trip planning",
        tint: "res",
        members: [
          m(
            "Lead",
            "Sonnet 5.5",
            "High",
            "claude",
            "res",
            "Plans, checks the facts and puts it together",
          ),
          m(
            "Place researcher",
            "DeepSeek V4.1 Flash Free",
            "Low",
            "free",
            "fin",
            "Places, autumn-leaf timing and prices",
          ),
          m("Local tips", "Hy4 Flash", "High", "go", "mkt", "Food and neighbourhoods"),
          m("Page builder", "Codex default model", "Default", "chatgpt", "chf", "Builds the page"),
        ],
      },
    ],
    result: {
      img: "kyoto",
      width: 1060,
      height: 690,
      name: "Kyoto itinerary page",
      by: "A still: the live page loads online maps",
    },
  },
  {
    tab: "Interview kit",
    task: "A system design interview kit",
    ask: "Flashcards, a quiz that marks you, a labelled diagram and a cheat sheet. One model, set to low, high or max effort per job.",
    groups: [
      {
        name: "Interview prep",
        tint: "chf",
        members: [
          m("Lead", "GLM-5.3-Flash", "High", "go", "fin", "Plans the kit and splits the work"),
          m(
            "Writer",
            "DeepSeek V4.1 Flash",
            "High",
            "go",
            "res",
            "Explanations, flashcards and questions",
          ),
          m("Illustrator", "MiMo-V2.6-Flash", "None", "go", "mkt", "Draws a diagram for each idea"),
          m(
            "Builder",
            "DeepSeek V4.1 Flash",
            "Low",
            "go",
            "chf",
            "Builds the flip-cards and the quiz",
          ),
          m("Checker", "DeepSeek V4.1 Flash", "Max", "go", "res", "Checks every answer is right"),
        ],
      },
    ],
    result: {
      img: "quiz",
      width: 1160,
      height: 740,
      name: "Quiz that marks you",
      by: "Written by the writer, checked by the checker",
      open: { label: "Take the quiz", src: "results/study-kit/quiz.html" },
    },
  },
];

// Connector logos on the wall, in the order they appear.
export const APPS: [file: string, name: string][] = [
  ["notion-mark", "Notion"],
  ["linear", "Linear"],
  ["github", "GitHub"],
  ["slack", "Slack"],
  ["stripe", "Stripe"],
  ["supabase", "Supabase"],
  ["vercel", "Vercel"],
  ["sentry", "Sentry"],
  ["zapier", "Zapier"],
  ["atlassian", "Jira and Confluence"],
  ["airtable", "Airtable"],
  ["canva", "Canva"],
  ["cloudflare", "Cloudflare"],
  ["discord", "Discord"],
  ["telegram", "Telegram"],
  ["miro", "Miro"],
  ["netlify", "Netlify"],
  ["neon", "Neon"],
  ["paypal", "PayPal"],
  ["intercom", "Intercom"],
];

export const TEMPLATES: { name: string; model: string; provider: ProviderId; colour: string }[] = [
  { name: "Copywriter", model: "MiniMax M3.1 Flash", provider: "opencode", colour: "#a8664e" },
  { name: "Fact checker", model: "Sonnet 5.5", provider: "claude", colour: "#5f8159" },
  { name: "Page builder", model: "Codex default model", provider: "codex", colour: "#76649c" },
];

export const FAQ: [question: string, answer: string][] = [
  [
    "Is it free?",
    "Yes. Office Town is free and open source. Your agents run on your own provider plans, and OpenCode's free models cost nothing.",
  ],
  [
    "What do I need installed?",
    "At least one provider: Claude Code, Codex, OpenCode, GitHub Copilot, Cursor or Muse. If you have none, the app offers to install one the first time you open it.",
  ],
  [
    "Is it only for code?",
    "No. Our showcase teams researched and priced a business, made a game, planned a trip and wrote a study kit.",
  ],
  [
    "Does my code leave my computer?",
    "Only the way it would if you used those tools yourself: each agent sends its work to the provider it runs on.",
  ],
  [
    "What can agents do on my computer?",
    "They work in the folders you give each department. You choose how much each department may do on its own; anything beyond that waits for your yes.",
  ],
  [
    "Why no Google tools, like Gemini CLI?",
    "People who used Google's AI tools through other apps have lost access to their accounts for breaking Google's terms. We leave them out so your account is never at risk.",
  ],
  [
    "Why does my computer warn me on install?",
    "The builds aren't signed yet. On Windows, click More info, then Run anyway. On a Mac, open System Settings, Privacy & Security, and click Open Anyway.",
  ],
  [
    "Does it work on my Mac?",
    "On Macs with Apple silicon and macOS 13 or later, yes. Intel Macs aren't supported. On a Mac, you download updates by hand for now.",
  ],
];
