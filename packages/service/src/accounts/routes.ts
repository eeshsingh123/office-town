import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import {
  type Account,
  type AccountLogin,
  accountKeyRequestSchema,
  accountProviders,
  accountUsageQuerySchema,
  newAccountRequestSchema,
  renameAccountRequestSchema,
  resumeAtRequestSchema,
} from "@office-town/contract";
import {
  type AccountSignIn,
  listHarnesses,
  priceLists,
  readAccountLimits,
  readAccountStatus,
  saveAccountKey,
  startAccountSignIn,
} from "@office-town/harness";
import { z } from "zod";
import { RequestError } from "../api/errors.ts";
import type { Route } from "../api/routes.ts";
import type { PriceList } from "../prices/prices.ts";
import { RecordNotFoundError } from "../store/store.ts";
import { messageAgent } from "../team/direct-message.ts";
import type { TeamContext } from "../team/members.ts";
import { allAccounts, hasSignIn, rememberedSignIns, rememberSignIn } from "./accounts.ts";
import { estimatedUsage } from "./usage.ts";

const NO_CONTENT = { status: 204 } as const;

// Who is signed in takes a CLI run of up to 5 s; Usage, Providers and a provider page share one.
const STATUS_FRESH_MS = 60_000;
// A sign-in left open in a closed browser tab ends on its own.
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
// Reads closer together than this reuse the last one, so opening pages cannot flood the vendor.
const LIMITS_FLOOR_MS = 15_000;
// Longer than a plan's weekly reset, so a typo cannot park an agent for good.
const LONGEST_WAIT_MS = 8 * 24 * 3600_000;

const LINK = /https:\/\/\S+/;
// A code the CLI shows for the user to enter on its page, such as "QF4T-9KXP".
const SIGN_IN_CODE = /\b[A-Z0-9]{4,}-[A-Z0-9]{4,}\b/;

const descriptionOf = (harness: string) =>
  listHarnesses().find((description) => description.harness === harness);

interface SignIn {
  login: AccountLogin;
  process?: AccountSignIn;
}

// Routes for the accounts on the Providers and Usage pages (D-61, D-76).
export function accountRoutes(team: TeamContext, prices: PriceList): Route[] {
  const { store, dataFolder } = team;
  const accountsFolder = join(dataFolder, "accounts");
  const signIns = new Map<string, SignIn>();
  const waits = new Map<string, NodeJS.Timeout>();
  let refreshing: Promise<void> | undefined;
  let refreshedAt = 0;
  // Whether the running or last refresh was the user's own.
  let refreshAsked = false;
  type Status = Awaited<ReturnType<typeof readAccountStatus>>;
  const statuses = new Map<string, { at: number; read: Promise<Status | undefined> }>();

  // One run per account at a time; `fresh` reads again, as after a sign-in.
  const statusOf = (account: Account, fresh: boolean) => {
    const known = statuses.get(account.id);
    if (!fresh && known !== undefined && Date.now() - known.at < STATUS_FRESH_MS) return known.read;
    const read = readAccountStatus(account.harness, account.environment, account.folder).catch(
      () => undefined,
    );
    statuses.set(account.id, { at: Date.now(), read });
    return read;
  };

  // Asks each signed-in account's harness for its plan usage now; one that cannot keeps its last.
  // Only a refresh the user asked for reads a Mac's Keychain, which may ask them first (D-117).
  const refreshLimits = async (asked: boolean) => {
    const accounts = allAccounts(store, listHarnesses()).filter(
      (account) => account.signedIn !== false,
    );
    await Promise.all(
      accounts.map(async (account) => {
        const limits = await readAccountLimits(
          account.harness,
          account.environment,
          account.folder,
          { keychain: asked },
        ).catch(() => undefined);
        if (limits === undefined || limits.length === 0) return;
        const { id: accountId, harness } = account;
        store.saveLimits({ accountId, harness, limits, reportedAt: new Date().toISOString() });
      }),
    );
  };

  const added = (id: string): Account => {
    const account = store.getAccount(id);
    if (account?.folder === undefined) throw new RecordNotFoundError("account");
    return account;
  };

  const anyAccount = (id: string): Account => {
    const account = allAccounts(store, listHarnesses()).find((one) => one.id === id);
    if (account === undefined) throw new RecordNotFoundError("account");
    return account;
  };

  // Only ever a folder this route made, so a bad record can never remove anything else.
  const removeFolder = async (folder: string) => {
    const inside = relative(accountsFolder, resolve(folder));
    if (inside === "" || inside.startsWith("..") || isAbsolute(inside)) return;
    await rm(folder, { recursive: true, force: true });
  };

  return [
    {
      method: "GET",
      path: "/accounts",
      reply: () => ({ status: 200, json: allAccounts(store, listHarnesses()) }),
    },
    {
      method: "POST",
      path: "/accounts",
      reply: async ({ body }) => {
        const request = newAccountRequestSchema.parse(await body());
        if (!listHarnesses().some(({ harness }) => harness === request.harness)) {
          throw new RequestError(400, "invalid_request", `Unknown provider: ${request.harness}.`);
        }
        const id = randomUUID();
        const folder = join(accountsFolder, id);
        await mkdir(folder, { recursive: true });
        const account = { id, ...request, folder, createdAt: new Date().toISOString() };
        return { status: 201, json: store.createAccount(account) };
      },
    },
    {
      method: "PUT",
      path: "/accounts/:id",
      reply: async ({ param, body }) => {
        const { name } = renameAccountRequestSchema.parse(await body());
        return { status: 200, json: store.renameAccount(added(param("id")).id, name) };
      },
    },
    {
      method: "DELETE",
      path: "/accounts/:id",
      reply: async ({ param }) => {
        const account = added(param("id"));
        await signIns.get(account.id)?.process?.stop();
        signIns.delete(account.id);
        // Agents that used it go back to Automatic.
        for (const agent of store.listAgents()) {
          if (agent.settings.accountId !== account.id) continue;
          const { accountId: _, ...settings } = agent.settings;
          const { colour, role, purpose, group, departmentId, autonomy, profileId } = agent;
          store.updateAgent(agent.id, {
            colour,
            role,
            purpose,
            group,
            departmentId,
            autonomy,
            profileId,
            settings,
          });
        }
        store.deleteAccount(account.id);
        statuses.delete(account.id);
        rememberSignIn(store, account.id, false);
        if (account.folder !== undefined) await removeFolder(account.folder);
        return NO_CONTENT;
      },
    },
    {
      method: "GET",
      path: "/accounts/:id/status",
      reply: async ({ param, query }) => {
        const account = anyAccount(param("id"));
        const status = await statusOf(account, query.get("fresh") === "1");
        if (status !== undefined) {
          rememberSignIn(store, account.id, status.signedIn);
          return { status: 200, json: status };
        }
        // Without a status command: an added account's sign-in file, or a sign-in the app saw.
        if (account.folder !== undefined) {
          return { status: 200, json: { signedIn: hasSignIn(account, store) } };
        }
        if (rememberedSignIns(store).includes(account.id)) {
          return { status: 200, json: { signedIn: true } };
        }
        const browser = descriptionOf(account.harness)?.signIn === "browser";
        return { status: 200, json: browser ? { signedIn: false } : null };
      },
    },
    {
      method: "POST",
      path: "/accounts/:id/key",
      reply: async ({ param, body }) => {
        const account = added(param("id"));
        const description = descriptionOf(account.harness);
        if (account.folder === undefined || description?.signIn !== "key") {
          throw new RequestError(400, "invalid_request", "This account signs in another way.");
        }
        const { provider, key } = accountKeyRequestSchema.parse(await body());
        const saved = await saveAccountKey(
          account.harness,
          account.environment,
          account.folder,
          provider,
          key,
        );
        statuses.delete(account.id);
        if (!saved) {
          throw new RequestError(
            400,
            "invalid_request",
            `${description.name} did not take the key. Try again.`,
          );
        }
        // OpenCode 2 keeps the key in its database, where no file shows it (D-97).
        rememberSignIn(store, account.id, true);
        const plan = accountProviders.find((one) => one.id === provider)?.label;
        return { status: 200, json: { signedIn: true, ...(plan && { plan }) } };
      },
    },
    {
      method: "POST",
      path: "/accounts/:id/sign-in",
      reply: async ({ param }) => {
        // A default login signs in too, as setup does for a CLI that is not signed in yet.
        const account = anyAccount(param("id"));
        const running = signIns.get(account.id);
        if (running?.login.state === "waiting") return { status: 200, json: running.login };
        const signIn: SignIn = { login: { state: "waiting" } };
        signIns.set(account.id, signIn);
        const process = await startAccountSignIn(
          account.harness,
          account.environment,
          account.folder,
          (line) => {
            const url = line.match(LINK)?.[0];
            if (url !== undefined && signIn.login.url === undefined) {
              signIn.login = { ...signIn.login, url };
            }
            const code = line.replace(LINK, "").match(SIGN_IN_CODE)?.[0];
            if (code !== undefined && signIn.login.code === undefined) {
              signIn.login = { ...signIn.login, code };
            }
          },
        );
        if (process === undefined) {
          signIns.delete(account.id);
          throw new RequestError(400, "invalid_request", "This account signs in with a key.");
        }
        signIn.process = process;
        const timer = setTimeout(() => void process.stop(), SIGN_IN_TIMEOUT_MS);
        void process.exited.then((code) => {
          clearTimeout(timer);
          statuses.delete(account.id);
          if (code === 0) rememberSignIn(store, account.id, true);
          signIn.login =
            code === 0
              ? { state: "done" }
              : { state: "failed", message: "Sign-in did not finish. Try again." };
        });
        return { status: 200, json: signIn.login };
      },
    },
    {
      method: "GET",
      path: "/accounts/:id/sign-in",
      reply: ({ param }) => {
        const signIn = signIns.get(param("id"));
        if (signIn === undefined) throw new RecordNotFoundError("account");
        return { status: 200, json: signIn.login };
      },
    },
    {
      method: "POST",
      path: "/accounts/:id/sign-in/code",
      reply: async ({ param, body }) => {
        const { code } = z.object({ code: z.string().trim().min(1) }).parse(await body());
        const process = signIns.get(param("id"))?.process;
        if (process === undefined) {
          throw new RequestError(400, "invalid_request", "No sign-in is waiting for a code.");
        }
        process.sendCode(code);
        return NO_CONTENT;
      },
    },
    {
      method: "DELETE",
      path: "/accounts/:id/sign-in",
      reply: async ({ param }) => {
        await signIns.get(param("id"))?.process?.stop();
        signIns.delete(param("id"));
        return NO_CONTENT;
      },
    },
    {
      method: "POST",
      path: "/limits/refresh",
      reply: async ({ query }) => {
        const asked = query.get("asked") === "true";
        // The user's own refresh is not served by an automatic one, which skips the Keychain.
        if (asked && !refreshAsked) await refreshing;
        const recent = Date.now() - refreshedAt < LIMITS_FLOOR_MS && (refreshAsked || !asked);
        if (refreshing === undefined && !recent) {
          refreshAsked = asked;
          refreshing = refreshLimits(asked).finally(() => {
            refreshing = undefined;
            refreshedAt = Date.now();
          });
        }
        await refreshing;
        return { status: 200, json: store.listLimits() };
      },
    },
    {
      method: "GET",
      path: "/usage",
      reply: ({ query }) => {
        const { since } = accountUsageQuerySchema.parse({ since: query.get("since") });
        const harnessOf = new Map(
          allAccounts(store, listHarnesses()).map((account) => [account.id, account.harness]),
        );
        const json = estimatedUsage(store.accountUsageSince(since), (row) => {
          const harness = harnessOf.get(row.accountId);
          return prices.estimate(row.model, harness === undefined ? [] : priceLists(harness), row);
        });
        return { status: 200, json };
      },
    },
    {
      method: "POST",
      path: "/agents/:id/resume-at",
      reply: async ({ param, body }) => {
        const agentId = param("id");
        if (store.getAgent(agentId) === undefined) throw new RecordNotFoundError("agent");
        const { at } = resumeAtRequestSchema.parse(await body());
        // A minute late, so the plan has surely reset.
        const wait = Math.min(LONGEST_WAIT_MS, Math.max(0, Date.parse(at) + 60_000 - Date.now()));
        clearTimeout(waits.get(agentId));
        // Held in memory only: closing the app drops the wait, and the agent stays stopped.
        const resume = () => {
          waits.delete(agentId);
          void messageAgent(
            team,
            agentId,
            "Your plan has reset. Continue where you stopped.",
          ).catch(() => {});
        };
        waits.set(agentId, setTimeout(resume, wait));
        return NO_CONTENT;
      },
    },
  ];
}
