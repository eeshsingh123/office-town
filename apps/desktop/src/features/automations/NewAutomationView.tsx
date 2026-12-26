import {
  type AutomationDraft,
  type AutomationRecord,
  type AutomationRequest,
  type AutomationRules,
  type AutomationSuggestion,
  type AutomationTask,
  appKeyOf,
  automationRulesSchema,
  type LibraryItem,
} from "@office-town/contract";
import { Play, Sparkles } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { api } from "../../api/client.ts";
import { shell } from "../../shell.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import {
  keepAutomation,
  useAutomation,
  useAutomationSuggestions,
  useAutomations,
} from "../../store/automations.ts";
import { clearDrafts, readDraft, useDraft, useHasDraft, writeDraft } from "../../store/drafts.ts";
import { defaultWorkspace, useWorkspaces } from "../../store/workspaces.ts";
import { Button } from "../../ui/Button.tsx";
import { ConfirmDialog } from "../../ui/ConfirmDialog.tsx";
import { Crumbs } from "../../ui/Crumbs.tsx";
import { DraftNote } from "../../ui/DraftNote.tsx";
import form from "../../ui/Form.module.css";
import { Notice } from "../../ui/Notice.tsx";
import page from "../../ui/Page.module.css";
import { PageHeader } from "../../ui/PageHeader.tsx";
import { showToast } from "../../ui/Toast.tsx";
import fileStyles from "../attachments/Attachments.module.css";
import { AttachButton, PickedFiles } from "../attachments/PickedFiles.tsx";
import { useAttachments } from "../attachments/use-attachments.ts";
import { useChief } from "../chief/use-chief.ts";
import { setUpThrough, signIn } from "../connectors/connectors.ts";
import { ProviderTags } from "../connectors/ProviderTags.tsx";
import { DraftBox, type DraftRequest, type DraftResult } from "../drafts/DraftBox.tsx";
import { fieldChanges } from "../drafts/field-changes.ts";
import { LongTextField } from "../drafts/LongTextField.tsx";
import { ModeChips } from "../new-task/ModeChips.tsx";
import { NoProvider, useNoProvider } from "../new-task/NoProvider.tsx";
import { OptionsChip } from "../new-task/OptionsChip.tsx";
import { isReady, useHarnessStatuses } from "../providers/providers.ts";
import { powerSettings, useReadyHarnesses } from "../ready-made/models.ts";
import { ReadyCards } from "../ready-made/ReadyCards.tsx";
import { RECIPES } from "../ready-made/recipes.ts";
import {
  modesFor,
  startsUpdates,
  type TaskOption,
  useDefaultLevel,
  useTaskDefaults,
} from "../task/task-options.ts";
import { AppWatch, type TrialState } from "./AppWatch.tsx";
import { useHolder } from "./parts.tsx";
import {
  AppFields,
  DEFAULT_RULES,
  DecisionFields,
  ResultFields,
  TimingFields,
  useAskableApps,
} from "./RulesFields.tsx";
import styles from "./Setup.module.css";
import { SummaryCard } from "./SummaryCard.tsx";
import {
  blankTask,
  buildTask,
  departmentWorkspaceOf,
  settingsOf,
  type TaskForm,
  taskFormOf,
} from "./task-form.ts";
import { usePreview } from "./use-preview.ts";
import { ModeCards, useGitHubApp, WhenFields } from "./WhenFields.tsx";
import { WhoFields } from "./WhoFields.tsx";
import { blankWhen, triggerOf, type WhenForm, whenMissing, whenOf } from "./when-form.ts";
import { gapText, localZone } from "./words.ts";

// A saved automation's files go back into the box's own draft, to edit them.
function writeFiles(
  key: string,
  kept: AutomationRecord["files"],
  library: Record<string, LibraryItem>,
) {
  const shared = new Set(Object.values(library).map((item) => item.file.id));
  writeDraft(
    key,
    kept.map((file) => ({
      key: file.id,
      name: file.name,
      kind: file.kind,
      attachment: file,
      ...(shared.has(file.id) ? { fromLibrary: true as const } : {}),
    })),
  );
}

const newRules = (resultPlaces: string[]): AutomationRules =>
  resultPlaces.length === 0 ? DEFAULT_RULES : { ...DEFAULT_RULES, sendTo: resultPlaces };

const keptRules = (saved: unknown) => {
  const parsed = automationRulesSchema.safeParse(saved);
  return parsed.success ? parsed.data : undefined;
};

const keptId = (saved: unknown) => (typeof saved === "string" ? saved : undefined);

const errorText = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

// Who does an app watch's check, without the instructions or files, which it never reads.
function checkerKey(task: AutomationTask | undefined) {
  if (task === undefined) return null;
  if (task.kind === "chief") return [task.kind];
  if (task.kind === "department") return [task.kind, task.request.team];
  const { agent, autonomy, workspaceId } = task.request;
  return [task.kind, agent, autonomy, workspaceId];
}

// Asked once, after the first automation is saved, when Office Town does not open at sign-in.
async function offersLogin(): Promise<boolean> {
  const settings = await api.readSettings();
  const preferences = await shell?.desktopPreferences();
  if (
    settings.loginOffered === true ||
    preferences?.canOpenAtLogin !== true ||
    preferences.openAtLogin
  ) {
    return false;
  }
  await api.markLoginOffered();
  return true;
}

const whoKeyOf = (task: TaskForm) =>
  task.who === "department" ? (task.departmentId ?? "assistant") : task.who;

// Opened from the list, from a link once the list is read, or from an agent's suggestion.
// What a version of the drafted automation holds.
interface AutomationVersion {
  name: string;
  taskForm: TaskForm;
  when: WhenForm;
  rules: AutomationRules;
}

export function NewAutomationView({
  edit,
  describe,
  suggestion,
  recipe,
}: {
  edit?: string;
  describe?: string;
  suggestion?: string;
  recipe?: string;
}) {
  const automations = useAutomations();
  const existing = useAutomation(edit ?? "");
  const suggestions = useAutomationSuggestions();
  // Kept once read: its question can go with its agent while the user is still setting it up.
  const [suggested, setSuggested] = useState<AutomationSuggestion>();
  const listed = suggestions?.find((one) => one.id === suggestion);
  if (listed !== undefined && suggested === undefined) setSuggested(listed);
  const gone =
    (edit !== undefined && automations !== undefined && existing === undefined) ||
    (suggestion !== undefined &&
      suggestions !== undefined &&
      listed === undefined &&
      suggested === undefined);
  useEffect(() => {
    if (gone) navigate({ name: "automations" });
  }, [gone]);
  if (edit !== undefined && existing === undefined) return null;
  if (suggestion !== undefined && (listed ?? suggested) === undefined) return null;
  return (
    <Setup
      existing={existing}
      suggested={listed ?? suggested}
      {...(describe === undefined ? {} : { describe })}
      {...(recipe === undefined ? {} : { startFrom: recipe })}
    />
  );
}

function Section({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      <div className={styles.sectionHead}>
        <h2 id={`${id}-title`} className={page.sectionTitle}>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

// A step still to do: the form section it is done in, or the action that does it elsewhere.
type Missing = { text: string } & ({ section: string } | { go: () => void });

function Setup({
  existing,
  suggested,
  describe,
  startFrom,
}: {
  existing: AutomationRecord | undefined;
  suggested: AutomationSuggestion | undefined;
  describe?: string;
  // The recipe to open with.
  startFrom?: string;
}) {
  const scope =
    existing !== undefined
      ? `edit-automation.${existing.id}`
      : suggested !== undefined
        ? `suggest-automation.${suggested.id}`
        : "new-automation";
  const seed = existing ?? suggested?.automation;
  const filesKey = `${scope}.files`;
  const library = useApp((state) => state.library);
  const harnesses = useApp((state) => state.harnesses);
  const limits = useApp((state) => state.limits);
  const departments = useApp((state) => state.departments);
  const connectors = useApp((state) => state.connectors);
  // An edit starts from the saved files, once, before the files box first reads its draft.
  useState(() => {
    if (existing === undefined || readDraft(`${scope}.seeded`) === true) return;
    writeFiles(filesKey, existing.files, library);
    writeDraft(`${scope}.seeded`, true);
  });
  const [name, setName] = useDraft(`${scope}.name`, seed?.name ?? "");
  const [taskForm, setTaskForm] = useDraft<TaskForm>(`${scope}.task`, () =>
    seed === undefined ? blankTask() : taskFormOf(seed.task),
  );
  const [when, setWhen] = useDraft<WhenForm>(`${scope}.when`, () =>
    seed === undefined ? blankWhen() : whenOf(seed.trigger),
  );
  const [rules, setRules] = useDraft<AutomationRules>(
    `${scope}.rules`,
    // A new one sends to the usual result places, as a task's Send result does.
    () => seed?.rules ?? newRules(useApp.getState().updates.resultPlaces),
    keptRules,
  );
  // The Describe box and recipes come first; once they fill the form, they fold to one line.
  const [describing, setDescribing] = useDraft(`${scope}.describing`, seed === undefined);
  const [describedAs, setDescribedAs] = useDraft<string | undefined>(
    `${scope}.described`,
    undefined,
    keptId,
  );
  const [recipeId, setRecipeId] = useDraft<string | undefined>(
    `${scope}.recipe`,
    undefined,
    keptId,
  );
  const recipe = RECIPES.find((one) => one.id === recipeId);
  // A draft can hold fields an older version of this page kept, so "Draft saved" compares the
  // form with a fresh one instead of asking whether anything is kept.
  const [fresh] = useState(() =>
    JSON.stringify([
      seed?.name ?? "",
      seed === undefined ? blankTask() : taskFormOf(seed.task),
      seed === undefined ? blankWhen() : whenOf(seed.trigger),
      seed?.rules ?? newRules(useApp.getState().updates.resultPlaces),
    ]),
  );
  const describedSome = useHasDraft(`${scope}.box`);
  const [picking, setPicking] = useState<string>();
  const [saving, setSaving] = useState<"save" | "run" | "seen">();
  const [error, setError] = useState<string>();
  const [offer, setOffer] = useState<string>();
  const [trial, setTrial] = useState<TrialState>();
  const attached = useAttachments(filesKey);
  const changed =
    describedSome ||
    attached.ids.length !== (existing?.files.length ?? 0) ||
    JSON.stringify([name, taskForm, when, rules]) !== fresh;
  const loadedWorkspaces = useWorkspaces();
  const workspaces = loadedWorkspaces ?? [];
  const chief = useChief();
  const defaults = useTaskDefaults();
  const defaultLevel = useDefaultLevel();
  const ready = useReadyHarnesses();
  const statuses = useHarnessStatuses();
  const noProvider = useNoProvider(undefined);
  const githubId = useGitHubApp()?.id;
  const settings = settingsOf(taskForm, harnesses);
  const holder = useHolder(taskForm.who, taskForm.departmentId, settings?.harness);
  const askable = useAskableApps(holder);

  const built = buildTask(taskForm, {
    departments,
    hasChief: chief !== undefined,
    workspaces,
    harnesses,
    attachments: attached.ids,
    defaultLevel,
  });
  const task = "task" in built && !attached.adding ? built.task : undefined;
  const trigger = triggerOf(when, githubId);
  const preview = usePreview(existing?.id, task, trigger);
  const setTask = (change: Partial<TaskForm>) => setTaskForm({ ...taskForm, ...change });
  const modes = modesFor(
    taskForm.who === "department"
      ? (departments[taskForm.departmentId ?? ""] ?? "assistant")
      : taskForm.who,
    defaults,
  );
  const pickOption = (key: TaskOption, on: boolean | undefined) => {
    const { [key]: _, ...rest } = taskForm.options;
    setTask({ options: on === undefined ? rest : { ...rest, [key]: on } });
  };
  const setWhenPart = (change: Partial<WhenForm>) => setWhen({ ...when, ...change });

  // Check now's answer stands only for the app, the words and who looked.
  const trialKey = JSON.stringify([checkerKey(task), trigger ?? null]);
  const trialNow = trial?.key === trialKey ? trial : undefined;
  const tryCheck =
    task === undefined || trigger?.kind !== "event" || trigger.source.kind !== "check"
      ? undefined
      : async () => {
          const key = trialKey;
          setTrial({ key, busy: true });
          try {
            const result = await api.checkNow({
              ...(name.trim() === "" ? {} : { name: name.trim() }),
              task,
              source: trigger.source,
            });
            setTrial({ key, busy: false, result });
          } catch (failure) {
            setTrial({ key, busy: false, error: errorText(failure) });
          }
        };

  const shown: AutomationVersion | undefined =
    taskForm.prompt.trim() === "" ? undefined : { name, taskForm, when, rules };
  const show = (version: AutomationVersion) => {
    setName(version.name);
    setTaskForm(version.taskForm);
    setWhen(version.when);
    setRules(version.rules);
  };

  const draft = async ({
    notes,
    applied,
    drafter,
    draftId,
  }: DraftRequest<AutomationVersion>): Promise<DraftResult<AutomationVersion>> => {
    const current: AutomationDraft | undefined =
      taskForm.prompt.trim() === ""
        ? undefined
        : {
            name: name.trim() || "Automation",
            prompt: taskForm.prompt,
            who: whoKeyOf(taskForm),
            ...(trigger === undefined ? {} : { trigger }),
            rules,
          };
    const reply = await api.draftAutomation({
      notes,
      applied,
      drafter,
      draftId,
      timeZone: localZone(),
      ...(current === undefined ? {} : { current }),
    });
    const drafted = reply.automation;
    if (drafted === undefined) return reply;
    const who = drafted.who;
    const value: AutomationVersion = {
      name: drafted.name,
      taskForm: {
        ...taskForm,
        prompt: drafted.prompt,
        ...(who === "assistant" || who === "chief"
          ? { who }
          : { who: "department", departmentId: who, departmentWorkspaceId: undefined }),
      },
      when: drafted.trigger === undefined ? when : whenOf(drafted.trigger),
      rules: automationRulesSchema.parse({ ...rules, ...drafted.rules }),
    };
    show(value);
    setDescribedAs(notes[0]);
    setRecipeId(undefined);
    setDescribing(false);
    return { ...reply, value };
  };

  // One click fills the form; what only the user can give is left for them.
  const pickRecipe = async (id: string) => {
    const picked = RECIPES.find((one) => one.id === id);
    if (picked === undefined) return;
    setPicking(id);
    // A claude.ai app is reached only through Claude Code.
    const power = await powerSettings(
      picked.app === undefined ? ready : ["claude"],
      harnesses[0]?.harness ?? "claude",
    );
    const { harness, environment, model, effort } = power.cheap;
    setName(picked.name);
    setTaskForm({
      ...blankTask(),
      prompt: picked.prompt,
      harness,
      choices: {
        environment,
        recentModels: [],
        ...(model === undefined ? {} : { model }),
        ...(effort === undefined ? {} : { effort }),
      },
      workspaceId: defaultWorkspace(workspaces, undefined)?.id,
    });
    setWhen({ ...blankWhen(), ...picked.schedule });
    setRules(newRules(useApp.getState().updates.resultPlaces));
    setRecipeId(id);
    setDescribedAs(undefined);
    setPicking(undefined);
    setDescribing(false);
  };
  // Once the providers are checked, as the recipe runs on one that is ready.
  const filledFrom = useRef<string>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each recipe handed over
  useEffect(() => {
    if (startFrom === undefined || statuses === undefined || loadedWorkspaces === undefined) return;
    if (filledFrom.current === startFrom || recipeId === startFrom) return;
    filledFrom.current = startFrom;
    void pickRecipe(startFrom);
  }, [startFrom, statuses, loadedWorkspaces]);

  // The recipe's app as Claude lists it; not set up until its first sign-in.
  const appRoute =
    recipe?.app === undefined
      ? undefined
      : Object.values(connectors).find(
          ({ setup }) => setup.kind === "claude" && appKeyOf(setup.name) === recipe.app?.key,
        );
  const appMissing =
    recipe?.app !== undefined && appRoute?.status !== "connected" ? recipe.app : undefined;
  // Unknown until checked, so the note never flashes while the providers are read.
  const claudeStatus = statuses?.claude;
  const claudeMissing =
    appMissing !== undefined && claudeStatus !== undefined && !isReady(claudeStatus)
      ? (harnesses.find((one) => one.harness === "claude")?.name ?? "Claude Code")
      : undefined;
  // Tests run in the user's project; Scratch has none.
  const projectMissing =
    recipe?.asks === "project" &&
    task?.kind === "assistant" &&
    workspaces.find((one) => one.id === task.request.workspaceId)?.kind === "scratch";

  // Signs the app in on claude.ai, or opens claude.ai to add it when the account lacks it.
  const setUpApp = () => {
    if (appMissing === undefined) return;
    (appRoute === undefined ? setUpThrough("claude", appMissing.key) : signIn(appRoute.id)).catch(
      (failure: unknown) => showToast(failure instanceof Error ? failure.message : String(failure)),
    );
  };
  const setUpClaude = () => navigate({ name: "provider", harness: "claude" });

  const missing: Missing[] = [
    ...(claudeMissing === undefined
      ? appMissing === undefined
        ? []
        : [{ text: `Set up ${appMissing.name} through Claude.`, go: setUpApp }]
      : [{ text: `Set up ${claudeMissing} first.`, go: setUpClaude }]),
    ...(name.trim() === "" ? [{ text: "Give it a name.", section: "what" }] : []),
    ...("missing" in built
      ? [{ text: built.missing, section: built.missing.startsWith("Write") ? "what" : "who" }]
      : []),
    ...(projectMissing ? [{ text: "Choose the project folder it tests.", section: "who" }] : []),
    ...(trigger === undefined ? [{ text: whenMissing(when, githubId), section: "when" }] : []),
    ...(preview?.problem === undefined ? [] : [{ text: preview.problem, section: "when" }]),
  ];

  const save = async (how: "save" | "run" | "seen") => {
    if (missing.length > 0 || task === undefined || trigger === undefined) return;
    setSaving(how);
    setError(undefined);
    const request: AutomationRequest = {
      name: name.trim(),
      enabled: existing?.enabled ?? true,
      task,
      trigger,
      rules,
    };
    const found = trialNow?.result;
    let saved: AutomationRecord;
    try {
      saved =
        existing === undefined
          ? await api.createAutomation({
              ...request,
              ...(found === undefined ? {} : { seen: { at: found.at, items: found.items } }),
              ...(how === "seen" ? { runSeen: true } : {}),
              ...(suggested === undefined ? {} : { suggestionId: suggested.id }),
            })
          : await api.updateAutomation(existing.id, request);
    } catch (failure) {
      setError(errorText(failure));
      setSaving(undefined);
      return;
    }
    // Saved: a failure from here is told, never a reason to save it a second time.
    keepAutomation(saved);
    clearDrafts(scope);
    try {
      if (how === "run") await api.runAutomation(saved.id);
      if (existing === undefined && (await offersLogin())) {
        setOffer(saved.id);
        return;
      }
    } catch (failure) {
      showToast(errorText(failure));
    }
    navigate({ name: "automation", automationId: saved.id });
  };

  const watching = when.mode === "check";
  const reader = settings?.harness;
  const usage =
    reader !== undefined && Object.keys(limits).some((accountId) => accountId.startsWith(reader))
      ? harnesses.find((one) => one.harness === reader)?.name
      : undefined;
  const department =
    taskForm.departmentId === undefined ? undefined : departments[taskForm.departmentId];
  const workspaceName =
    taskForm.who === "assistant"
      ? defaultWorkspace(workspaces, taskForm.workspaceId)?.name
      : taskForm.who === "department" && department !== undefined
        ? workspaces.find(
            (one) => one.id === departmentWorkspaceOf(department, taskForm.departmentWorkspaceId),
          )?.name
        : undefined;
  const next = watching
    ? trialNow?.result === undefined
      ? "First check right after you save"
      : `First check about ${gapText(when.everyMinutes)} after you save`
    : preview?.nextRuns[0];
  const jump = (section: string) =>
    document.getElementById(section)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className={page.page}>
      <div className={page.layout}>
        <div className={page.main}>
          <PageHeader
            id="setup-title"
            above={
              <Crumbs
                items={[
                  { label: "Automations", view: { name: "automations" } },
                  { label: existing === undefined ? "New automation" : existing.name },
                ]}
              />
            }
            title={existing === undefined ? "New automation" : `Edit ${existing.name}`}
            lead={<DraftNote scope={scope} editing={existing !== undefined} changed={changed} />}
          />
          {noProvider ? <NoProvider /> : null}
          {suggested === undefined ? null : (
            <p className={styles.filled}>
              <Sparkles size={15} aria-hidden />
              Suggested by your agent: {suggested.why}
            </p>
          )}
          {describing ? (
            <div className={styles.start}>
              <DraftBox
                name={`${scope}.box`}
                label="Describe it"
                placeholder="For example: every Monday at 9:00, the Content team plans the week's posts from last week's results"
                action="Fill in the form"
                drafted={taskForm.prompt.trim() !== ""}
                changePlaceholder="Change something, for example: run it at 8:00 instead"
                {...(describe === undefined ? {} : { initial: describe })}
                progressTitle="Drafting your automation"
                run={draft}
                current={shown}
                restore={show}
                compare={(before, after) =>
                  fieldChanges(before, after, [
                    ["name", (one) => one.name],
                    ["task", (one) => one.taskForm.prompt],
                    ["who does it", (one) => whoKeyOf(one.taskForm)],
                    ["timing", (one) => JSON.stringify(one.when)],
                    ["rules", (one) => JSON.stringify(one.rules)],
                  ])
                }
              />
              <div className={styles.startFoot}>
                <span className={form.hint}>Say what each run does, who does it and when.</span>
                <button type="button" className={styles.link} onClick={() => setDescribing(false)}>
                  Fill it in yourself
                </button>
              </div>
              {seed === undefined ? (
                <ReadyCards
                  title="Start from a recipe"
                  cards={RECIPES.map((one) => ({
                    id: one.id,
                    name: one.name,
                    icon: one.icon,
                    colour: one.colour,
                    facts: [
                      { label: "When", text: one.when },
                      { label: "You get", text: one.youGet },
                    ],
                    ...(one.app === undefined
                      ? one.asks === "project"
                        ? { needs: { text: "Needs a project folder" } }
                        : {}
                      : {
                          needs: {
                            text: `Needs ${one.app.name} through Claude`,
                            logo: one.app.logo,
                          },
                        }),
                  }))}
                  picked={recipeId}
                  disabled={noProvider}
                  busy={picking}
                  onPick={(id) => void pickRecipe(id)}
                />
              ) : null}
            </div>
          ) : (
            <p className={styles.filled}>
              <Sparkles size={15} aria-hidden />
              {describedAs !== undefined || recipe !== undefined ? (
                <span className={styles.filledText}>
                  {describedAs !== undefined
                    ? `Filled in from "${describedAs}"`
                    : `Filled in from the ${recipe?.name} recipe`}
                </span>
              ) : null}
              <button type="button" className={styles.link} onClick={() => setDescribing(true)}>
                {describedAs !== undefined
                  ? "Describe again"
                  : seed === undefined
                    ? "Describe it in your own words"
                    : "Describe a change in your own words"}
              </button>
            </p>
          )}

          <Section id="what" title="What it does">
            <label className={form.field}>
              <span className={form.label}>Name</span>
              <input
                className={form.input}
                value={name}
                maxLength={80}
                placeholder="For example: Weekly posts plan"
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div className={form.field}>
              <label className={form.label} htmlFor="automation-instructions">
                Instructions
              </label>
              <LongTextField
                kind="task"
                context="The task an automation starts each run with"
                id="automation-instructions"
                label="Instructions"
                className={styles.promptInput}
                value={taskForm.prompt}
                placeholder="What each run does, written to whoever does it"
                onChange={(prompt) => setTask({ prompt })}
                onPaste={attached.onPaste}
                frame={({ text, improve }) => (
                  <div
                    className={`${styles.promptBox} ${attached.dragging ? fileStyles.dropping : ""}`}
                    {...attached.dropHandlers}
                  >
                    {text}
                    <PickedFiles
                      files={attached}
                      seesImages={undefined}
                      className={styles.promptFiles}
                    />
                    <div className={styles.promptBar}>
                      <AttachButton files={attached} className={fileStyles.attach} />
                      <ModeChips base={modes} picked={taskForm.options} onPick={pickOption} />
                      <OptionsChip
                        updates={{
                          on:
                            taskForm.options.updates ??
                            startsUpdates(defaults, taskForm.options.efficient ?? modes.efficient),
                          onChange: (on) => pickOption("updates", on),
                        }}
                      />
                      <span className={styles.promptGap} />
                      {improve}
                    </div>
                  </div>
                )}
                under={
                  <span className={form.hint}>
                    Each run is also given today's date, what started it, the last run's result and
                    its notes.
                  </span>
                }
              />
            </div>
          </Section>

          <Section id="who" title="Who does it">
            <WhoFields value={taskForm} onChange={setTask} />
          </Section>

          <Section id="when" title="When it runs">
            <ModeCards value={when.mode} onChange={(mode) => setWhenPart({ mode })} />
            {watching ? (
              <AppWatch
                value={when}
                set={setWhenPart}
                holder={holder}
                task={taskForm}
                trial={trialNow}
                onTry={tryCheck}
                onRunSeen={() => void save("seen")}
                canRun={missing.length === 0 && saving === undefined}
                running={saving === "seen"}
              />
            ) : (
              <WhenFields id={existing?.id} value={when} set={setWhenPart} preview={preview} />
            )}
          </Section>

          <Section id="decisions" title="What it can do on its own">
            <DecisionFields value={rules} set={(change) => setRules({ ...rules, ...change })} />
          </Section>

          {askable.length === 0 ? null : (
            <Section
              id="apps"
              title="Changes in apps without asking"
              aside={<span className={form.hint}>Reading never asks.</span>}
            >
              <AppFields value={rules} onChange={setRules} holder={holder} />
            </Section>
          )}

          <Section id="results" title="Where results go">
            <ResultFields
              value={rules}
              onChange={setRules}
              library={taskForm.who !== "chief"}
              workspace={workspaceName}
            />
          </Section>

          <TimingFields value={rules} onChange={setRules} usage={usage} />
        </div>

        <aside className={`${page.aside} ${styles.aside}`}>
          <SummaryCard
            title="What you'll get"
            name={name}
            task={task}
            trigger={trigger}
            rules={rules}
            next={next}
          >
            <div className={styles.summaryActions}>
              <Button
                variant="primary"
                onClick={() => void save("save")}
                disabled={missing.length > 0 || saving !== undefined}
                busy={saving === "save"}
              >
                {existing === undefined ? "Save" : "Save changes"}
              </Button>
              {watching ? null : (
                <Button
                  onClick={() => void save("run")}
                  disabled={missing.length > 0 || saving !== undefined}
                  busy={saving === "run"}
                >
                  <Play size={14} aria-hidden />
                  Save and run now
                </Button>
              )}
              {missing.length > 0 ? (
                <ul className={styles.missing} aria-label="Still to do">
                  {missing.map((item) => (
                    <li key={item.text}>
                      <button
                        type="button"
                        className={styles.link}
                        onClick={() => ("go" in item ? item.go() : jump(item.section))}
                      >
                        {item.text}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : watching && trialNow?.result !== undefined && trialNow.result.items.length > 0 ? (
                <span className={form.hint}>
                  The {trialNow.result.items.length} found now won't start a run.
                </span>
              ) : null}
              {error === undefined ? null : (
                <p className={page.error} role="alert">
                  {error}
                </p>
              )}
            </div>
          </SummaryCard>
          {preview?.warning === undefined ? null : (
            <Notice title="Another automation matches this one">
              {preview.warning} You can still save this one.
            </Notice>
          )}
          {recipe?.tip === undefined ? null : <p className={form.hint}>{recipe.tip}</p>}
          {appMissing !== undefined && claudeMissing === undefined ? (
            <Notice
              title={
                appRoute === undefined
                  ? `${appMissing.name} is not in your Claude account`
                  : `${appMissing.name} is not signed in`
              }
              actions={
                <Button onClick={setUpApp}>
                  {appRoute === undefined ? "Add it on claude.ai" : `Sign in to ${appMissing.name}`}
                </Button>
              }
            >
              <ProviderTags tags={["claude"]} inline /> reads it through your Claude account.{" "}
              {appRoute === undefined
                ? "Add it on claude.ai and it shows in Connectors."
                : "Sign in once on claude.ai."}
            </Notice>
          ) : null}
          {claudeMissing === undefined ? null : (
            <Notice
              title={`${claudeMissing} is not set up yet`}
              actions={<Button onClick={setUpClaude}>Set up {claudeMissing}</Button>}
            >
              <ProviderTags tags={["claude"]} inline /> reads {recipe?.app?.name} for this
              automation.
            </Notice>
          )}
        </aside>
      </div>
      <ConfirmDialog
        open={offer !== undefined}
        onOpenChange={(open) => {
          if (open || offer === undefined) return;
          const automationId = offer;
          setOffer(undefined);
          navigate({ name: "automation", automationId });
        }}
        title="Open Office Town when you sign in?"
        description="Automations run only while Office Town is open. Opening it at sign-in keeps them running after a restart. You can change this in Settings."
        confirmLabel="Open at sign-in"
        onConfirm={async () => {
          await shell?.setOpenAtLogin(true);
        }}
      />
    </div>
  );
}
