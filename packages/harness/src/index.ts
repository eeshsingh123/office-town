import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  type AccountStatus,
  type EnvironmentSpec,
  environmentSpecSchema,
  type HarnessCatalog,
  type HarnessDescription,
  type HarnessStatus,
  type SessionOptions,
  sessionOptionsSchema,
  type TokenUsage,
  type UsageLimit,
  type VendorApp,
} from "@office-town/contract";
import type { Adapter, LaunchExtras } from "./adapter.ts";
import { adapters, findAdapter } from "./adapters/registry.ts";
import { readCatalog } from "./catalog.ts";
import { type CommandResult, runIn } from "./command.ts";
import type { Environment } from "./environment/environment.ts";
import { readKeychainSecret } from "./environment/keychain.ts";
import { NativeEnvironment } from "./environment/native.ts";
import { listDistros, WslEnvironment } from "./environment/wsl.ts";
import { installerHere } from "./install.ts";
import { runProcess } from "./process-runner.ts";
import { runQuery } from "./query.ts";
import { HarnessSession, type Session } from "./session.ts";
import { readSignInPage, readVendorApps } from "./vendor-apps.ts";
import { forgetVersion, installedAdapter, readVersion, rememberVersion } from "./versions.ts";

export type { LaunchExtras, ToolServer } from "./adapter.ts";
export { UnknownHarnessError } from "./adapters/registry.ts";
export { CatalogError } from "./catalog.ts";
export type { CommandResult } from "./command.ts";
export { BinaryNotFoundError } from "./environment/find-binary.ts";
export { readLoginShellEnvironment } from "./environment/login-shell.ts";
export {
  addInstallFoldersToPath,
  type InstallExit,
  type RunningInstall,
  startHarnessInstall,
} from "./install.ts";
export { stopQueries } from "./query.ts";
export {
  type CoreReport,
  type HarnessLine,
  type LineListener,
  type Session,
  type SessionListener,
  SessionStateError,
} from "./session.ts";
export { VendorAppsError } from "./vendor-apps.ts";

function environmentFor(environment: EnvironmentSpec): Environment {
  switch (environment.kind) {
    case "native":
      return new NativeEnvironment();
    case "wsl":
      return new WslEnvironment(environment.distro);
  }
}

export function createSession(input: SessionOptions, extras: LaunchExtras = {}): Session {
  const options = sessionOptionsSchema.parse(input);
  return new HarnessSession(
    options,
    findAdapter(options.harness),
    environmentFor(options.environment),
    extras,
  );
}

function signInOf({ accounts }: Adapter): HarnessDescription["signIn"] {
  if (accounts?.login !== undefined) return "browser";
  return accounts?.keyLogin === undefined ? "none" : "key";
}

export function listHarnesses(): HarnessDescription[] {
  return adapters.map((adapter) => {
    const { harness, name, maker, summary, needs, capabilities, isolationNote, usagePage } =
      adapter;
    return {
      harness,
      name,
      maker,
      summary,
      needs,
      capabilities,
      ...(isolationNote === undefined ? {} : { isolationNote }),
      ...(usagePage === undefined ? {} : { usagePage }),
      signIn: signInOf(adapter),
      manyAccounts: adapter.accounts !== undefined,
    };
  });
}

export async function listEnvironments(): Promise<EnvironmentSpec[]> {
  const distros = await listDistros();
  return [{ kind: "native" }, ...distros.map((distro) => ({ kind: "wsl" as const, distro }))];
}

export async function describeHarness(
  harness: string,
  input: EnvironmentSpec,
): Promise<HarnessCatalog> {
  const spec = environmentSpecSchema.parse(input);
  const environment = environmentFor(spec);
  const adapter = await installedAdapter(findAdapter(harness), spec, environment);
  return readCatalog(adapter, environment).catch((error: unknown) => {
    forgetVersion(harness, spec);
    throw error;
  });
}

export function runCommand(
  spec: EnvironmentSpec,
  command: { binary: string; args: string[]; cwd?: string },
): Promise<CommandResult> {
  return runIn(environmentFor(environmentSpecSchema.parse(spec)), command);
}

// The models.dev providers for a harness's models; none where each model id names its provider.
export function priceLists(harness: string): string[] {
  return findAdapter(harness).priceLists ?? [];
}

export function canRecount(harness: string): boolean {
  return findAdapter(harness).recount !== undefined;
}

// What a conversation and its sub-agents really used, from the harness's own records; undefined
// where the harness keeps none or they cannot be read.
export async function recountUsage(
  harness: string,
  spec: EnvironmentSpec,
  accountFolder: string | undefined,
  conversationId: string,
): Promise<TokenUsage | undefined> {
  const environment = environmentFor(environmentSpecSchema.parse(spec));
  const { recount, accounts } = await installedAdapter(findAdapter(harness), spec, environment);
  if (recount === undefined) return undefined;
  const env =
    accountFolder === undefined || accounts === undefined
      ? {}
      : accounts.env(environment.toEnvironmentPath(accountFolder));
  const total = { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
  const queue = [conversationId];
  const seen = new Set<string>();
  // A cap, in case sub-agents ever name each other.
  for (let id = queue.shift(); id !== undefined && seen.size < 50; id = queue.shift()) {
    if (seen.has(id)) continue;
    seen.add(id);
    const command = recount.command(id);
    const result = await runIn(environment, { ...command, env: { ...command.env, ...env } });
    if (result.code !== 0) {
      forgetVersion(harness, spec);
      return undefined;
    }
    const { usage, children } = recount.parse(result.stdout);
    total.inputTokens += usage.inputTokens;
    total.outputTokens += usage.outputTokens;
    total.cachedInputTokens += usage.cachedInputTokens ?? 0;
    queue.push(...children);
  }
  return total;
}

// Such as /mnt/c/work for C:\work in WSL.
export function environmentPath(spec: EnvironmentSpec, hostPath: string): string {
  return environmentFor(spec).toEnvironmentPath(hostPath);
}

// Such as C:\work for /mnt/c/work in WSL.
export function hostPath(spec: EnvironmentSpec, environmentPath: string): string {
  return environmentFor(spec).toHostPath(environmentPath);
}

// An account's sign-in, run where its agents run; `code` passes on the code a sign-in page shows.
export interface AccountSignIn {
  exited: Promise<number | null>;
  sendCode(code: string): void;
  stop(): Promise<void>;
}

// Undefined where the harness signs in some other way, such as OpenCode with a key.
export async function startAccountSignIn(
  harness: string,
  spec: EnvironmentSpec,
  // Unset signs in the CLI's own default login.
  folder: string | undefined,
  onLine: (line: string) => void,
): Promise<AccountSignIn | undefined> {
  const environment = environmentFor(environmentSpecSchema.parse(spec));
  const { accounts } = await installedAdapter(findAdapter(harness), spec, environment);
  if (accounts?.login === undefined) return undefined;
  const exited = Promise.withResolvers<number | null>();
  const running = await runProcess(
    environment,
    {
      ...accounts.login,
      env: {
        ...accounts.login.env,
        ...(folder === undefined ? {} : accounts.env(environment.toEnvironmentPath(folder))),
      },
    },
    { onLine, onExit: (exit) => exited.resolve(exit.code) },
  );
  return {
    exited: exited.promise,
    sendCode: (code) => running.writeLine(code),
    stop: () => running.killTree(),
  };
}

// Hands a key to the harness's own sign-in, which saves it (D-6); true once it says it is done.
export async function saveAccountKey(
  harness: string,
  spec: EnvironmentSpec,
  folder: string,
  provider: string,
  key: string,
): Promise<boolean> {
  const environment = environmentFor(environmentSpecSchema.parse(spec));
  const { accounts } = await installedAdapter(findAdapter(harness), spec, environment);
  if (accounts?.keyLogin === undefined) return false;
  const { command, input, replaces } = accounts.keyLogin(provider);
  const env = accounts.env(environment.toEnvironmentPath(folder));
  // Fails when there is no earlier key, which is fine.
  if (replaces !== undefined) {
    await runIn(environment, { ...replaces, env: { ...replaces.env, ...env } });
  }
  const exited = Promise.withResolvers<number | null>();
  const running = await runProcess(
    environment,
    { ...command, env: { ...command.env, ...env } },
    { onLine: () => {}, onExit: (exit) => exited.resolve(exit.code) },
  );
  running.writeLine(input(key));
  running.closeInput();
  const timer = setTimeout(() => void running.killTree(), 30_000);
  const code = await exited.promise;
  clearTimeout(timer);
  if (code !== 0) forgetVersion(harness, spec);
  return code === 0;
}

// Whether the harness connects apps of its own for a login, such as Claude apps (D-68).
export function hasVendorApps(harness: string): boolean {
  return findAdapter(harness).vendorApps !== undefined;
}

function loginEnv(harness: string, environment: Environment, folder: string | undefined) {
  const { accounts } = findAdapter(harness);
  if (folder === undefined || accounts === undefined) return {};
  return accounts.env(environment.toEnvironmentPath(folder));
}

// A login's apps once they have connected, or as far as they got in 20 seconds, and whether the
// installed release's asks before their calls say what each call sends.
export async function listVendorApps(
  harness: string,
  spec: EnvironmentSpec,
  folder: string | undefined,
  signal?: AbortSignal,
): Promise<{ apps: VendorApp[]; asksShowInput: boolean }> {
  const environment = environmentFor(environmentSpecSchema.parse(spec));
  const adapter = await installedAdapter(findAdapter(harness), spec, environment);
  const apps = await readVendorApps(adapter, environment, loginEnv(harness, environment, folder), {
    settled: true,
    timeoutMs: 20_000,
    ...(signal === undefined ? {} : { signal }),
  });
  return { apps, asksShowInput: adapter.vendorApps?.asksWithoutInput !== true };
}

// The vendor's page where the user signs one app in; the harness keeps the sign-in.
export function vendorAppSignInPage(
  harness: string,
  spec: EnvironmentSpec,
  folder: string | undefined,
  app: string,
): Promise<string> {
  const adapter = findAdapter(harness);
  const support = adapter.vendorApps;
  if (support?.signIn === undefined || support.signInPage === undefined) {
    throw new Error(`sign in again in ${adapter.name}`);
  }
  const environment = environmentFor(environmentSpecSchema.parse(spec));
  const command = support.signIn(app);
  return readSignInPage(
    environment,
    { ...command, env: { ...command.env, ...loginEnv(harness, environment, folder) } },
    support.signInPage,
  );
}

// Adds an app the login does not have yet and answers the vendor's page to sign it in (D-96).
export async function vendorAppSetUpPage(
  harness: string,
  spec: EnvironmentSpec,
  folder: string | undefined,
  app: string,
): Promise<string> {
  const adapter = findAdapter(harness);
  const setUp = adapter.vendorApps?.setUp;
  if (setUp === undefined) throw new Error(`set it up in ${adapter.name}`);
  const environment = environmentFor(environmentSpecSchema.parse(spec));
  const page = await runQuery(environment, setUp(app), {
    env: loginEnv(harness, environment, folder),
    timeoutMs: STATUS_TIMEOUT_MS,
  });
  if (page === undefined) throw new Error("It did not answer in time.");
  return page;
}

// Where an account's sign-in is saved inside its folder, for a harness that keeps accounts apart.
export function accountCredentials(harness: string): string | undefined {
  return findAdapter(harness).accounts?.credentials;
}

// Whether the CLI is where agents run and signed in, with how to install it if not. The app runs
// an installer on this computer only (D-75).
export async function readHarnessStatus(
  harness: string,
  spec: EnvironmentSpec = { kind: "native" },
): Promise<HarnessStatus> {
  const { install, forVersion } = findAdapter(harness);
  const native = spec.kind === "native";
  const environment = environmentFor(environmentSpecSchema.parse(spec));
  const reading = readVersion(environment, install).then((version) => {
    rememberVersion(harness, spec, version);
    return version;
  });
  const readSignIn = () => readAccountStatus(harness, spec, undefined).catch(() => undefined);
  // Asked together: the first two each start the CLI, which takes most of a second. Where the
  // version picks the command, the sign-in waits for it instead of reading the version again.
  const [version, signIn, installer] = await Promise.all([
    reading,
    forVersion === undefined
      ? readSignIn()
      : reading.then((version) => (version === undefined ? undefined : readSignIn())),
    native ? installerHere(install) : Promise.resolve({ found: undefined, missing: undefined }),
  ]);
  const installed = version !== undefined;
  const status = installed ? signIn : undefined;
  return {
    harness,
    installed,
    ...(version ? { version } : {}),
    canInstall: installer.found !== undefined,
    ...(installer.found === undefined ? {} : { installWith: installer.found.needs }),
    ...(installer.missing === undefined ? {} : { installNeeds: installer.missing }),
    ...(status === undefined ? {} : { signedIn: status.signedIn }),
    ...(install === undefined
      ? {}
      : {
          installCommand: native && process.platform === "win32" ? install.windows : install.unix,
          installPage: install.page,
        }),
  };
}

const STATUS_TIMEOUT_MS = 30_000;

// Who is signed in on an account; undefined where the harness cannot say.
export async function readAccountStatus(
  harness: string,
  spec: EnvironmentSpec,
  folder: string | undefined,
): Promise<AccountStatus | undefined> {
  const adapter = findAdapter(harness);
  if (adapter.accounts?.status === undefined) return undefined;
  const environment = environmentFor(environmentSpecSchema.parse(spec));
  const { accounts } = await installedAdapter(adapter, spec, environment);
  if (accounts?.status === undefined) return undefined;
  return runQuery(environment, accounts.status, {
    env: loginEnv(harness, environment, folder),
    timeoutMs: STATUS_TIMEOUT_MS,
  });
}

// The plan usage as the vendor has it now, for a harness that can say; undefined otherwise.
// `keychain` lets it read a Mac's Keychain, which may ask the user first.
export async function readAccountLimits(
  harness: string,
  spec: EnvironmentSpec,
  folder: string | undefined,
  { keychain = false }: { keychain?: boolean } = {},
): Promise<UsageLimit[] | undefined> {
  const { accounts } = findAdapter(harness);
  const environment = environmentSpecSchema.parse(spec);
  if (accounts?.limits !== undefined) {
    const where = environmentFor(environment);
    return runQuery(where, accounts.limits, {
      env: loginEnv(harness, where, folder),
      timeoutMs: STATUS_TIMEOUT_MS,
    }).catch(() => undefined);
  }
  if (accounts?.readLimits === undefined || accounts.credentials === undefined) return undefined;
  const { credentials, home, keychainService } = accounts;
  let text: string | undefined;
  if (folder !== undefined) {
    // An added account's folder is in the data folder, on this machine.
    text = await readFile(join(folder, credentials), "utf8").catch(() => undefined);
  } else if (home === undefined) {
    return undefined;
  } else if (environment.kind === "native") {
    text = await readFile(join(homedir(), home, credentials), "utf8").catch(() => undefined);
  } else {
    const path = `"$HOME"/${home}/${credentials}`;
    const result = await runIn(environmentFor(environment), {
      binary: "sh",
      args: ["-c", `cat ${path}`],
    }).catch(() => undefined);
    text = result?.code === 0 ? result.stdout : undefined;
  }
  // On a Mac the CLI keeps the sign-in in the Keychain unless the Keychain refused it. macOS may
  // ask the user before each read, so only a read the user asked for goes there (D-117).
  if (
    text === undefined &&
    keychain &&
    environment.kind === "native" &&
    keychainService !== undefined
  ) {
    text = await readKeychainSecret(keychainService(folder));
  }
  return text === undefined ? undefined : accounts.readLimits(text).catch(() => undefined);
}
