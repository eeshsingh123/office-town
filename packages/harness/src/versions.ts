import type { EnvironmentSpec } from "@office-town/contract";
import type { Adapter, HarnessCommand } from "./adapter.ts";
import { runIn } from "./command.ts";
import type { Environment } from "./environment/environment.ts";
import { inQueryTurn } from "./query.ts";

// Such as "1.4.13" from "Muse Code 1.4.13 (1.4.13-R6996.1)" or "2026.10.22-27dcf5f".
const VERSION = /\d+(?:\.\d+)+(?:-[\w.]+)?/;

// One stuck CLI would otherwise hold up every start, stop and status check behind it.
const ANSWERS_WITHIN_MS = 15_000;

// The CLI's version, or undefined when it is not installed here or does not answer. Read in a query turn, except
// for a session starting, which never waits (D-92).
export async function readVersion(
  environment: Environment,
  install: Adapter["install"],
  queued = true,
): Promise<string | undefined> {
  if (install === undefined) return "";
  const ask = async (command: HarnessCommand) => {
    const read = () => runIn(environment, command, ANSWERS_WITHIN_MS);
    const result = await (queued ? inQueryTurn(read) : read()).catch(() => undefined);
    return result?.code === 0 ? (VERSION.exec(result.stdout)?.[0] ?? "") : undefined;
  };
  const version = await ask(install.version);
  const tooOld =
    install.fromMajor !== undefined && !(Number.parseInt(version ?? "", 10) >= install.fromMajor);
  if (version !== undefined && !tooOld) return version;
  return install.former === undefined ? undefined : ask(install.former);
}

// The version found where each CLI runs, kept from every status read so the commands that differ
// between its major releases pick the right ones without asking again (D-97).
const found = new Map<string, string>();

const keyOf = (harness: string, spec: EnvironmentSpec) =>
  spec.kind === "native" ? harness : `${harness} wsl:${spec.distro}`;

export function rememberVersion(
  harness: string,
  spec: EnvironmentSpec,
  version: string | undefined,
): void {
  if (version === undefined) found.delete(keyOf(harness, spec));
  else found.set(keyOf(harness, spec), version);
}

// A command that failed may have met a CLI upgraded since, so the next one reads it again.
export function forgetVersion(harness: string, spec: EnvironmentSpec): void {
  found.delete(keyOf(harness, spec));
}

// The adapter for the version installed where it runs; the adapter itself when its releases
// do not differ, or when it is not installed there.
export async function installedAdapter(
  adapter: Adapter,
  spec: EnvironmentSpec,
  environment: Environment,
  queued = true,
): Promise<Adapter> {
  if (adapter.forVersion === undefined) return adapter;
  const key = keyOf(adapter.harness, spec);
  let version = found.get(key);
  if (version === undefined) {
    version = await readVersion(environment, adapter.install, queued);
    rememberVersion(adapter.harness, spec, version);
  }
  return version === undefined ? adapter : adapter.forVersion(version);
}
