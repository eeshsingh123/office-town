import type { EnvironmentSpec, HarnessCatalog } from "@office-town/contract";
import { describeHarness } from "@office-town/harness";

export type ReadCatalog = (
  harness: string,
  environment: EnvironmentSpec,
) => Promise<HarnessCatalog>;

// `known`: the list already read, without reading one, for checks that must not wait (D-92).
export type CachedCatalogs = ReadCatalog & {
  known: (harness: string, environment: EnvironmentSpec) => HarnessCatalog | undefined;
};

const keyOf = (harness: string, environment: EnvironmentSpec) =>
  `${harness}|${environment.kind === "wsl" ? `wsl:${environment.distro}` : "native"}`;

// Reading a catalog takes seconds, so each is read once per launch; a failed read is retried.
export function cachedCatalogs(readOne: ReadCatalog = describeHarness): CachedCatalogs {
  const catalogs = new Map<string, Promise<HarnessCatalog>>();
  const settled = new Map<string, HarnessCatalog>();
  const cached = (harness: string, environment: EnvironmentSpec) => {
    const key = keyOf(harness, environment);
    const known = catalogs.get(key);
    if (known !== undefined) return known;
    const reading = readOne(harness, environment);
    catalogs.set(key, reading);
    reading.then(
      (catalog) => settled.set(key, catalog),
      () => catalogs.delete(key),
    );
    return reading;
  };
  return Object.assign(cached, {
    known: (harness: string, environment: EnvironmentSpec) =>
      settled.get(keyOf(harness, environment)),
  });
}
