import type {
  Audience,
  CatalogEntry,
  ConnectorAction,
  ConnectorAuth,
  ConnectorCatalog,
  ConnectorPermission,
  ConnectorSetup,
} from "@office-town/contract";
import { providerOf } from "@office-town/contract";
import { BadgeCheck, Check, ChevronDown, ChevronRight, Plug, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { api } from "../../api/client.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { Button } from "../../ui/Button.tsx";
import { OptionRows } from "../../ui/Choice.tsx";
import { dateText } from "../../ui/format.ts";
import page from "../../ui/Page.module.css";
import { Pill } from "../../ui/Pill.tsx";
import { SearchBox } from "../../ui/SearchBox.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { EVERYONE, givenToSomeone } from "../library/library.ts";
import { GUIDES } from "../updates/guides/all.ts";
import { ServiceLogo } from "../updates/PlaceTag.tsx";
import { openConnect } from "../updates/places.ts";
import { ActionGroups } from "./ActionGroups.tsx";
import { AppLogo } from "./AppLogo.tsx";
import styles from "./Connectors.module.css";
import { type AppGroup, CATEGORIES, isOffer, popularity, setUpThrough } from "./connectors.ts";
import { ProviderTags } from "./ProviderTags.tsx";
import { RenewAction } from "./RenewAction.tsx";
import {
  ConnectorSheet,
  Field,
  KeyFields,
  PermissionField,
  SheetClose,
  WhoField,
} from "./SheetParts.tsx";

interface AddAppsProps {
  keysAt: ConnectorCatalog["keys"];
  entries: CatalogEntry[];
  // Every app the user has; provider apps never set up, such as claude.ai's Gmail, are listed here
  // too and set up in the provider.
  groups: AppGroup[];
  // An app to open at once, by slug or name, such as one an agent asked for.
  app?: string;
  audience?: Audience;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Asked for just now, from Add app or a link, so the search takes the keys.
  focus: boolean;
}

// Not a kind of app agents use: the places the core sends updates to (D-130).
const UPDATES = "updates";
const SERVICE_LIST = Object.values(GUIDES);

interface OwnSetup {
  name: string;
  kind: "remote" | "local";
  url: string;
  command: string;
  args: string;
  auth: ConnectorAuth;
  // The header or variable a key fills.
  keyName: string;
}

const EMPTY: OwnSetup = {
  name: "",
  kind: "remote",
  url: "",
  command: "",
  args: "",
  auth: "none",
  keyName: "Authorization",
};

const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, 24) || "app";

// Arguments split on spaces, keeping quoted parts whole.
const argsOf = (text: string) =>
  [...text.matchAll(/"([^"]*)"|(\S+)/g)].map((match) => match[1] ?? match[2] ?? "");

function setupOf(own: OwnSetup): ConnectorSetup {
  const keyed = own.auth === "key" && own.keyName.trim() !== "";
  return {
    slug: slugOf(own.name),
    name: own.name.trim(),
    kind: own.kind,
    official: false,
    ...(own.kind === "remote"
      ? { url: own.url.trim() }
      : { command: own.command.trim(), args: argsOf(own.args) }),
    auth: own.auth,
    keys: keyed ? [{ name: own.keyName.trim(), label: "Key" }] : [],
  };
}

const errorText = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

const checkedOn = (date: string) => dateText(new Date(`${date}T00:00:00`), "dayMonth");

const findEntry = (entries: CatalogEntry[], app: string | undefined) => {
  const wanted = app?.trim().toLowerCase();
  return wanted === undefined
    ? undefined
    : entries.find(({ setup }) => setup.slug === wanted || setup.name.toLowerCase() === wanted);
};

// The address or command of an app not on the list, for technical users.
function OwnFields({ own, change }: { own: OwnSetup; change: (next: Partial<OwnSetup>) => void }) {
  return (
    <>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Name</span>
        <input
          className={page.input}
          value={own.name}
          placeholder="Blender"
          onChange={(event) => change({ name: event.target.value })}
        />
      </label>
      <Field label="Where it runs">
        <OptionRows
          name="own-kind"
          label="Where it runs"
          value={own.kind}
          options={[
            { value: "remote", title: "On the internet", description: "An address to connect to" },
            { value: "local", title: "On this computer", description: "A program the app starts" },
          ]}
          onChange={(kind) =>
            change({ kind, auth: "none", keyName: kind === "remote" ? "Authorization" : "" })
          }
        />
      </Field>
      {own.kind === "remote" ? (
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Address</span>
          <input
            className={page.input}
            value={own.url}
            placeholder="https://example.com/mcp"
            onChange={(event) => change({ url: event.target.value })}
          />
        </label>
      ) : (
        <>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Command</span>
            <input
              className={page.input}
              value={own.command}
              placeholder="uvx"
              onChange={(event) => change({ command: event.target.value })}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Arguments</span>
            <input
              className={page.input}
              value={own.args}
              placeholder="blender-mcp"
              onChange={(event) => change({ args: event.target.value })}
            />
          </label>
        </>
      )}
      <Field label="Signing in">
        <OptionRows
          name="own-auth"
          label="Signing in"
          value={own.auth}
          options={[
            { value: "none", title: "Nothing needed" },
            { value: "key", title: "A key" },
          ]}
          onChange={(auth) => change({ auth })}
        />
        {own.auth === "key" ? (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>
              {own.kind === "remote" ? "Header it goes in" : "Variable it goes in"}
            </span>
            <input
              className={page.input}
              value={own.keyName}
              onChange={(event) => change({ keyName: event.target.value })}
            />
          </label>
        ) : null}
      </Field>
    </>
  );
}

// How the user gets an app, in words: "Key, or sign in through Codex".
function waysIn(entry: CatalogEntry, nameOf: (harness: string) => string): string {
  const providers = [
    ...(entry.setup.kind === "claude" ? ["claude"] : []),
    ...entry.signIn.filter((provider) => provider !== entry.setup.kind),
  ].map(nameOf);
  const through = providers.length === 0 ? "" : `sign in through ${providers.join(" or ")}`;
  const own =
    entry.setup.kind === "local"
      ? "Runs on this computer"
      : entry.setup.kind === "remote"
        ? entry.setup.auth === "key"
          ? "Key"
          : "No sign-in"
        : "";
  if (own === "") return through.charAt(0).toUpperCase() + through.slice(1);
  return through === "" ? own : `${own}, or ${through}`;
}

// The ways a provider signs in to the app itself, which only its agents then use.
function ProviderWays({ entry, onDone }: { entry: CatalogEntry; onDone: () => void }) {
  const harnesses = useApp((state) => state.harnesses);
  const providers = [
    ...(entry.setup.kind === "claude" ? ["claude"] : []),
    ...entry.signIn.filter((provider) => provider !== entry.setup.kind),
  ].filter((provider) => harnesses.some(({ harness }) => harness === provider));
  if (providers.length === 0) return null;
  const shared = entry.setup.kind === "remote" || entry.setup.kind === "local";
  return (
    <Field label={shared ? "Or sign in through a provider" : "Sign in through"}>
      <div className={styles.ways}>
        {providers.map((provider) => {
          const name = harnesses.find(({ harness }) => harness === provider)?.name ?? provider;
          return (
            <Button
              key={provider}
              onClick={() =>
                setUpThrough(provider, entry.setup.slug).then(onDone, (failure: unknown) =>
                  showToast(errorText(failure)),
                )
              }
            >
              <ProviderTags tags={[provider]} named={false} />
              Set up in {name}
            </Button>
          );
        })}
      </div>
    </Field>
  );
}

// One app to pick, as a card in the grid.
function AppTile(props: {
  logo: ReactNode;
  name: string;
  description: string | undefined;
  line?: string;
  added?: boolean;
  onPick: () => void;
}) {
  return (
    <li>
      <button type="button" className={styles.appTile} onClick={props.onPick}>
        {props.logo}
        <span className={styles.tileText}>
          <span className={styles.tileName}>
            <span className={styles.connName}>{props.name}</span>
            {props.added === true ? (
              <Pill tone="ok">
                <Check size={12} aria-hidden />
                Connected
              </Pill>
            ) : null}
          </span>
          {props.description === undefined ? null : (
            <span className={styles.twoLines}>{props.description}</span>
          )}
          {props.line === undefined ? null : <span className={styles.sub}>{props.line}</span>}
        </span>
      </button>
    </li>
  );
}

// Add app, folded under the user's apps: the checked list to pick from in the page's width, and
// the picked app's setup in the side sheet every other connector opens in.
export function AddApps({
  keysAt,
  entries,
  groups,
  app,
  audience: asked,
  open,
  onOpenChange,
  focus,
}: AddAppsProps) {
  const harnesses = useApp((state) => state.harnesses);
  const wanted = app === "" ? undefined : app;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [entry, setEntry] = useState(() => findEntry(entries, wanted));
  const [advanced, setAdvanced] = useState(
    wanted !== undefined && findEntry(entries, wanted) === undefined,
  );
  const [own, setOwn] = useState<OwnSetup>({ ...EMPTY, name: wanted ?? "" });
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [audience, setAudience] = useState<Audience>(asked ?? EVERYONE);
  const [permission, setPermission] = useState<ConnectorPermission>("ask");
  const [tested, setTested] = useState<ConnectorAction[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [offer, setOffer] = useState<AppGroup>();

  const setup = entry !== undefined ? entry.setup : advanced ? setupOf(own) : undefined;
  const shared = setup !== undefined && (setup.kind === "remote" || setup.kind === "local");
  const keysGiven = (setup?.keys ?? []).every(({ name }) => (keys[name] ?? "").trim() !== "");
  const filled =
    setup !== undefined &&
    setup.name !== "" &&
    (setup.kind === "remote" ? (setup.url ?? "") !== "" : (setup.command ?? "") !== "");

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };
  const pick = (next: CatalogEntry | undefined) => {
    setEntry(next);
    setKeys({});
    setTested(undefined);
    setError(undefined);
  };
  // Back to the list, with the next app starting from a blank setup.
  const back = () => {
    pick(undefined);
    setAdvanced(false);
    setOwn(EMPTY);
    setAudience(EVERYONE);
    setPermission("ask");
  };
  const tryIt = () =>
    run(async () => {
      if (setup !== undefined) setTested(await api.testConnector({ setup, keys }));
    });
  const save = () =>
    run(async () => {
      if (setup === undefined) return;
      await api.addConnector({ setup, audience, permission, keys });
      showToast(`${setup.name} added`);
      back();
    });

  const nameOf = (harness: string) =>
    harnesses.find((known) => known.harness === harness)?.name ?? harness;
  // A provider app not set up yet, such as claude.ai's Gmail: signed in through that provider.
  const providerName = (group: AppGroup) => {
    const kind = group.routes[0]?.setup.kind;
    const provider = kind === undefined ? undefined : providerOf(kind);
    return provider === undefined ? "the provider" : nameOf(provider);
  };
  const offerRoute = offer?.routes[0];
  const words = query.trim().toLowerCase();
  const inCategory = (listed: CatalogEntry | undefined) =>
    category === "" || listed?.category === category;
  const services = SERVICE_LIST.filter(
    (one) => (category === "" || category === UPDATES) && one.label.toLowerCase().includes(words),
  );
  const offers = groups.filter((group) => group.routes.every(isOffer));
  const offered = offers.filter(
    (group) =>
      inCategory(group.entry) &&
      `${group.name} ${group.entry?.description ?? ""}`.toLowerCase().includes(words),
  );
  // An app the user already has opens its page.
  const added = new Map(
    groups
      .filter((group) => !group.routes.every(isOffer))
      .flatMap((group) =>
        group.entry === undefined ? [] : [[group.entry.setup.slug, group] as const],
      ),
  );
  const found = entries.filter(
    (candidate) =>
      !offers.some((group) => group.entry?.setup.slug === candidate.setup.slug) &&
      inCategory(candidate) &&
      `${candidate.setup.name} ${candidate.setup.maker ?? ""} ${candidate.description}`
        .toLowerCase()
        .includes(words),
  );
  // One grid: the apps already added first, so what is set up is seen first, then the best-known.
  const tiles: { slug: string; added: boolean; tile: ReactNode }[] = [
    ...offered.map((group) => ({
      slug: group.logo,
      added: false,
      tile: (
        <AppTile
          key={group.key}
          logo={<AppLogo app={group.logo} />}
          name={group.name}
          description={group.entry?.description}
          line={`Sign in through ${providerName(group)}`}
          onPick={() => setOffer(group)}
        />
      ),
    })),
    ...found.map((candidate) => {
      const [first] = added.get(candidate.setup.slug)?.routes ?? [];
      return {
        slug: candidate.setup.slug,
        added: first !== undefined,
        tile: (
          <AppTile
            key={candidate.setup.slug}
            logo={<AppLogo app={candidate.setup.slug} />}
            name={candidate.setup.name}
            description={candidate.description}
            line={waysIn(candidate, nameOf)}
            added={first !== undefined}
            onPick={() =>
              first === undefined
                ? pick(candidate)
                : navigate({ name: "connector", connectorId: first.id })
            }
          />
        ),
      };
    }),
    ...services.map((one) => ({
      slug: one.kind,
      added: false,
      tile: (
        <AppTile
          key={one.kind}
          logo={<ServiceLogo kind={one.kind} size="md" />}
          name={one.label}
          description="Results and alerts from your team."
          line="Updates"
          onPick={() => openConnect({ kind: one.kind })}
        />
      ),
    })),
  ].toSorted(
    (a, b) => Number(b.added) - Number(a.added) || popularity(a.slug) - popularity(b.slug),
  );

  const choosing = entry === undefined && !advanced;
  const total = entries.length + offers.length;
  return (
    <section className={styles.addFold} aria-labelledby="add-app-title">
      <button
        type="button"
        className={styles.addHead}
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        {open ? (
          <ChevronDown size={14} className={styles.caret} aria-hidden />
        ) : (
          <ChevronRight size={14} className={styles.caret} aria-hidden />
        )}
        <span className={styles.addIcon} aria-hidden>
          <Plus size={15} />
        </span>
        <span id="add-app-title" className={styles.foldTitle}>
          Add an app
        </span>
        <span className={styles.sub}>{total} apps checked by us, or add your own</span>
      </button>
      {!open ? null : (
        <div className={styles.addBody}>
          <div className={styles.addTools}>
            <SearchBox value={query} onChange={setQuery} label="Search apps" autoFocus={focus} />
            <fieldset className={styles.categories}>
              <legend className="visually-hidden">Kind of app</legend>
              {[
                { value: "", label: "All" },
                ...CATEGORIES,
                { value: UPDATES, label: "Updates" },
              ].map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  className={`${styles.toggleChip} ${category === value ? styles.toggleOn : ""}`}
                  aria-pressed={category === value}
                  onClick={() => setCategory(value)}
                >
                  {label}
                </button>
              ))}
            </fieldset>
          </div>
          <ul className={styles.appGrid} aria-label="Apps to add">
            {category === UPDATES ? null : (
              <AppTile
                logo={
                  <span className={`${styles.logo} ${styles.md}`} aria-hidden>
                    <Plug size={16} />
                  </span>
                }
                name="Add your own"
                description="An address on the internet, or a program on this computer."
                onPick={() => setAdvanced(true)}
              />
            )}
            {tiles.map(({ tile }) => tile)}
          </ul>
          {tiles.length === 0 ? <p className={styles.empty}>No app matches.</p> : null}
        </div>
      )}
      {choosing ? null : (
        <ConnectorSheet
          logo={
            entry === undefined ? (
              <span className={`${styles.logo} ${styles.md}`} aria-hidden>
                <Plug size={16} />
              </span>
            ) : (
              <AppLogo app={entry.setup.slug} />
            )
          }
          title={`Add ${setup?.name || "your own app"}`}
          by={
            entry === undefined ? (
              "Not on our checked list"
            ) : (
              <>
                <BadgeCheck size={13} aria-hidden />
                By {entry.setup.maker} · Checked {checkedOn(entry.checked)}
              </>
            )
          }
          onClose={back}
          foot={
            shared ? (
              <>
                <SheetClose>
                  <Button variant="ghost">Cancel</Button>
                </SheetClose>
                {tested === undefined ? (
                  <Button
                    variant="primary"
                    disabled={!filled || !keysGiven || busy}
                    onClick={() => void tryIt()}
                  >
                    {busy ? "Connecting" : "Connect"}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    disabled={!givenToSomeone(audience) || busy}
                    onClick={() => void save()}
                  >
                    Save
                  </Button>
                )}
              </>
            ) : (
              <SheetClose>
                <Button variant="ghost">Close</Button>
              </SheetClose>
            )
          }
        >
          {entry === undefined ? (
            <OwnFields own={own} change={(next) => setOwn({ ...own, ...next })} />
          ) : null}
          {shared && setup !== undefined ? (
            <>
              {setup.auth === "key" ? (
                <KeyFields keys={setup.keys} values={keys} onChange={setKeys} keysAt={keysAt} />
              ) : null}
              {setup.kind === "local" ? (
                <Field label="Runs on this computer">
                  <code className={styles.code}>
                    {[setup.command, ...(setup.args ?? [])].join(" ")}
                  </code>
                </Field>
              ) : null}
              {tested === undefined ? null : (
                <>
                  <p className={styles.tested}>
                    <Check size={14} aria-hidden />
                    Connected · works for <ProviderTags tags={["all"]} />
                  </p>
                  <Field label="What agents can do">
                    <ActionGroups actions={tested} />
                  </Field>
                  <PermissionField value={permission} onChange={setPermission} />
                  <WhoField audience={audience} onChange={setAudience} />
                </>
              )}
            </>
          ) : null}
          {entry === undefined ? null : <ProviderWays entry={entry} onDone={back} />}
          {error === undefined ? null : (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </ConnectorSheet>
      )}
      {offer === undefined || offerRoute === undefined ? null : (
        <ConnectorSheet
          logo={<AppLogo app={offer.logo} />}
          title={`Add ${offer.name}`}
          onClose={() => setOffer(undefined)}
          foot={
            <SheetClose>
              <Button variant="ghost">Close</Button>
            </SheetClose>
          }
        >
          {offer.entry === undefined ? null : (
            <p className={styles.note}>{offer.entry.description}</p>
          )}
          <Field label="Sign in through">
            <div className={styles.ways}>
              <RenewAction
                route={offerRoute}
                label={`Set up in ${providerName(offer)}`}
                onDone={() => setOffer(undefined)}
              />
            </div>
          </Field>
        </ConnectorSheet>
      )}
    </section>
  );
}
