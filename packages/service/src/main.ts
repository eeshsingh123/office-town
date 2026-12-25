import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { type CoreDamaged, type CoreReady, RESTART_EXIT_CODE } from "@office-town/contract";
import {
  addInstallFoldersToPath,
  canRecount,
  createSession,
  listHarnesses,
  readLoginShellEnvironment,
  recountUsage,
  stopQueries,
} from "@office-town/harness";
import { openSecrets } from "./connectors/secrets.ts";
import { startCore } from "./core.ts";
import { defaultDataFolder } from "./data-folder.ts";
import { followRecounts } from "./registry/recount.ts";
import { safely } from "./safely.ts";
import { newestGood, recoverStore } from "./store/backups.ts";
import { openStore } from "./store/sqlite-store.ts";
import { type Store, StoreDamagedError } from "./store/store.ts";
import { cachedCatalogs } from "./team/catalogs.ts";

const { values } = parseArgs({
  options: {
    "data-folder": { type: "string" },
    port: { type: "string", default: "0" },
    "stop-when-stdin-closes": { type: "boolean", default: false },
    // The user's choice for a damaged history: "newest" good copy, or "empty".
    recover: { type: "string" },
    // Test runs only: a lower size for Efficient mode's handover, so a live run stays short.
    "hand-over-at": { type: "string" },
    // Test runs only, like --hand-over-at: seconds of quiet before an idle agent is stopped.
    "idle-after": { type: "string" },
  },
});

const CLOSE_WITHIN_MS = 5_000;

// A damaged history is the user's to decide about, so the app is told what there is to restore.
async function openOrExplain(): Promise<Store> {
  const { recover } = values;
  try {
    if (recover === "newest" || recover === "empty") await recoverStore(dataFolder, recover);
    return openStore(dataFolder);
  } catch (error) {
    if (!(error instanceof StoreDamagedError)) throw error;
    console.error(error);
    const copyAt = (await newestGood(dataFolder))?.createdAt;
    const damaged: CoreDamaged = { damaged: copyAt === undefined ? {} : { copyAt } };
    process.stdout.write(`${JSON.stringify(damaged)}\n`, () => process.exit(1));
    return new Promise(() => {});
  }
}

// Agents must not inherit Electron's Node mode, or an Electron app they start would run as plain Node.
delete process.env.ELECTRON_RUN_AS_NODE;
// Only the installed app runs the core as built JS; anything run from the sources is development.
const development = import.meta.filename.endsWith(".ts");
if (!development) await readLoginShellEnvironment();
addInstallFoldersToPath();

const handOverAt =
  values["hand-over-at"] === undefined ? undefined : Number(values["hand-over-at"]);
if (handOverAt !== undefined && !(Number.isInteger(handOverAt) && handOverAt > 0)) {
  throw new Error(`--hand-over-at must be a number of tokens, got "${values["hand-over-at"]}".`);
}
const idleAfter = values["idle-after"] === undefined ? undefined : Number(values["idle-after"]);
if (idleAfter !== undefined && !(Number.isInteger(idleAfter) && idleAfter > 0)) {
  throw new Error(`--idle-after must be a number of seconds, got "${values["idle-after"]}".`);
}
const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error(`--port must be a port number, got "${values.port}".`);
}

const dataFolder = values["data-folder"] ?? defaultDataFolder(development);
const store = await openOrExplain();
const readCatalog = cachedCatalogs();
const token = randomBytes(32).toString("base64url");
const core = await startCore({
  store,
  dataFolder,
  secrets: openSecrets(dataFolder),
  createSession,
  readCatalog,
  token,
  port,
  restart: () => void restart(),
  ...(handOverAt === undefined ? {} : { handOverAt }),
  ...(idleAfter === undefined ? {} : { idleAfterMs: idleAfter * 1000 }),
});
void safely("Could not follow what agents really used.", () =>
  followRecounts(
    core.team.registry,
    store,
    listHarnesses()
      .map((one) => one.harness)
      .filter(canRecount),
    ({ options, harnessSessionId }) =>
      harnessSessionId === undefined
        ? Promise.resolve(undefined)
        : recountUsage(
            options.harness,
            options.environment,
            options.accountFolder,
            harnessSessionId,
          ),
  ),
);
// Claude apps connected on claude.ai since the last run show up without a click.
void safely("Could not read the providers' apps.", () => core.connectors.providerApps.refresh());
// Each provider's status and models, ready before a page asks; the reads take their turn with the
// other CLI queries (D-92).
void safely("Could not check the providers.", () => core.statuses.checkAll());
// Offline, the copy from the last run prices the usage estimate.
void safely("Could not read API prices.", () => core.prices.load(dataFolder));
// What the hourly prunes free goes back to the disk while the app stays open for days.
const freeSpace = setInterval(
  () => void safely("Could not return free space to the disk.", () => store.returnFreeSpace()),
  60 * 60_000,
);
freeSpace.unref();
const ready: CoreReady = { url: core.server.url, token };
// Stdout carries only this line, for whoever started the core; logs go to stderr.
process.stdout.write(`${JSON.stringify(ready)}\n`);

let closed: Promise<void> | undefined;
async function close(): Promise<void> {
  clearInterval(freeSpace);
  stopQueries();
  await core.close();
}
// Ends as soon as it has closed, so nothing still on its way finds the store gone.
async function shutdown(exitCode = 0): Promise<void> {
  closed ??= close();
  await safely("Could not close.", () => closed);
  process.exit(exitCode);
}
// What broke is unknown after an error nobody caught, so the core records its agents as cut off
// and ends; the app starts it again (electron/main.ts, onCrash).
async function endAfter(error: unknown): Promise<void> {
  console.error("The core has to restart after an error nobody caught.", error);
  setTimeout(() => process.exit(1), CLOSE_WITHIN_MS);
  await shutdown(1);
}
// The reply that asked for it goes out first.
async function restart(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 200));
  await shutdown(RESTART_EXIT_CODE);
}
process.on("uncaughtException", (error) => void endAfter(error));
process.on("SIGTERM", () => void shutdown());
// Ctrl+C in a Windows console reaches the core as well; a core with a parent stops when it says so.
process.on("SIGINT", values["stop-when-stdin-closes"] ? () => undefined : () => void shutdown());
// Windows cannot send a child SIGTERM, and a closed pipe also stops the core when the app crashes.
if (values["stop-when-stdin-closes"]) {
  process.stdin.on("close", () => void shutdown());
  process.stdin.resume();
}
