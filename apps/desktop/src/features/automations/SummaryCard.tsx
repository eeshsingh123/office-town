import type {
  AutomationRules,
  AutomationTask,
  EventSourceConfig,
  Trigger,
} from "@office-town/contract";
import { Clock, type LucideIcon, Send, ShieldCheck, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { useAutomations } from "../../store/automations.ts";
import { useWorkspaces } from "../../store/workspaces.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { useModelName } from "../profiles/model-line.ts";
import { usePlaces } from "../updates/places.ts";
import { holderArgs, useAppsOf, useHolder, useWho } from "./parts.tsx";
import styles from "./Setup.module.css";
import { promptOf } from "./task-form.ts";
import { everyText, folderName, runTime, whenText } from "./words.ts";

const list = (items: readonly string[]) => new Intl.ListFormat("en").format(items);

function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className={styles.fact}>
      <span className={styles.factIcon}>{icon}</span>
      <span>{children}</span>
    </li>
  );
}

const iconOf = (Icon: LucideIcon) => <Icon size={15} aria-hidden />;

function WhenFact({ trigger, next }: { trigger: Trigger; next: ReactNode }) {
  const all = useAutomations();
  if (trigger.kind === "after") {
    const name = all?.find((one) => one.id === trigger.automationId)?.name ?? "another automation";
    return (
      <Fact icon={iconOf(Clock)}>
        Runs after <b>{name}</b> {trigger.outcome === "done" ? "finishes well" : "ends"}
      </Fact>
    );
  }
  if (trigger.kind === "schedule") return <Fact icon={iconOf(Clock)}>{next}</Fact>;
  return <Fact icon={iconOf(Clock)}>{watchText(trigger.source, next)}</Fact>;
}

function watchText(source: EventSourceConfig, next: ReactNode): ReactNode {
  switch (source.kind) {
    case "check":
      return (
        <>
          Checks {source.app === undefined ? "its apps" : source.app.name}{" "}
          <b>{everyText(source.everyMinutes)}</b>
          {next === null ? null : <span className={styles.factNote}>{next}</span>}
        </>
      );
    case "folder":
      return (
        <>
          Watches <b>{folderName(source.path)}</b> for new files
        </>
      );
    case "github":
      return (
        <>
          Checks <b>{source.repo}</b> every 5 minutes
        </>
      );
    case "feed":
      return (
        <>
          Checks the feed <b>every 15 minutes</b>
        </>
      );
  }
}

function WhoFact({ task }: { task: AutomationTask }) {
  const who = useWho(task);
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const workspaces = useWorkspaces() ?? [];
  const settings =
    task.kind === "assistant" && "settings" in task.request.agent
      ? task.request.agent.settings
      : undefined;
  const model = useModelName(settings, settings?.model);
  const workspaceName = (id: string | undefined) =>
    workspaces.find((workspace) => workspace.id === id)?.name;
  if (task.kind === "chief") {
    return (
      <Fact icon={<Avatar name={who.name} colour={who.colour} size={18} />}>
        <b>{who.name}</b> plans each run across departments
      </Fact>
    );
  }
  if (task.kind === "department") {
    const department = departments[task.request.team.departmentId];
    const lead = department === undefined ? undefined : agents[department.leadAgentId];
    const place = workspaceName(task.request.team.workspaceId ?? department?.workspaceId);
    return (
      <Fact icon={<Avatar name={nameOf(lead) ?? who.name} colour={who.colour} size={18} />}>
        {nameOf(lead) ?? who.name} leads it
        {place === undefined ? null : (
          <>
            {" "}
            in <b>{place}</b>
          </>
        )}
      </Fact>
    );
  }
  const place = workspaceName(task.request.workspaceId);
  return (
    <Fact icon={<Avatar name={who.name} colour={who.colour} size={18} />}>
      {who.name} on <b>{model}</b>
      {place === undefined ? null : `, in ${place}`}
    </Fact>
  );
}

function AppsFact({ task, allowed }: { task: AutomationTask; allowed: readonly string[] }) {
  const [who, departmentId, harness] = holderArgs(task);
  const apps = useAppsOf(useHolder(who, departmentId, harness)).filter(({ key }) =>
    allowed.includes(key),
  );
  if (apps.length === 0) return null;
  return (
    <Fact icon={<AppLogo app={apps[0]?.logo ?? ""} size="sm" />}>
      Changes <b>{list(apps.map(({ name }) => name))}</b> without asking
    </Fact>
  );
}

function ResultsFact({ rules, library }: { rules: AutomationRules; library: boolean }) {
  const places = (usePlaces() ?? []).filter((place) => rules.sendTo?.includes(place.id) === true);
  const names = [
    ...places.map((place) => place.name),
    ...(rules.saveResult && library ? ["the Library"] : []),
  ];
  return (
    <Fact icon={iconOf(Send)}>
      {names.length === 0 ? (
        "Results stay in its tasks"
      ) : (
        <>
          Results go to <b>{list(names)}</b>
        </>
      )}
      {rules.review ? <span className={styles.factNote}>You review each run first</span> : null}
    </Fact>
  );
}

// The sentence a list row shows: "Every Monday at 9:00, the Content team runs Weekly report."
function useSentence(name: string, task: AutomationTask, trigger: Trigger): string {
  const all = useAutomations();
  const who = useWho(task);
  const when = whenText(trigger, (id) => all?.find((one) => one.id === id)?.name);
  // "Assistant" is a kind, not a name, so it reads "an assistant".
  const doer = task.kind === "assistant" && who.name === "Assistant" ? "an assistant" : who.name;
  return `${when}, ${doer} runs ${name.trim() || "this automation"}.`;
}

function Sentence({
  name,
  task,
  trigger,
}: {
  name: string;
  task: AutomationTask;
  trigger: Trigger;
}) {
  return <p className={styles.sentence}>{useSentence(name, task, trigger)}</p>;
}

// What a saved automation does, built from its own parts so it is always true. The setup page
// shows it as "What you'll get"; an automation's page as "How it's set up" (D-143).
export function SummaryCard({
  title,
  action,
  name,
  task,
  trigger,
  rules,
  next,
  children,
}: {
  title: string;
  action?: ReactNode;
  name: string;
  task: AutomationTask | undefined;
  trigger: Trigger | undefined;
  rules: AutomationRules;
  // The first or next run, or a note on the first check.
  next?: string | undefined;
  children?: ReactNode;
}) {
  const nextText =
    trigger?.kind === "schedule" ? (
      next === undefined ? (
        "No run is coming up"
      ) : (
        <>
          Next run <b>{runTime(next)}</b>
        </>
      )
    ) : (
      (next ?? null)
    );
  return (
    <section className={styles.summary} aria-label={title}>
      <div className={styles.summaryHead}>
        <h2 className={styles.summaryTitle}>{title}</h2>
        {action}
      </div>
      {task === undefined || trigger === undefined ? (
        <p className={styles.sentence}>{name.trim() || "Your automation"}</p>
      ) : (
        <Sentence name={name} task={task} trigger={trigger} />
      )}
      {task === undefined ? null : <p className={styles.summaryPrompt}>{promptOf(task)}</p>}
      <ul className={styles.facts}>
        {trigger === undefined ? null : <WhenFact trigger={trigger} next={nextText} />}
        {task === undefined ? null : <WhoFact task={task} />}
        <Fact icon={iconOf(rules.decisions === "auto" ? Sparkles : ShieldCheck)}>
          {rules.decisions === "auto" ? (
            <>
              <b>Auto:</b> decides on its own
            </>
          ) : (
            <>
              Plans and questions <b>wait for you</b>
            </>
          )}
        </Fact>
        {task === undefined ? null : (
          <AppsFact task={task} allowed={rules.appsWithoutAsking ?? []} />
        )}
        <ResultsFact rules={rules} library={task?.kind !== "chief"} />
      </ul>
      {children}
    </section>
  );
}
