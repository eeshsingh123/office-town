import type { HarnessDescription } from "@office-town/contract";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { api } from "../../api/client.ts";
import { useApp } from "../../store/app-store.ts";
import { clearDrafts, useDraft } from "../../store/drafts.ts";
import { loadWorkspaces } from "../../store/workspaces.ts";
import appIcon from "../../ui/app-icon.svg";
import { Button } from "../../ui/Button.tsx";
import { OptionRows } from "../../ui/Choice.tsx";
import form from "../../ui/Form.module.css";
import { LATEST } from "../help/whats-new.ts";
import { DEFAULT_CHOICES, loadRemembered, remember } from "../new-task/choices.ts";
import { SOLO } from "../new-task/targets.ts";
import { FREE_PROVIDER, isReady, useHarnessStatuses } from "../providers/providers.ts";
import { strongestFirst } from "../ready-made/models.ts";
import { foldForNewUser } from "../sidebar/sidebar-state.ts";
import { openStarter, StarterRows } from "../starters/StarterList.tsx";
import { PURPOSES, type Purpose, type Starter, startersFor } from "../starters/starters.ts";
import { useYou } from "../you/you.ts";
import { saveOnboarding } from "./onboarding.ts";
import styles from "./Setup.module.css";
import { SetupProviders } from "./SetupProviders.tsx";
import { findTutorialModel } from "./tutorial-model.ts";
import { WelcomePicture } from "./WelcomePicture.tsx";

const STEPS = ["Welcome", "About you", "Your AI", "First job"];

// Where the user is in setup outlives a restart, as signing in to a provider can need one.
const DRAFT = "setup";

const EXAMPLES: Record<Purpose, string> = {
  software: "Review changes, fix bugs, explain a project",
  business: "Write documents, compare options, read through files",
  exploring: "Answer questions, plan trips, tidy folders",
};

// The provider setup starts with: the user's pick, else the best one signed in, the free one last.
function startingProvider(
  ready: HarnessDescription[],
  picked: string | undefined,
): HarnessDescription | undefined {
  return (
    ready.find((known) => known.harness === picked) ??
    ready.toSorted((a, b) => strongestFirst(a.harness, b.harness))[0]
  );
}

// New tasks go to the picked provider, each in a new folder (Scratch), on Auto unless the user
// picked Manual before (D-57). OpenCode starts on its free model.
async function saveDefaults(harness: string | undefined): Promise<void> {
  if (harness === undefined) return;
  if (useApp.getState().workspaces === undefined) await loadWorkspaces();
  const { workspaces = [] } = useApp.getState();
  const scratch = workspaces.find((workspace) => workspace.kind === "scratch");
  const saved = loadRemembered().byHarness[harness] ?? DEFAULT_CHOICES;
  const free =
    harness === FREE_PROVIDER && saved.model === undefined
      ? (await findTutorialModel(harness))?.settings.model
      : undefined;
  remember({
    harness,
    choices: free === undefined ? saved : { ...saved, model: free },
    target: SOLO,
    workspaceId: scratch?.id,
  });
}

function Head({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.head}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.lead}>{children}</p>
    </div>
  );
}

// First run, one question a screen: who the user is, what AI they have, and a first real job.
export function SetupView() {
  const you = useYou();
  const [step, setStep] = useDraft(`${DRAFT}.step`, 0);
  const [name, setName] = useDraft(`${DRAFT}.name`, you.name);
  const [purpose, setPurpose] = useDraft<Purpose | undefined>(
    `${DRAFT}.purpose`,
    useApp.getState().onboarding?.purpose,
  );
  const [picked, setPicked] = useDraft<string | undefined>(`${DRAFT}.provider`, undefined);
  const harnesses = useApp((state) => state.harnesses);
  const statuses = useHarnessStatuses();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const page = useRef<HTMLElement>(null);

  // A draft from a longer setup can hold a step that no longer exists.
  const shown = Math.min(step, STEPS.length - 1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each step opens at its top
  useEffect(() => {
    page.current?.scrollTo({ top: 0 });
  }, [shown]);

  const ready = harnesses.filter((known) => isReady(statuses?.[known.harness]));
  const starting = startingProvider(ready, picked);

  const finish = async (starter?: Starter) => {
    setError(undefined);
    setBusy(true);
    const harness = starting?.harness ?? loadRemembered().harness ?? harnesses[0]?.harness;
    try {
      await saveDefaults(harness);
      if (name.trim() !== you.name) {
        useApp.setState({ you: await api.saveYou({ ...you, name: name.trim() }) });
      }
      await saveOnboarding({
        setupDone: true,
        ...(purpose === undefined ? {} : { purpose }),
        whatsNewSeen: LATEST,
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
      return;
    }
    clearDrafts(DRAFT);
    foldForNewUser();
    if (starter !== undefined) openStarter(starter);
  };

  const next = () => setStep(shown + 1);
  return (
    <main ref={page} className={styles.page}>
      <div
        className={styles.progress}
        role="img"
        aria-label={`Step ${shown + 1} of ${STEPS.length}: ${STEPS[shown]}`}
      >
        {STEPS.map((label, index) => (
          <i key={label} data-reached={index <= shown} />
        ))}
      </div>
      <form
        key={shown}
        className={styles.column}
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        {shown === 0 ? (
          <>
            <div className={styles.head}>
              <img className={styles.brand} src={appIcon} alt="" />
              <h1 className={styles.title}>Welcome to Office Town</h1>
              <p className={styles.lead}>
                Describe a job. A team of AI agents plans it, does it and brings you the result.
              </p>
            </div>
            <WelcomePicture />
          </>
        ) : null}
        {shown === 1 ? (
          <>
            <Head title="About you">
              Your agents call you by name, and the first jobs match what you do.
            </Head>
            <label className={form.field}>
              <span className={form.label}>What should we call you?</span>
              <input
                className={form.input}
                value={name}
                placeholder="Your name"
                autoComplete="given-name"
                // biome-ignore lint/a11y/noAutofocus: the first thing this screen asks
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div className={styles.section}>
              <h2 className={styles.sectionTitle}>What will you use it for most?</h2>
              <OptionRows
                name="purpose"
                label="What will you use it for most?"
                value={purpose}
                options={PURPOSES.map(({ value, label }) => ({
                  value,
                  title: label,
                  description: EXAMPLES[value],
                }))}
                onChange={setPurpose}
              />
            </div>
          </>
        ) : null}
        {shown === 2 ? (
          <>
            <Head title={ready.length > 0 ? "Choose your AI" : "Connect your AI"}>
              {ready.length > 0
                ? "These are ready on this computer. Pick the one to start with; a team can use several."
                : "Your agents run on an AI app on this computer, with your own account."}
            </Head>
            <SetupProviders starting={starting?.harness} onPick={setPicked} />
          </>
        ) : null}
        {shown === 3 ? (
          <>
            <Head
              title={name.trim() === "" ? "Pick a first job" : `Pick a first job, ${name.trim()}`}
            >
              It opens ready to go. You can change every word before it starts.
            </Head>
            <StarterRows
              starters={startersFor(purpose ?? "exploring")}
              onPick={(starter) => void finish(starter)}
            />
          </>
        ) : null}
        {error === undefined ? null : (
          <p className={form.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          {shown === 0 ? (
            <Button variant="ghost" disabled={busy} onClick={() => void finish()}>
              Skip setup
            </Button>
          ) : (
            <Button variant="ghost" disabled={busy} onClick={() => setStep(shown - 1)}>
              Back
            </Button>
          )}
          <span className={styles.end}>
            {shown === 2 && statuses !== undefined && starting === undefined ? (
              <>
                <span className={styles.hint}>Tasks can't start until one is ready.</span>
                <Button onClick={next}>Do this later</Button>
              </>
            ) : shown === 3 ? (
              <Button busy={busy} onClick={() => void finish()}>
                Go to Home
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                disabled={shown === 2 && starting === undefined}
              >
                {shown === 0 ? "Get started" : "Continue"}
              </Button>
            )}
          </span>
        </div>
      </form>
    </main>
  );
}
