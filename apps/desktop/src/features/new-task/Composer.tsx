import type {
  Autonomy,
  ProfileRecord,
  RoleSettings,
  StartTaskRequest,
} from "@office-town/contract";
import {
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  LayoutTemplate,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  Fragment,
  type KeyboardEvent,
  memo,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { api } from "../../api/client.ts";
import { nameOf } from "../../store/agent-names.ts";
import { navigate, useApp, type View } from "../../store/app-store.ts";
import { clearDrafts, fits, ignoreDraft, useDraft } from "../../store/drafts.ts";
import { type Keep, useKept } from "../../store/kept.ts";
import { track } from "../../store/live.ts";
import { useTemplates } from "../../store/templates.ts";
import { defaultWorkspace, useWorkspaces } from "../../store/workspaces.ts";
import { useActiveOptionInView } from "../../ui/active-option.ts";
import { AUTONOMY } from "../../ui/autonomy.ts";
import { Button } from "../../ui/Button.tsx";
import { useBypassGate } from "../../ui/BypassDialog.tsx";
import { taskName } from "../../ui/format.ts";
import { looksLikeMarkdown, MarkdownPreview } from "../../ui/MarkdownField.tsx";
import fileStyles from "../attachments/Attachments.module.css";
import { sizeText, typeLabel } from "../attachments/kinds.ts";
import { AttachButton, PickedFiles } from "../attachments/PickedFiles.tsx";
import { useAttachments } from "../attachments/use-attachments.ts";
import { useSeesImages } from "../attachments/use-sees-images.ts";
import { appTags, TagLayer, tagOf, useTaggableApps } from "../chat/Tags.tsx";
import { useChief } from "../chief/use-chief.ts";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { keptLevel } from "../departments/team-form.ts";
import { ImproveButton, ImprovePanel, useImprove } from "../drafts/Improve.tsx";
import { useLibrary } from "../library/library.ts";
import { selectAgent } from "../office/office-state.ts";
import { useGoneModel, useGoneWords } from "../profiles/GoneModel.tsx";
import { useReadyHarnesses } from "../ready-made/models.ts";
import { createFromForm, readyForm } from "../ready-made/ready-form.ts";
import { openStarter, StarterList } from "../starters/StarterList.tsx";
import { blanksIn, starterById } from "../starters/starters.ts";
import { useBlanks } from "../starters/use-blanks.ts";
import {
  modesFor,
  startsUpdates,
  type TaskOption,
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
import { ModeChips } from "./ModeChips.tsx";
import { ModelChip } from "./ModelChip.tsx";
import { NO_PROVIDER, NoProvider, useNoProvider } from "./NoProvider.tsx";
import { OptionsChip } from "./OptionsChip.tsx";
import {
  CHIEF,
  type Mention,
  mentionAt,
  PROPOSE,
  readyTeamIn,
  SOLO,
  STARTER_DRAFT,
  TARGET_DRAFT,
  TASK_DRAFT,
  withoutMention,
} from "./targets.ts";
import { useBusyDepartments } from "./use-targets.ts";

const MAX_HEIGHT = 320;
const PROJECT_FIRST = "This job works on your own project.";
const FILL_IN = "Fill in the marked parts, then press Start. Tab goes to the next one.";

// Choices saved before D-111 can hold a level; it is the task's own pick, so it is dropped.
function keptChoices(saved: unknown): HarnessChoices | undefined {
  if (!fits(saved, { environment: { kind: "" }, recentModels: [] })) return undefined;
  const { autonomy: _, ...choices } = saved as HarnessChoices;
  return choices;
}

type Handed = Extract<View, { name: "new-task" }>;

// What another page asked for, such as a tutorial's task for an assistant.
const handedTarget = (handed: Handed | undefined) => (handed?.who === "one" ? SOLO : undefined);

// Whether the less used choices show in the box.
const MORE: Keep<boolean> = { name: "task-box-more", lasts: "saved", start: false };

interface Option {
  id: string;
  name: string;
  note: string;
  // An app to tag in the text, listed under "@" after who does it.
  app?: true;
}

const LIST_NAMES: Record<Mention["kind"], string> = {
  "@": "Who does it",
  "#": "From the Library",
  "/": "Use a template",
};

interface ComposerProps {
  // Home lists its own recent tasks, so the box comes alone there.
  home?: boolean;
}

// Every choice is a chip filled with the last one used, so most tasks need only the text.
export const Composer = memo(function Composer({ home = false }: ComposerProps) {
  const harnesses = useApp((state) => state.harnesses);
  const departments = useApp((state) => state.departments);
  const handed = useApp((state) => (state.view.name === "new-task" ? state.view : undefined));
  const [remembered] = useState(loadRemembered);
  // What another page handed over wins over what was left in the box.
  const handedTo = handedTarget(handed);
  const [chosen, setChosen] = useDraft(
    TARGET_DRAFT,
    handedTo ?? remembered.target ?? SOLO,
    handedTo === undefined ? undefined : ignoreDraft,
  );
  const [harness, setHarness] = useDraft(`${TASK_DRAFT}.harness`, remembered.harness);
  const [profileId, setProfileId] = useDraft(
    `${TASK_DRAFT}.profileId`,
    handed?.templateId ?? remembered.profileId,
  );
  const [choices, setChoices] = useDraft<HarnessChoices>(
    `${TASK_DRAFT}.choices`,
    (remembered.harness && keptChoices(remembered.byHarness[remembered.harness])) ||
      DEFAULT_CHOICES,
    keptChoices,
  );
  // Only when the user picked one for this task; otherwise Settings' default (D-111).
  const [pickedLevel, setPickedLevel] = useDraft<Autonomy | undefined>(
    `${TASK_DRAFT}.level`,
    undefined,
    (saved) => (typeof saved === "string" ? keptLevel(saved as Autonomy) : undefined),
  );
  const defaultLevel = useDefaultLevel();
  const [prompt, setPrompt] = useDraft(
    `${TASK_DRAFT}.prompt`,
    handed?.prompt ?? "",
    handed?.prompt === undefined ? undefined : ignoreDraft,
  );
  const [starterId, setStarterId] = useDraft<string | undefined>(
    STARTER_DRAFT,
    undefined,
    (saved) => (typeof saved === "string" ? saved : undefined),
  );
  const starter = starterById(starterId);
  const [more, setMore] = useKept(MORE);
  const improve = useImprove({ kind: "task", value: prompt, onChange: setPrompt });
  // Markdown, such as from Improve, reads formatted while the box is not being typed in.
  const [focused, setFocused] = useState(!home);
  const reading = !focused && looksLikeMarkdown(prompt);
  const [workspaceId, setWorkspaceId] = useDraft(
    `${TASK_DRAFT}.workspaceId`,
    remembered.workspaceId,
  );
  const [departmentWorkspaceId, setDepartmentWorkspaceId] = useDraft<string | undefined>(
    `${TASK_DRAFT}.departmentWorkspaceId`,
    undefined,
  );
  // Only what the user changed for this task; the rest follows Settings.
  const [changedOptions, setChangedOptions] = useDraft<Partial<TaskOptions>>(
    `${TASK_DRAFT}.options`,
    {},
  );
  const defaults = useTaskDefaults();
  const [sendResult, setSendResult] = useDraft(`${TASK_DRAFT}.sendResult`, false);
  const started = { ...changedOptions, ...(sendResult ? { sendResult: true } : {}) };
  const pickOption = (key: TaskOption, on: boolean | undefined) => {
    const { [key]: _, ...rest } = changedOptions;
    setChangedOptions(on === undefined ? rest : { ...rest, [key]: on });
  };
  const [mention, setMention] = useState<Mention>();
  const [highlight, setHighlight] = useState(0);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>();
  const box = useRef<HTMLTextAreaElement>(null);
  const attached = useAttachments(`${TASK_DRAFT}.files`);
  const agents = useApp((state) => state.agents);

  const chief = useChief();
  const readyHarnesses = useReadyHarnesses();
  const busy = useBusyDepartments();
  const templates = useTemplates();
  const loaded = useWorkspaces();
  const workspaces = loaded ?? [];

  // A department removed since it was last chosen falls back to an assistant.
  // A ready-made team is the department it became, once there is one.
  const readyTeam = readyTeamIn(chosen);
  const made = Object.values(departments).find((known) => known.name === readyTeam?.name);
  const newTeam = made === undefined ? readyTeam : undefined;
  const target =
    made !== undefined
      ? made.id
      : newTeam !== undefined ||
          chosen === SOLO ||
          chosen === CHIEF ||
          chosen === PROPOSE ||
          departments[chosen] !== undefined
        ? chosen
        : SOLO;
  const department = departments[target];
  const proposing = target === PROPOSE;
  const modes = modesFor(
    target === CHIEF
      ? "chief"
      : (department ?? (proposing || newTeam !== undefined ? "new-team" : "assistant")),
    defaults,
  );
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
  const gate = useBypassGate(
    level,
    setPickedLevel,
    proposing || newTeam !== undefined ? "the team" : "this assistant",
  );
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
  // Nothing starts on a model that is gone until another is picked (D-155).
  const starters =
    department === undefined
      ? reader === undefined
        ? []
        : [reader]
      : Object.values(agents)
          .filter((agent) => agent.departmentId === department.id)
          .map((agent) => agent.settings);
  const goneWords = useGoneWords(useGoneModel(starters));
  const gone =
    goneWords === undefined
      ? undefined
      : `${goneWords.model} is no longer offered by ${goneWords.app}. Pick another model to keep working.`;
  const blanks = goal === "" ? [] : blanksIn(prompt, starter);
  const needsProject =
    goal !== "" &&
    starter?.job.kind === "task" &&
    starter.job.needsProject === true &&
    workspace?.kind === "scratch";
  const missing =
    gone !== undefined
      ? gone
      : target === CHIEF
        ? chief === undefined
          ? "Add a chief first."
          : undefined
        : department !== undefined
          ? busy.has(department.id)
            ? `${department.name} is busy with another task. It takes one at a time.`
            : needsProject
              ? PROJECT_FIRST
              : blanks.length > 0
                ? FILL_IN
                : undefined
          : workspace === undefined && loaded !== undefined
            ? "Choose a workspace."
            : needsProject
              ? PROJECT_FIRST
              : blanks.length > 0
                ? FILL_IN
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
      const keep = (startedBy = target) => {
        clearDrafts(TASK_DRAFT);
        if (description === undefined) return;
        remember({
          harness: description.harness,
          choices,
          target: startedBy,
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
      // The starter's team becomes a department first, so it is there for the next task too.
      const created =
        newTeam === undefined || workspace === undefined
          ? undefined
          : await createFromForm(
              {
                ...(await readyForm(newTeam, readyHarnesses, description.harness, [])),
                autonomy: level,
              },
              [workspace.id],
            );
      const teamId = created?.id ?? department?.id;
      const session =
        teamId !== undefined
          ? await api.startTeamTask({
              goal,
              team: {
                departmentId: teamId,
                workspaceId: created === undefined ? goalWorkspaceId : workspace?.id,
              },
              ...files,
              // The new team has no choices of its own yet, so it takes those shown.
              ...(created === undefined ? {} : modes),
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
      keep(created?.id);
      await track(session.taskId);
      navigate({ name: "task", taskId: session.taskId });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setStarting(false);
    }
  };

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
      .filter((known) => !busy.has(known.id))
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map((known) => ({ id: known.id, name: known.name, note: "Department" })),
    { id: PROPOSE, name: "A new department", note: "Propose a new department for this task" },
    ...(chief === undefined
      ? []
      : [
          {
            id: CHIEF,
            name: nameOf(chief.record),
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
      ? [...people, ...appOptions]
      : kind === "#"
        ? libraryOptions
        : (templates ?? []).map((known) => ({ id: known.id, name: known.name, note: known.role }));
  const matching = (found: Mention) =>
    optionsOf(found.kind).filter((option) => option.name.toLowerCase().includes(found.query));
  const listed: Option[] = mention === undefined ? [] : matching(mention);
  const active = Math.min(highlight, listed.length - 1);
  const listId = useId();
  useActiveOptionInView(
    mention === undefined || listed.length === 0 ? undefined : `${listId}-${active}`,
  );
  const noTemplates = mention?.kind === "/" && (templates ?? []).length === 0;

  const pickMention = (option: Option) => {
    const { id } = option;
    const element = box.current;
    if (mention === undefined || element === null) return;
    if (option.app) {
      const written = `${tagOf(option.name)} `;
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

  const filling = useBlanks({ text: prompt, blanks, field: box, filledBy: handed });
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention === undefined && filling.onKeyDown(event)) return;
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
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void start();
    }
  };

  const targetLabel =
    target === SOLO
      ? "Assistant"
      : target === CHIEF
        ? (nameOf(chief?.record) ?? "Chief")
        : proposing
          ? "New department"
          : (newTeam?.name ?? department?.name ?? "");
  let plan: ReactNode = null;
  if (target === CHIEF) {
    plan =
      chief === undefined ? null : chief.busy && chief.current !== undefined ? (
        <>
          <b>{nameOf(chief.record)}</b> is busy with "{taskName(chief.current)}". This goal starts
          after it.
        </>
      ) : (
        <>You approve the plan before any work starts.</>
      );
  } else if (newTeam !== undefined) {
    plan = (
      <>
        <b>{newTeam.name}</b> is {newTeam.who.replace(/^A /, "a ")}. It joins your departments when
        you press Start.
      </>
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
          {reading ? (
            <MarkdownPreview
              text={prompt}
              label="your task"
              className={styles.prompt}
              onOpen={() => {
                setFocused(true);
                requestAnimationFrame(() => {
                  box.current?.focus();
                  box.current?.setSelectionRange(prompt.length, prompt.length);
                });
              }}
            />
          ) : (
            <TagLayer field={box} text={prompt} tags={appTags(apps)} blanks={blanks} />
          )}
          <textarea
            hidden={reading}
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
              if (event.target.value.trim() === "") setStarterId(undefined);
              const found = mentionAt(event.target.value, event.target.selectionStart);
              // "#" with no Library file to match is plain text, such as "issue #12".
              setMention(found?.kind === "#" && matching(found).length === 0 ? undefined : found);
              setHighlight(0);
            }}
            onKeyDown={onKeyDown}
            onClick={filling.onClick}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setMention(undefined);
              setFocused(false);
            }}
            onPaste={attached.onPaste}
            placeholder="Describe the task. Type @ to choose who does it or tag an app."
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
                      {option.app ? (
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
            ) : more || needsProject || workspace?.kind !== "scratch" ? (
              <WorkspacePicker
                value={workspace?.id}
                onChange={setWorkspaceId}
                chipClassName={`${styles.chip} ${styles.shrinks}`}
              />
            ) : null}
            {picksAgent && settings !== undefined ? (
              <ModelChip
                value={settings}
                recent={choices.recentModels}
                onChange={changeSettings}
                triggerClassName={`${styles.chip} ${styles.shrinks}`}
              />
            ) : null}
            {(picksAgent || newTeam !== undefined) && (more || level !== defaultLevel) ? (
              <AskChip
                value={level}
                onChoose={gate.choose}
                note={`For this task only. New tasks start at ${AUTONOMY[defaultLevel].label}; change that in Settings.`}
              />
            ) : department !== undefined && more ? (
              <span className={`${styles.chip} ${styles.fixed}`} title="Set by the department">
                <ShieldCheck size={14} aria-hidden />
                <span className={styles.chipText}>{AUTONOMY[department.autonomy].label}</span>
              </span>
            ) : null}
            <ModeChips base={modes} picked={changedOptions} onPick={pickOption} />
            {more || sendResult || changedOptions.updates !== undefined ? (
              <OptionsChip
                updates={{
                  on:
                    changedOptions.updates ??
                    startsUpdates(defaults, changedOptions.efficient ?? modes.efficient),
                  onChange: (on) => pickOption("updates", on),
                }}
                sendResult={{ on: sendResult, onChange: setSendResult }}
              />
            ) : null}
            <button
              type="button"
              className={`${styles.chip} ${styles.chipOff}`}
              aria-expanded={more}
              title={
                more
                  ? "Hide the folder, permission and task options"
                  : "Folder, permission and task options"
              }
              onClick={() => setMore(!more)}
            >
              {more ? (
                <>
                  <ChevronLeft size={13} aria-hidden />
                  Show less
                </>
              ) : (
                <>
                  <SlidersHorizontal size={14} aria-hidden />
                  More options
                  <ChevronRight size={13} aria-hidden />
                </>
              )}
            </button>
          </div>
          <div className={styles.ends}>
            {goal === "" ? null : <ImproveButton improve={improve} withModel={more} />}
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
          </div>
        </div>
      </div>
      {missing === undefined && plan === null ? null : (
        <div className={styles.below}>
          {missing === undefined ? (
            <span>{plan}</span>
          ) : (
            <span className={missing === FILL_IN ? undefined : styles.missing}>
              {missing}
              {needsProject ? (
                <WorkspacePicker
                  value={workspace?.id}
                  onChange={setWorkspaceId}
                  trigger={
                    <button type="button" className={styles.link}>
                      Choose the project folder
                    </button>
                  }
                  exclude={[workspace?.id ?? ""]}
                />
              ) : null}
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
      <ImprovePanel improve={improve} />
      {error === undefined ? null : (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {home ? null : <StarterList onPick={openStarter} />}
      {gate.confirm}
    </div>
  );
});
