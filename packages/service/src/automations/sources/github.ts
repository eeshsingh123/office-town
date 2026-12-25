import type { SeenEvent } from "../../store/automation-events-store.ts";
import { type EventSource, lookEvery, MINUTE_MS, plainText } from "./source.ts";

const EVERY_MS = 5 * MINUTE_MS;
const TIMEOUT_MS = 20_000;
const BODY_CHARS = 2_000;
const PAGE = 50;
// Enough for days offline in a busy repository, without spending GitHub's limit on one look.
const MOST_PAGES = 10;
// GitHub gives the times, and this computer when it last looked.
const CLOCKS_APART_MS = 60 * MINUTE_MS;

interface GitHubState {
  lookedAt: number;
  etag?: string;
}

interface Issue {
  id: number;
  number: number;
  title: string;
  html_url: string;
  body?: string | null;
  created_at: string;
  user?: { login?: string } | null;
  pull_request?: unknown;
}

function readPage(repo: string, token: string, page: number, etag?: string): Promise<Response> {
  const query = `state=all&sort=created&direction=desc&per_page=${PAGE}&page=${page}`;
  return fetch(`https://api.github.com/repos/${repo}/issues?${query}`, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "user-agent": "Office Town",
      "x-github-api-version": "2022-11-28",
      ...(etag === undefined ? {} : { "if-none-match": etag }),
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

// The first page, then further ones back to the last look; none on the first look, whose things are
// only a start point.
async function readSince(
  first: Response,
  readNext: (page: number) => Promise<Response>,
  lookedAt: number | undefined,
): Promise<Issue[]> {
  let latest = (await first.json()) as Issue[];
  const issues = [...latest];
  for (let page = 2; page <= MOST_PAGES; page += 1) {
    const oldest = latest.at(-1);
    if (latest.length < PAGE || oldest === undefined || lookedAt === undefined) break;
    if (Date.parse(oldest.created_at) < lookedAt - CLOCKS_APART_MS) break;
    const response = await readNext(page);
    if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
    latest = (await response.json()) as Issue[];
    issues.push(...latest);
  }
  return issues;
}

// New issues or pull requests in one repository (D-128), looked for every 5 minutes; a look that
// finds nothing new is answered "not modified" and costs nothing of GitHub's limit.
export const githubSource: EventSource<"github"> = {
  kind: "github",
  start(config, context) {
    const look = async () => {
      const token = context.keysOf(config.connectorId).Authorization;
      if (token === undefined) {
        context.fail("The GitHub app has no key. Add one in Connectors.");
        return;
      }
      const state = context.state<GitHubState>();
      const lookedAt = Date.now();
      const response = await readPage(config.repo, token, 1, state?.etag);
      if (response.status === 304) {
        context.setState({ ...state, lookedAt: Date.now() });
        context.looked(0);
        return;
      }
      if (response.status === 401) {
        context.fail("GitHub didn't accept the app's key. Add a new one in Connectors.");
        return;
      }
      if (response.status === 404) {
        context.fail(`GitHub can't find ${config.repo}, or the key can't read it.`);
        return;
      }
      if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
      const readNext = (page: number) => readPage(config.repo, token, page);
      const issues = await readSince(response, readNext, state?.lookedAt);
      const events: SeenEvent[] = issues
        .filter((issue) => {
          const pull = issue.pull_request !== undefined;
          return config.watch === "both" || (config.watch === "pulls") === pull;
        })
        .map((issue) => {
          const kind = issue.pull_request === undefined ? "Issue" : "Pull request";
          const by = issue.user?.login === undefined ? "" : ` by ${issue.user.login}`;
          return {
            key: String(issue.id),
            at: Date.parse(issue.created_at),
            title: `#${issue.number} ${issue.title}`.slice(0, 200),
            from: issue.user?.login ?? config.repo,
            text: [
              `${kind} #${issue.number}${by}: ${issue.title}`,
              issue.html_url,
              plainText(issue.body ?? "", BODY_CHARS),
            ]
              .filter((part) => part !== "")
              .join("\n"),
          };
        });
      const found = context.seen(events, { startPoint: state === undefined });
      context.looked(found);
      const etag = response.headers.get("etag");
      context.setState({
        lookedAt,
        ...(etag === null ? {} : { etag }),
      } satisfies GitHubState);
    };
    return lookEvery(EVERY_MS, context.state<GitHubState>()?.lookedAt, look, (error, failures) => {
      if (failures === 1) {
        console.error(`Could not read GitHub for ${context.automation.name}.`, error);
      }
    });
  },
};
