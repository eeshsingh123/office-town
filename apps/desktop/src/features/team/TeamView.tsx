import type { AgentRecord, DepartmentRecord, TaskRecord } from "@office-town/contract";
import {
  CheckCheck,
  ChevronDown,
  Crown,
  type LucideIcon,
  Plus,
  Settings,
  UserPlus,
  Users,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { nameOf } from "../../store/agent-names.ts";
import {
  departmentStateOf,
  latestTaskOf,
  useDepartmentState,
  useLiveState,
} from "../../store/agents.ts";
import { type AppState, navigate, useApp } from "../../store/app-store.ts";
import { forSession, useKept } from "../../store/kept.ts";
import type { LiveState } from "../../trace/progress.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { ClearFilters } from "../../ui/ClearFilters.tsx";
import { EmptyState, NoMatch } from "../../ui/EmptyState.tsx";
import { FilterBar } from "../../ui/FilterBar.tsx";
import { taskName } from "../../ui/format.ts";
import { ModeMarks } from "../../ui/Marks.tsx";
import page from "../../ui/Page.module.css";
import { PageHeader } from "../../ui/PageHeader.tsx";
import { SearchBox } from "../../ui/SearchBox.tsx";
import { StatePill, StateTag } from "../../ui/StatusIcon.tsx";
import { TabRow } from "../../ui/TabRow.tsx";
import { selectRoom } from "../office/office-state.ts";
import { ModelTag } from "../profiles/ModelTag.tsx";
import { useModelName } from "../profiles/model-line.ts";
import { ProviderLogo } from "../providers/ProviderLogo.tsx";
import { useGoalCount } from "../task/goal-progress.ts";
import styles from "./Team.module.css";
import { useTeamFolds } from "./team-folds.ts";

// Past these, a count, so a big team keeps the row's shape.
const FACES = 4;

function Person({
  agent,
  departmentId,
  lead,
}: {
  agent: AgentRecord;
  departmentId: string;
  lead: boolean;
}) {
  const model = useModelName(agent.settings, agent.settings.model);
  const state = useLiveState(agent.id);
  const role = agent.role ?? (lead ? "Lead" : "Member");
  return (
    <li>
      <button
        type="button"
        className={`${styles.person} ${lead ? "" : styles.member}`}
        onClick={() => navigate({ name: "department", departmentId, member: agent.id })}
      >
        <span className={styles.who}>
          <Avatar name={nameOf(agent)} colour={agent.colour} size={24} />
          <span className={styles.role} title={role}>
            {role}
          </span>
          {lead && role.toLowerCase() !== "lead" ? (
            <span className={styles.leadChip}>Lead</span>
          ) : null}
        </span>
        <span className={styles.name}>{nameOf(agent)}</span>
        <span className={styles.model} title={model}>
          <ProviderLogo harness={agent.settings.harness} size="sm" />
          <span className={styles.modelName}>{model}</span>
        </span>
        <StateTag state={state} />
      </button>
    </li>
  );
}

// What the department is on, or what it last did.
function TaskLink({ task, working }: { task: TaskRecord | undefined; working: boolean }) {
  // A part of a chief's goal is named by the plan.
  const part = useApp((state) =>
    task?.parentTaskId === undefined
      ? undefined
      : Object.values(state.pieces).find((piece) => piece.pieceTaskId === task.id)?.title,
  );
  if (task === undefined) return <span className={styles.task} />;
  const name = part ?? taskName(task);
  return (
    <button
      type="button"
      className={styles.task}
      data-working={working}
      title={working ? name : `Last task: ${name}`}
      onClick={() => navigate({ name: "task", taskId: task.id })}
    >
      <span className={styles.taskName}>{name}</span>
    </button>
  );
}

function DepartmentCard({
  department,
  members,
  folded,
  onFold,
}: {
  department: DepartmentRecord;
  members: AgentRecord[];
  folded: boolean;
  onFold: () => void;
}) {
  const state = useDepartmentState(department.id);
  const task = useApp((state) => latestTaskOf(state, department.id)?.task);
  const count = useGoalCount(state === "idle" ? undefined : task?.id);
  const lead = members.find((agent) => agent.id === department.leadAgentId);
  const rest = members.filter((agent) => agent.id !== department.leadAgentId);
  const people = members.length === 1 ? "1 person" : `${members.length} people`;
  return (
    <article className={styles.department}>
      <header className={styles.departmentHead}>
        <button
          type="button"
          className={styles.fold}
          aria-expanded={!folded}
          aria-label={`${folded ? "Show" : "Hide"} ${department.name}'s people`}
          onClick={onFold}
        >
          <ChevronDown size={16} aria-hidden />
        </button>
        <button
          type="button"
          className={styles.openTeam}
          title={`Open ${department.name} in the office`}
          onClick={() => selectRoom(department.id)}
        >
          <Avatar name={department.name} colour={lead?.colour ?? "#4F5D75"} size={32} />
          <span className={styles.text}>
            <strong>{department.name}</strong>
            <span title={department.purpose}>{department.purpose ?? people}</span>
          </span>
        </button>
        <span className={styles.faces} title={people}>
          {members.slice(0, FACES).map((agent) => (
            <Avatar key={agent.id} name={nameOf(agent)} colour={agent.colour} size={24} />
          ))}
          {members.length > FACES ? <span>+{members.length - FACES}</span> : null}
        </span>
        <TaskLink task={task} working={state !== "idle"} />
        <span className={styles.modes}>
          <ModeMarks
            milestones={department.milestones}
            efficient={department.efficient}
            count={count}
          />
        </span>
        <StatePill state={state} />
        <Button
          variant="ghost"
          icon
          aria-label={`${department.name} settings`}
          title="Department settings"
          onClick={() => navigate({ name: "department", departmentId: department.id })}
        >
          <Settings size={16} aria-hidden />
        </Button>
      </header>
      {folded ? null : (
        <div className={styles.people}>
          <div className={styles.columns} aria-hidden>
            <span>Role</span>
            <span>Name</span>
            <span>Model</span>
            <span>Status</span>
          </div>
          <ul className={styles.rows}>
            {lead === undefined ? null : <Person agent={lead} departmentId={department.id} lead />}
            {rest.map((agent) => (
              <Person key={agent.id} agent={agent} departmentId={department.id} lead={false} />
            ))}
          </ul>
          <button
            type="button"
            className={styles.addPerson}
            onClick={() =>
              navigate({ name: "department", departmentId: department.id, member: "new" })
            }
          >
            <UserPlus size={14} aria-hidden />
            Add member
          </button>
        </div>
      )}
    </article>
  );
}

// The chief asks when one of its own sessions waits on the user, else works while a goal runs.
function chiefStateOf(state: AppState): LiveState | undefined {
  const { chiefId } = state;
  if (chiefId === undefined || state.agents[chiefId] === undefined) return undefined;
  const waiting = Object.values(state.waiting).some(
    ({ event }) => state.sessions[event.sessionId]?.agentId === chiefId,
  );
  if (waiting) return "waiting";
  const working = Object.values(state.tasks).some(
    ({ task }) => task.leadAgentId === chiefId && task.state === "working",
  );
  return working ? "working" : "idle";
}

// The chief's row, first in the list, only once one is set up.
function ChiefRow({ departments, state }: { departments: number; state: LiveState }) {
  const chief = useApp((state) =>
    state.chiefId === undefined ? undefined : state.agents[state.chiefId],
  );
  if (chief === undefined) return null;
  const across = departments === 1 ? "1 department" : `${departments} departments`;
  return (
    <li>
      <button
        type="button"
        className={`${styles.node} ${styles.chief}`}
        onClick={() => navigate({ name: "chief" })}
      >
        <Avatar name={nameOf(chief)} colour={chief.colour} size={32} />
        <span className={styles.text}>
          <strong>Chief</strong>
          <span className={styles.line}>
            <span>
              {nameOf(chief)} plans across {across}
            </span>
            <ModelTag settings={chief.settings} />
          </span>
        </span>
        <StatePill state={state} />
      </button>
    </li>
  );
}

type Tab = "all" | LiveState;

const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "waiting", label: "Needs you" },
  { value: "working", label: "Working" },
  { value: "idle", label: "Idle" },
];

// An empty tab with no search is not a failed search: say plainly what is not there.
const EMPTY_TAB: Record<Tab, { icon: LucideIcon; title: string; tone?: "good" }> = {
  all: { icon: Users, title: "No departments yet" },
  waiting: { icon: CheckCheck, title: "No department needs you", tone: "good" },
  working: { icon: Users, title: "No department is working" },
  idle: { icon: Users, title: "Every department is busy" },
};

const QUERY = forSession("team.query", "");
const TAB = forSession<Tab>("team.tab", "all");

export function TeamView() {
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const hasChief = useApp((state) => state.chiefId !== undefined);
  const chief = useApp((state) => state.agents[state.chiefId ?? ""]);
  const chiefState = useApp(chiefStateOf);
  const states = useApp(
    useShallow((state) =>
      Object.fromEntries(
        Object.keys(state.departments).map((id) => [id, departmentStateOf(state, id)]),
      ),
    ),
  );
  const [query, setQuery] = useKept(QUERY);
  const [tab, setTab] = useKept(TAB);
  const needle = query.trim().toLowerCase();
  const all = Object.values(departments).toSorted((a, b) => a.name.localeCompare(b.name));
  const { folded, toggle } = useTeamFolds(all.length);
  const membersOf = (department: DepartmentRecord) =>
    Object.values(agents)
      .filter((agent) => agent.departmentId === department.id)
      .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
  const matching = all.filter(
    (department) =>
      needle === "" ||
      [
        department.name,
        department.purpose ?? "",
        ...membersOf(department).flatMap((agent) => [nameOf(agent), agent.name, agent.role ?? ""]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle),
  );
  const inTab = (state: LiveState | undefined, one: Tab) => one === "all" || state === one;
  const shown = matching.filter((department) => inTab(states[department.id], tab));
  const chiefMatches =
    chief !== undefined && `Chief ${nameOf(chief)}`.toLowerCase().includes(needle);
  const chiefShown = chiefMatches && inTab(chiefState, tab);
  const countOf = (one: Tab) =>
    matching.filter((department) => inTab(states[department.id], one)).length +
    (chiefMatches && inTab(chiefState, one) ? 1 : 0);
  const empty = all.length === 0;

  return (
    <section className={page.page} aria-labelledby="team-title">
      <div className={styles.column}>
        <PageHeader
          id="team-title"
          title="Team"
          lead="Your departments, their people and your chief."
          actions={
            <>
              {empty || hasChief ? null : (
                <Button onClick={() => navigate({ name: "chief" })}>
                  <Crown size={14} aria-hidden />
                  Add a chief
                </Button>
              )}
              <Button variant="primary" onClick={() => navigate({ name: "new-department" })}>
                <Plus size={14} aria-hidden />
                New department
              </Button>
            </>
          }
        />

        {empty ? null : (
          <FilterBar
            tabs={
              <TabRow
                label="Show"
                tabs={TABS.map((one) => ({
                  ...one,
                  count: countOf(one.value),
                  urgent: one.value === "waiting" && countOf("waiting") > 0,
                }))}
                value={tab}
                onChange={setTab}
              />
            }
          >
            <SearchBox
              value={query}
              onChange={(value) => setQuery(value)}
              label="Search the team"
              placeholder="Search departments, roles and names"
            />
            <ClearFilters shown={query !== ""} onClear={() => setQuery("")} />
          </FilterBar>
        )}

        {empty && !hasChief ? (
          <EmptyState
            icon={Users}
            title="No departments yet"
            hint="Departments you add show up here."
          />
        ) : (
          <ul className={styles.list}>
            {chiefState !== undefined && (empty || chiefShown) ? (
              <ChiefRow departments={all.length} state={chiefState} />
            ) : null}
            {shown.map((department) => (
              <li key={department.id}>
                <DepartmentCard
                  department={department}
                  members={membersOf(department)}
                  folded={needle === "" && folded(department.id)}
                  onFold={() => toggle(department.id)}
                />
              </li>
            ))}
          </ul>
        )}
        {empty || chiefShown || shown.length > 0 ? null : needle === "" ? (
          <EmptyState {...EMPTY_TAB[tab]} />
        ) : (
          <NoMatch title="No department, role or name matches" hint="Try another word or tab." />
        )}
      </div>
    </section>
  );
}
