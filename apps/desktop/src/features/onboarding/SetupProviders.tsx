import type { Account, HarnessDescription } from "@office-town/contract";
import { ChevronDown, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useApp } from "../../store/app-store.ts";
import { Button } from "../../ui/Button.tsx";
import { OptionRows } from "../../ui/Choice.tsx";
import { InstallSheet } from "../providers/InstallSheet.tsx";
import { ProviderCard } from "../providers/ProviderCard.tsx";
import {
  checkHarnesses,
  defaultLogin,
  FREE_PROVIDER,
  isReady,
  useHarnessStatuses,
} from "../providers/providers.ts";
import { strongestFirst } from "../ready-made/models.ts";
import { AddAccountDialog } from "../usage/AddAccountDialog.tsx";
import styles from "./Setup.module.css";

type Sheet = { kind: "install"; harness: string } | { kind: "sign-in"; account: Account };

// What the user already pays for decides which provider to install.
const PAYS_FOR = [
  { value: "claude", title: "Claude", description: "Pro, Max, Team or Enterprise" },
  { value: "codex", title: "ChatGPT", description: "Plus, Pro, Business or Enterprise" },
  {
    value: FREE_PROVIDER,
    title: "Neither",
    description: "Start on free models, no account needed",
  },
];

// The ready ones to pick from, best first; with none ready, the one to install.
export function SetupProviders(props: {
  starting: string | undefined;
  onPick: (harness: string) => void;
}) {
  const harnesses = useApp((state) => state.harnesses);
  const accounts = useApp((state) => state.accounts);
  const statuses = useHarnessStatuses({ recheckOnFocus: true });
  const [sheet, setSheet] = useState<Sheet>();
  const [more, setMore] = useState(false);
  const [pays, setPays] = useState<string>();
  const signIn = (harness: string) => {
    const account = defaultLogin(accounts, harness);
    setSheet(account === undefined ? undefined : { kind: "sign-in", account });
  };
  const ready = harnesses
    .filter((known) => isReady(statuses?.[known.harness]))
    .toSorted((a, b) => strongestFirst(a.harness, b.harness));
  const others = harnesses.filter((known) => !ready.includes(known));
  const toInstall = ready.length === 0 ? others.find((known) => known.harness === pays) : undefined;
  const folded = others.filter((known) => known !== toInstall);
  const card = (description: HarnessDescription) => (
    <ProviderCard
      key={description.harness}
      description={description}
      status={statuses?.[description.harness]}
      brief
      {...(description.harness === FREE_PROVIDER ? { tag: "Free models" } : {})}
      pick={{
        checked: description.harness === props.starting,
        onPick: () => props.onPick(description.harness),
      }}
      onInstall={() => setSheet({ kind: "install", harness: description.harness })}
      onSignIn={() => signIn(description.harness)}
    />
  );
  if (statuses === undefined) {
    return (
      <p className={styles.lead} role="status">
        <LoaderCircle size={14} className="spin" aria-hidden /> Checking this computer
      </p>
    );
  }
  return (
    <div className={styles.section} aria-live="polite">
      {ready.length > 0 ? (
        <ul className={styles.apps} aria-label="Ready on this computer">
          {ready.map(card)}
        </ul>
      ) : (
        <>
          <h2 className={styles.sectionTitle}>Do you already pay for one of these?</h2>
          <OptionRows
            name="pays-for"
            label="Do you already pay for one of these?"
            value={pays}
            wide
            options={PAYS_FOR}
            onChange={setPays}
          />
          {toInstall === undefined ? null : <ul className={styles.apps}>{card(toInstall)}</ul>}
        </>
      )}
      {folded.length === 0 ? null : (
        <div className={styles.more}>
          <button
            type="button"
            className={styles.moreButton}
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            <ChevronDown size={15} className={more ? undefined : styles.closed} aria-hidden />
            {ready.length > 0 ? "Add another provider" : "All providers"} ({folded.length})
          </button>
          <Button
            variant="ghost"
            onClick={() => void checkHarnesses({ now: true }).catch(() => {})}
          >
            Check again
          </Button>
        </div>
      )}
      {more ? <ul className={styles.apps}>{folded.map(card)}</ul> : null}
      {sheet?.kind === "install" ? (
        <InstallSheet
          harness={sheet.harness}
          onSignIn={() => signIn(sheet.harness)}
          onClose={() => setSheet(undefined)}
        />
      ) : null}
      {sheet?.kind === "sign-in" ? (
        <AddAccountDialog again={sheet.account} onClose={() => setSheet(undefined)} />
      ) : null}
    </div>
  );
}
