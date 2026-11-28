import {
  type AutomationTask,
  type Autonomy,
  FILL_INS,
  type ProfileRecord,
  type RoleSettings,
  type StartTaskRequest,
} from "@office-town/contract";
import { Braces, CornerDownLeft, LayoutTemplate, ShieldCheck, X } from "lucide-react";
import {
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { api } from "../../api/client.ts";
import { navigate, useApp, type View } from "../../store/app-store.ts";
import { clearDrafts, fits, ignoreDraft, useDraft } from "../../store/drafts.ts";
import { track } from "../../store/live.ts";
import { useTemplates } from "../../store/templates.ts";
import { defaultWorkspace, useWorkspaces } from "../../store/workspaces.ts";
import { AUTONOMY } from "../../ui/autonomy.ts";
import { Button } from "../../ui/Button.tsx";
import { useBypassGate } from "../../ui/BypassDialog.tsx";
import { taskName } from "../../ui/format.ts";
import fileStyles from "../attachments/Attachments.module.css";
import { sizeText, typeLabel } from "../attachments/kinds.ts";
import { AttachButton, PickedFiles } from "../attachments/PickedFiles.tsx";
import { useAttachments } from "../attachments/use-attachments.ts";
import { useSeesImages } from "../attachments/use-sees-images.ts";
import { useChief } from "../chief/use-chief.ts";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { TagLayer, tagOf, useTaggableApps } from "../connectors/AppTags.tsx";
import { keptLevel } from "../departments/team-form.ts";
import { useLibrary } from "../library/library.ts";
import { selectAgent } from "../office/office-state.ts";
import {
  startingOptions,
  type TaskOptions,
  useDefaultLevel,
  useTaskDefaults,
} from "../task/task-options.ts";
import { useSharedWith, WorkspacePicker } from "../workspaces/WorkspacePicker.tsx";
import { AskChip } from "./AskChip.tsx";
import styles from "./Composer.module.css";
import {
  DEFAULT_CHOICES,
  type HarnessChoices,
  keepChoices,
  loadRemembered,
  remember,
} from "./choices.ts";
import { DepartmentWorkspaceChip } from "./DepartmentWorkspaceChip.tsx";
import { GoesToChip, targetIcon } from "./GoesToChip.tsx";
import { ModelChip } from "./ModelChip.tsx";
import { NO_PROVIDER, NoProvider, useNoProvider } from "./NoProvider.tsx";
import { OptionsChip } from "./OptionsChip.tsx";
import { SamplePrompts } from "./SamplePrompts.tsx";
import {
  CHIEF,
  type Mention,
  mentionAt,
  PROPOSE,
  SOLO,
  TARGET_DRAFT,
  TASK_DRAFT,
  withoutMention,
} from "./targets.ts";
import { useBusyDepartments } from "./use-targets.ts";

const MAX_HEIGHT = 320;

// The level is no longer kept with the AI choices (D-111); it is the task's own pick.
function keptChoices(saved: unknown): HarnessChoices | undefined {
  if (!fits(saved, { environment: { kind: "" }, recentModels: [] })) return undefined;
  const { autonomy: _, ...choices } = saved as HarnessChoices;
  return choices;
}

type Handed = Extract<View, { name: "new-task" }>;

// What another page asked for, such as a tutorial's task for an assistant.
const handedTarget = (handed: Handed | undefined) => (handed?.who === "one" ? SOLO : undefined);

interface Option {
  id: string;
  name: string;
  note: string;
  // An app to tag in the text, listed under "@" after who does it.
  app?: true;
  // A fill-in an automation's run writes in, such as today's date.
  fill?: string;
}

const FILL_OPTIONS: Option[] = [
  {
    id: "fill:date",
    name: "Today's date",
    note: "Filled in when each run starts",
    fill: FILL_INS.date,
  },
  {
    id: "fill:last",
    name: "Last run's result",
    note: "The result of the last finished run",
    fill: FILL_INS.lastResult,
  },
  {
    id: "fill:event",
    name: "What started this run",
    note: "The file, post or issue that started the run",
    fill: FILL_INS.event,
  },
];
const FILL_TEXTS = FILL_OPTIONS.flatMap((option) => option.fill ?? []);

// The box as an automation's task (D-125): nothing starts, the task it would start is handed back.
export interface AutomationBox {
  // Where the box keeps what is typed.
  draft: string;
  onChange: (task: AutomationTask | undefined, missing: string | undefined) => void;
}

const LIST_NAMES: Record<Mention["kind"], string> = {
  "@": "Who does it",
  "#": "From the Library",
  "/": "Use a template",
};

interface ComposerProps {
  // Home lists its own recent tasks, so the box comes alone there.
  home?: boolean;
  automation?: AutomationBox;
}

// The one box a task starts from, on New task and on Home. Every choice is a chip filled with
// the last one used, so most tasks need only the text.
export function Composer({ home = false, automation }: ComposerProps) {
  const DRAFT = automation?.draft ?? TASK_DRAFT;
  const harnesses = useApp((state) => state.harnesses);
  const departments = useApp((state) => state.departments);
  const handed = useApp((state) =>
    state.view.name === "new-task" && automation === undefined ? state.view : undefined,
  );
  const [remembered] = useState(loadRemembered);
  // What another page handed over wins over what was left in the box.
  const handedTo = handedTarget(handed);
  const [chosen, setChosen] = useDraft(
    automation === undefined ? TARGET_DRAFT : `${DRAFT}.target`,
    handedTo ?? remembered.target ?? SOLO,
    handedTo === undefined ? undefined : ignoreDraft,
  );
  const [harness, setHarness] = useDraft(`${DRAFT}.harness`, remembered.harness);
  const [profileId, setProfileId] = useDraft(
    `${DRAFT}.profileId`,
    handed?.templateId ?? remembered.profileId,
  );
  const [choices, setChoices] = useDraft<HarnessChoices>(
    `${DRAFT}.choices`,
    (remembered.harness && keptChoices(remembered.byHarness[remembered.harness])) ||
      DEFAULT_CHOICES,
    keptChoices,
  );
  // Only when the user picked one for this task; otherwise Settings' default (D-111).
  const [pickedLevel, setPickedLevel] = useDraft<Autonomy | undefined>(
    `${DRAFT}.level`,
    undefined,
    (saved) => (typeof saved === "string" ? keptLevel(saved as Autonomy) : undefined),
  );
  const defaultLevel = useDefaultLevel();
  const [prompt, setPrompt] = useDraft(
    `${DRAFT}.prompt`,
    handed?.prompt ?? "",
    handed?.prompt === undefined ? undefined : ignoreDraft,
  );
  const [workspaceId, setWorkspaceId] = useDraft(`${DRAFT}.workspaceId`, remembered.workspaceId);
  const [departmentWorkspaceId, setDepartmentWorkspaceId] = useDraft<string | undefined>(
    `${DRAFT}.departmentWorkspaceId`,
    undefined,
  );
  // Only what the user changed for this task; the rest follows Settings.
  const [changedOptions, setChangedOptions] = useDraft<Partial<TaskOptions>>(
    `${DRAFT}.options`,
    {},
  );
  const defaults = useTaskDefaults();
  const options = startingOptions(defaults, changedOptions);
  // A task's own, never an automation's: its Rules say where its results go.
  const [sendResult, setSendResult] = useDraft(`${DRAFT}.sendResult`, false);
  const started = { ...options, ...(sendResult ? { sendResult: true } : {}) };
  const [mention, setMention] = useState<Mention>();
  const [highlight, setHighlight] = useState(0);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>();
  const box = useRef<HTMLTextAreaElement>(null);
  const attached = useAttachments(`${DRAFT}.files`);
  const agents = useApp((state) => state.agents);

  const chief = useChief();
  const busy = useBusyDepartments();
  const templates = useTemplates();
  const loaded = useWorkspaces();
  const workspaces = loaded ?? [];

  // A department removed since it was last chosen falls back to an assistant.
  // An automation runs for a team that stands, never one proposed anew each run.
  const target =
    chosen === SOLO ||
    chosen === CHIEF ||
    (chosen === PROPOSE && automation === undefined) ||
    departments[chosen] !== undefined
      ? chosen
      : SOLO;
  const department = departments[target];
  const proposing = target === PROPOSE;
  // The user picks the AI of an assistant, or of the lead that proposes a team.
  const picksAgent = target === SOLO || proposing;
  const description = harnesses.find((known) => known.harness === harness) ?? harnesses[0];
  const profile = templates?.find((known) => known.id === profileId);
  // A department's goal runs in its default unless the user picks another of its workspaces.
  const goalWorkspaceId =
    department === undefined
      ? undefined
      : department.workspaceIds.includes(departmentWorkspaceId ?? "")
        ? (departmentWorkspaceId ?? department.workspaceId)
        : department.workspaceId;
  const workspace =
    department === undefined
      ? defaultWorkspace(workspaces, workspaceId)
      : workspaces.find((known) => known.id === goalWorkspaceId);
  const sharedWith = useSharedWith(proposing ? workspace?.id : undefined);
  const level = pickedLevel ?? defaultLevel;
  const gate = useBypassGate(level, setPickedLevel, proposing ? "the team" : "this assistant");
  const settings: RoleSettings | undefined =
    description === undefined
      ? undefined
      : {
          harness: description.harness,
          environment: choices.environment,
          ...(choices.model === undefined ? {} : { model: choices.model }),
          ...(choices.effort === undefined ? {} : { effort: choices.effort }),
        };
  const goal = prompt.trim();
  // Whoever reads the task first: the chosen AI, a department's lead, or the chief.
  const reader =
    target === CHIEF
      ? chief?.record.settings
      : department !== undefined
        ? agents[department.leadAgentId]?.settings
        : settings;
  const seesImages = useSeesImages(
    reader === undefined
      ? undefined
      : {
          harness: reader.harness,
          environment: reader.environment,
          ...(reader.model === undefined ? {} : { model: reader.model }),
        },
  );
  const files = attached.ids.length === 0 ? {} : { attachments: attached.ids };
  // The apps whoever reads the task first can use.
  const lead = department === undefined ? undefined : agents[department.leadAgentId];
  const apps = useTaggableApps(
    target === CHIEF
      ? chief?.record
      : department !== undefined
        ? lead
        : description === undefined
          ? undefined
          : { id: "", settings: { harness: description.harness } },
  );
  // A chief's goal has no workspace of its own.
  const library = useLibrary(target === CHIEF ? undefined : workspace?.id);

  const noProvider = useNoProvider(reader?.environment);
  const missing =
    target === CHIEF
      ? chief === undefined
        ? "Add a chief first."
        : undefined
      : department !== undefined
        ? busy.has(department.id) && automation === undefined
          ? `${department.name} is busy with another task. It takes one at a time.`
          : undefined
        : workspace === undefined && loaded !== undefined
          ? "Choose a workspace."
          : undefined;
  const ready =
    goal !== "" &&
    !noProvider &&
    missing === undefined &&
    (department !== undefined ||
      target === CHIEF ||
      (workspace !== undefined && description !== undefined)) &&
    !starting &&
    !attached.adding;

  // What an automation would start each run; undefined until it could start.
  const built = ((): AutomationTask | undefined => {
    if (automation === undefined || goal === "" || attached.adding) return undefined;
    const files = attached.ids.length === 0 ? {} : { attachments: attached.ids };
    if (target === CHIEF) {
      return chief === undefined
        ? undefined
        : { kind: "chief", request: { goal, ...files, ...options } };
    }
    if (department !== undefined) {
      const team = {
        departmentId: department.id,
        ...(goalWorkspaceId === undefined ? {} : { workspaceId: goalWorkspaceId }),
      };
      return { kind: "department", request: { goal, team, ...files, ...options } };
    }
    if (workspace === undefined || settings === undefined) return undefined;
    return {
      kind: "assistant",
      request: {
        prompt: goal,
        agent: { settings, ...(profile === undefined ? {} : { profileId: profile.id }) },
        autonomy: level,
        workspaceId: workspace.id,
        ...files,
        ...options,
      },
    };
  })();
  const builtKey = JSON.stringify(built ?? null);
  const unready = missing ?? (goal === "" ? "Write the task each run starts with." : undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: told again only when the task changes
  useEffect(() => {
    automation?.onChange(built, unready);
  }, [builtKey, unready]);

  // The box grows with the text instead of showing a resize handle.
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again whenever the text changes
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT)}px`;
  }, [prompt]);

  const start = async () => {
    if (!ready) return;
    setStarting(true);
    setError(undefined);
    try {
      const keep = () => {
        clearDrafts(DRAFT);
        if (description === undefined) return;
        remember({
          harness: description.harness,
          choices,
          target,
          workspaceId: department === undefined ? workspace?.id : workspaceId,
          profileId: profile?.id,
        });
      };
      if (target === CHIEF) {
        if (chief === undefined) return;
        const { task } = await api.startChiefTask(goal, attached.ids, started);
        keep();
        await track(task.id);
        selectAgent(chief.record.id);
        return;
      }
      if (description === undefined) return;
      const { environment, model, effort } = choices;
      // A template fills in the choices; its notes come with it through its id.
      const agent: StartTaskRequest["agent"] = {
        settings: {
          harness: description.harness,
          environment,
          ...(model === undefined ? {} : { model }),
          ...(effort === undefined ? {} : { effort }),
        },
        ...(profile === undefined ? {} : { profileId: profile.id }),
      };
      const session =
        department !== undefined
          ? await api.startTeamTask({
              goal,
              team: { departmentId: department.id, workspaceId: goalWorkspaceId },
              ...files,
              ...started,
            })
          : workspace === undefined
            ? undefined
            : proposing
              ? await api.startTeamTask({
                  goal,
                  team: { lead: agent, workspaceId: workspace.id, autonomy: level },
                  ...files,
                  ...started,
                })
              : await api.startTask({
                  prompt: goal,
                  agent,
                  autonomy: level,
                  workspaceId: workspace.id,
                  ...files,
                  ...started,
                });
      if (session === undefined) return;
      keep();
      await track(session.taskId);
      navigate({ name: "task", taskId: session.taskId });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setStarting(false);
    }
  };

  // Fills in the AI choices; the template's notes come along when the task starts.
  const pickTemplate = (template: ProfileRecord | undefined) => {
    setProfileId(template?.id);
    if (template === undefined) return;
    const { harness: next, environment, model, effort } = template.settings;
    setHarness(next);
    const { recentModels } = loadRemembered().byHarness[next] ?? DEFAULT_CHOICES;
    setChoices({
      environment,
      recentModels,
      ...(model === undefined ? {} : { model }),
      ...(effort === undefined ? {} : { effort }),
    });
  };
  // A template handed in, such as from its card's Use button, fills the choices once it is loaded.
  const handedLoaded = templates?.find((known) => known.id === handed?.templateId);
  // biome-ignore lint/correctness/useExhaustiveDependencies: fill once, when it first loads
  useEffect(() => {
    if (handedLoaded !== undefined) pickTemplate(handedLoaded);
  }, [handedLoaded?.id]);

  const changeSettings = (next: RoleSettings) => {
    if (next.harness !== settings?.harness) {
      if (settings !== undefined) keepChoices(settings.harness, choices);
      setHarness(next.harness);
      setChoices(keptChoices(loadRemembered().byHarness[next.harness]) ?? DEFAULT_CHOICES);
      return;
    }
    setChoices({
      environment: next.environment,
      recentModels: choices.recentModels,
      ...(next.model === undefined ? {} : { model: next.model }),
      ...(next.effort === undefined ? {} : { effort: next.effort }),
    });
  };

  // "@" lists who can take the task, "/" the templates.
  const people: Option[] = [
    { id: SOLO, name: "Assistant", note: "One agent" },
    ...Object.values(departments)
      .filter((known) => automation !== undefined || !busy.has(known.id))
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map((known) => ({ id: known.id, name: known.name, note: "Department" })),
    ...(automation === undefined
      ? [{ id: PROPOSE, name: "A new department", note: "Propose a new department for this task" }]
      : []),
    ...(chief === undefined
      ? []
      : [
          {
            id: CHIEF,
            name: chief.record.name,
            note: "Plans across departments for you to approve",
          },
        ]),
  ];
  const libraryOptions: Option[] = library.map(({ id, file }) => ({
    id,
    name: file.name,
    note: file.kind === "folder" ? "Linked folder" : sizeText(file.bytes ?? 0),
  }));
  const appOptions: Option[] = apps.map((name) => ({
    id: `app:${name}`,
    name,
    note: "App",
    app: true,
  }));
  const optionsOf = (kind: Mention["kind"]): Option[] =>
    kind === "@"
      ? [...people, ...appOptions, ...(automation === undefined ? [] : FILL_OPTIONS)]
      : kind === "#"
        ? libraryOptions
        : (templates ?? []).map((known) => ({ id: known.id, name: known.name, note: known.role }));
  const matching = (found: Mention) =>
    optionsOf(found.kind).filter((option) => option.name.toLowerCase().includes(found.query));
  const listed: Option[] = mention === undefined ? [] : matching(mention);
  const active = Math.min(highlight, listed.length - 1);
  const listId = useId();
  const noTemplates = mention?.kind === "/" && (templates ?? []).length === 0;

  const pickMention = (option: Option) => {
    const { id } = option;
    const element = box.current;
    if (mention === undefined || element === null) return;
    if (option.app || option.fill !== undefined) {
      const written = `${option.fill ?? tagOf(option.name)} `;
      const at = mention.start + written.length;
      setPrompt(prompt.slice(0, mention.start) + written + prompt.slice(element.selectionStart));
      setMention(undefined);
      element.focus();
      requestAnimationFrame(() => element.setSelectionRange(at, at));
      return;
    }
    setPrompt(withoutMention(prompt, mention, element.selectionStart));
    if (mention.kind === "@") setChosen(id);
    else if (mention.kind === "#") {
      const item = library.find((known) => known.id === id);
      if (item !== undefined) attached.addFromLibrary(item);
    } else {
      pickTemplate(templates?.find((known) => known.id === id));
      if (!picksAgent) setChosen(SOLO);
    }
    setMention(undefined);
    element.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // An open list with nothing to pick only closes, so Enter never starts "/" as a task.
    if (mention !== undefined && listed.length === 0) {
      if (event.key === "Enter" || event.key === "Tab" || event.key === "Escape") {
        event.preventDefault();
        setMention(undefined);
        return;
      }
    }
    if (listed.length > 0) {
      const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (step !== 0) {
        event.preventDefault();
        setHighlight((active + step + listed.length) % listed.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const option = listed[active];
        if (option !== undefined) pickMention(option);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setMention(undefined);
        return;
      }
    }
    if (
      automation === undefined &&
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void start();
    }
  };

  const fill = (text: string) => {
    setPrompt(text);
    setChosen(SOLO);
    box.current?.focus();
  };

  const targetLabel =
    target === SOLO
      ? "Assistant"
      : target === CHIEF
        ? (chief?.record.name ?? "Chief")
        : proposing
          ? "New department"
          : (department?.name ?? "");
  let plan: ReactNode = null;
  if (target === CHIEF) {
    plan =
      chief === undefined ? null : chief.busy && chief.current !== undefined ? (
        <>
          <b>{chief.record.name}</b> is busy with "{taskName(chief.current)}". This goal starts
          after it.
        </>
      ) : (
        <>You approve the plan before any work starts.</>
      );
  } else if (proposing) {
    plan = (
      <>
        You approve the team before any work starts.
        {sharedWith.length > 0
          ? ` ${sharedWith.join(" and ")} also ${sharedWith.length === 1 ? "works" : "work"} in ${workspace?.name}.`
          : ""}
      </>
    );
  }

  return (
    <div className={styles.composerArea}>
      {noProvider ? <NoProvider /> : null}
      <div
        className={`${styles.composer} ${attached.dragging ? fileStyles.dropping : ""}`}
        data-tour="composer"
        {...attached.dropHandlers}
      >
        <div className={styles.writing}>
          <label htmlFor="task-prompt" className="visually-hidden">
            Your task
          </label>
          <TagLayer
            field={box}
            text={prompt}
            names={apps}
            {...(automation === undefined ? {} : { fills: FILL_TEXTS })}
          />
          <textarea
            ref={box}
            id="task-prompt"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={mention !== undefined}
            aria-controls={mention === undefined ? undefined : listId}
            aria-activedescendant={
              mention === undefined || listed.length === 0 ? undefined : `${listId}-${active}`
            }
            className={styles.prompt}
            rows={home ? 2 : 3}
            value={prompt}
            onChange={(event) => {
              setPrompt(event.target.value);
              const found = mentionAt(event.target.value, event.target.selectionStart);
              // "#" with no Library file to match is plain text, such as "issue #12".
              setMention(found?.kind === "#" && matching(found).length === 0 ? undefined : found);
              setHighlight(0);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => setMention(undefined)}
            onPaste={attached.onPaste}
            placeholder={
              automation === undefined
                ? "Describe the task. Type @ to choose who does it or tag an app."
                : "The task each run starts with. Type @ to choose who does it, tag an app or add today's date."
            }
            // biome-ignore lint/a11y/noAutofocus: New task exists to take this text
            autoFocus={!home}
          />
          {mention !== undefined ? (
            <div
              id={listId}
              className={styles.mentions}
              role="listbox"
              aria-label={LIST_NAMES[mention.kind]}
            >
              <div className={styles.menuHeading} role="presentation">
                {LIST_NAMES[mention.kind]}
              </div>
              {listed.length === 0 ? (
                <div className={styles.mentionEmpty} role="status">
                  {noTemplates
                    ? "No templates yet."
                    : mention.kind === "/"
                      ? "No template matches."
                      : "No match."}
                  {noTemplates ? (
                    <button
                      type="button"
                      className={styles.link}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => navigate({ name: "templates" })}
                    >
                      Go to Templates
                    </button>
                  ) : null}
                </div>
              ) : null}
              {listed.map((option, index) => (
                <Fragment key={option.id}>
                  {option.app && listed[index - 1]?.app !== true ? (
                    <div className={styles.menuHeading} role="presentation">
                      Apps
                    </div>
                  ) : null}
                  {option.fill !== undefined && listed[index - 1]?.fill === undefined ? (
                    <div className={styles.menuHeading} role="presentation">
                      Fill-ins
                    </div>
                  ) : null}
                  <button
                    id={`${listId}-${index}`}
                    type="button"
                    tabIndex={-1}
                    role="option"
                    aria-selected={index === active}
                    className={styles.mention}
                    // Keeps the caret in the box.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pickMention(option)}
                  >
                    <span className={styles.itemIcon}>
                      {option.fill !== undefined ? (
                        <Braces size={14} aria-hidden />
                      ) : option.app ? (
                        <AppLogo app={option.name} size="sm" />
                      ) : mention.kind === "@" ? (
                        targetIcon(option.id)
                      ) : mention.kind === "#" ? (
                        <span className={styles.fileIcon}>
                          {typeLabel(
                            option.name,
                            library.find((known) => known.id === option.id)?.file.kind ?? "file",
                          )}
                        </span>
                      ) : (
                        <LayoutTemplate size={14} aria-hidden />
                      )}
                    </span>
                    <span className={styles.mentionText}>
                      {option.name}
                      <span>{option.note}</span>
                    </span>
                  </button>
                </Fragment>
              ))}
            </div>
          ) : null}
        </div>
        <PickedFiles files={attached} seesImages={seesImages} className={styles.files} />
        {profile !== undefined && picksAgent ? (
          <div className={styles.tokens}>
            <span className={styles.token}>
              <LayoutTemplate size={13} aria-hidden />
              {profile.name} template
              <button
                type="button"
                aria-label={`Stop using the ${profile.name} template`}
                onClick={() => setProfileId(undefined)}
              >
                <X size={12} aria-hidden />
              </button>
            </span>
          </div>
        ) : null}
        <div className={styles.bar}>
          <div className={styles.chips}>
            <AttachButton files={attached} library={library} className={fileStyles.attach} />
            <GoesToChip
              value={target}
              label={targetLabel}
              hasChief={chief !== undefined}
              onChange={setChosen}
            />
            {target === CHIEF ? null : department !== undefined ? (
              <DepartmentWorkspaceChip
                department={department}
                workspaces={workspaces}
                value={workspace?.id ?? department.workspaceId}
                onChange={setDepartmentWorkspaceId}
              />
            ) : (
              <WorkspacePicker
                value={workspace?.id}
                onChange={setWorkspaceId}
                chipClassName={`${styles.chip} ${styles.shrinks}`}
              />
            )}
            {picksAgent && settings !== undefined ? (
              <ModelChip
                value={settings}
                recent={choices.recentModels}
                onChange={changeSettings}
                triggerClassName={`${styles.chip} ${styles.shrinks}`}
              />
            ) : null}
            {picksAgent ? (
              <AskChip
                value={level}
                onChoose={gate.choose}
                note={`For this task only. New tasks start at ${AUTONOMY[defaultLevel].label}; change that in Settings.`}
              />
            ) : department !== undefined ? (
              <span className={`${styles.chip} ${styles.fixed}`} title="Set by the department">
                <ShieldCheck size={14} aria-hidden />
                <span className={styles.chipText}>{AUTONOMY[department.autonomy].label}</span>
              </span>
            ) : null}
            <OptionsChip
              value={options}
              onChange={(key, on) => setChangedOptions({ ...changedOptions, [key]: on })}
              {...(automation === undefined
                ? { sendResult: { on: sendResult, onChange: setSendResult } }
                : {})}
            />
          </div>
          {automation === undefined ? (
            <Button
              variant="primary"
              className={styles.start}
              disabled={!ready}
              busy={starting}
              onClick={start}
              title={
                noProvider
                  ? NO_PROVIDER
                  : "Enter starts, Shift+Enter adds a line. # adds a Library file, / a template."
              }
            >
              Start
              {starting ? null : <CornerDownLeft size={14} aria-hidden />}
            </Button>
          ) : null}
        </div>
      </div>
      {missing === undefined && (plan === null || automation !== undefined) ? null : (
        <div className={styles.below}>
          {missing === undefined ? (
            <span>{automation === undefined ? plan : null}</span>
          ) : (
            <span className={styles.missing}>
              {missing}
              {target === CHIEF && chief === undefined ? (
                <button
                  type="button"
                  className={styles.link}
                  onClick={() => navigate({ name: "chief" })}
                >
                  Add a chief
                </button>
              ) : null}
            </span>
          )}
        </div>
      )}
      {error === undefined ? null : (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {home || automation !== undefined ? null : <SamplePrompts onUse={fill} />}
      {gate.confirm}
    </div>
  );
}
