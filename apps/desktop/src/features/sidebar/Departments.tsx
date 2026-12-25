import type { DepartmentRecord } from "@office-town/contract";
import { ChevronRight, LoaderCircle, Network, Plus, Users } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { type CSSProperties, memo, useMemo } from "react";
import { navigate, useApp } from "../../store/app-store.ts";
import { ContextMenu } from "../../ui/ActionMenu.tsx";
import menu from "../../ui/Menu.module.css";
import { useNow } from "../../ui/use-now.ts";
import { departmentMenu } from "../departments/department-menu.tsx";
import { startNewTask } from "../new-task/start-new-task.ts";
import { selectRoom } from "../office/office-state.ts";
import type { RowStatus } from "../tasks/task-list.ts";
import { useTaskItems } from "../tasks/use-items.ts";
import styles from "./Sidebar.module.css";

// Past this many, the list keeps the busiest and links to all of them on Team.
const SHOWN = 8;

type DepartmentState = Extract<RowStatus, "needs" | "working" | "review">;

const STATE_LABELS: Record<DepartmentState, string> = {
  needs: "Needs you",
  working: "Working",
  review: "To review",
};

interface Activity {
  // What each department is doing: asking wins over working over review.
  states: Map<string, DepartmentState>;
  // Departments by their newest task, latest first.
  recent: string[];
}

// Read from the tasks. The same object while neither changes, so the list skips the redraws its
// tasks' other news causes.
function useActivity(): Activity {
  const items = useTaskItems(useNow());
  const states = new Map<string, DepartmentState>();
  for (const status of ["review", "working", "needs"] as const) {
    for (const item of items) if (item.status === status) states.set(item.team, status);
  }
  const newest = items.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  const recent = [...new Set(newest.map((item) => item.team))];
  const key = JSON.stringify([[...states].toSorted(), recent]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key names every state and team
  return useMemo(() => ({ states, recent }), [key]);
}

// The few worth a place when there are many: the open one, those that need the user or work, then
// those used last. Still listed by name, so a department keeps its place while it stays.
function busiest(
  all: DepartmentRecord[],
  { states, recent }: Activity,
  room: string | undefined,
): DepartmentRecord[] {
  if (all.length <= SHOWN) return all;
  const rank = ({ id }: DepartmentRecord) => {
    if (id === room) return -3;
    if (states.get(id) === "needs") return -2;
    if (states.get(id) === "working") return -1;
    const used = recent.indexOf(id);
    return used === -1 ? recent.length : used;
  };
  const kept = new Set(all.toSorted((a, b) => rank(a) - rank(b)).slice(0, SHOWN));
  return all.filter((department) => kept.has(department));
}

function StateMark({ state }: { state: DepartmentState | undefined }) {
  if (state === undefined) return null;
  const label = STATE_LABELS[state];
  if (state === "working") {
    return <LoaderCircle size={12} className={`${styles.stateWorking} spin`} aria-label={label} />;
  }
  return (
    <span
      role="img"
      aria-label={label}
      className={`${styles.stateDot} ${state === "needs" ? styles.stateNeeds : styles.stateReview}`}
    />
  );
}

// Shown once a chief exists, apart from the departments it plans across; it spins while one of
// its goals is at work.
function ChiefEntry() {
  const chief = useApp((state) =>
    state.chiefId === undefined ? undefined : state.agents[state.chiefId],
  );
  const current = useApp((state) => state.view.name === "chief");
  const working = useApp((state) =>
    Object.values(state.tasks).some(
      ({ task }) =>
        state.chiefId !== undefined &&
        task.leadAgentId === state.chiefId &&
        task.state === "working",
    ),
  );
  if (chief === undefined) return null;
  return (
    <button
      type="button"
      className={styles.nav}
      aria-current={current ? "page" : undefined}
      onClick={() => navigate({ name: "chief" })}
    >
      <span
        className={`${styles.mark} centred`}
        style={{ "--colour": chief.colour } as CSSProperties}
        aria-hidden
      >
        <Network size={11} />
      </span>
      <span className={styles.text}>Chief</span>
      {working ? (
        <LoaderCircle size={12} className={`${styles.stateWorking} spin`} aria-label="Working" />
      ) : null}
    </button>
  );
}

// Adds a department; the chief is offered too once a department exists and there is no chief.
function AddMenu({ withChief }: { withChief: boolean }) {
  if (!withChief) {
    return (
      <button
        type="button"
        className={styles.labelButton}
        aria-label="New department"
        title="New department"
        onClick={() => navigate({ name: "new-department" })}
      >
        <Plus size={14} aria-hidden />
      </button>
    );
  }
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className={styles.labelButton} aria-label="Add to your team">
          <Plus size={14} aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={menu.surface} align="start" sideOffset={4}>
          <DropdownMenu.Item
            className={`${menu.item} ${styles.addItem}`}
            onSelect={() => navigate({ name: "new-department" })}
          >
            <Users size={15} aria-hidden />
            New department
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={`${menu.item} ${styles.addItem}`}
            onSelect={() => navigate({ name: "chief" })}
          >
            <Network size={15} aria-hidden />
            Add a chief
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function Departments() {
  return <DepartmentList activity={useActivity()} />;
}

// Each department in its lead's colour, with what it is doing and a one-click New task.
const DepartmentList = memo(function DepartmentList({ activity }: { activity: Activity }) {
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const hasChief = useApp((state) => state.chiefId !== undefined);
  const room = useApp((state) => (state.view.name === "office" ? state.view.room : undefined));
  const all = Object.values(departments).toSorted((a, b) => a.name.localeCompare(b.name));
  const shown = busiest(all, activity, room);
  return (
    <>
      <div className={`${styles.label} ${styles.labelRow}`}>
        Departments
        <AddMenu withChief={all.length > 0 && !hasChief} />
      </div>
      <ChiefEntry />
      {all.length === 0 && !hasChief ? (
        <span className={styles.none}>No departments yet</span>
      ) : null}
      {shown.map((department) => {
        const lead = agents[department.leadAgentId];
        return (
          <ContextMenu key={department.id} menu={() => departmentMenu(department.id)}>
            <div className={styles.department}>
              <button
                type="button"
                className={styles.nav}
                aria-current={room === department.id ? "page" : undefined}
                onClick={() => selectRoom(department.id)}
              >
                <span
                  className={`${styles.mark} centred`}
                  style={{ "--colour": lead?.colour ?? "#8f897f" } as CSSProperties}
                  aria-hidden
                >
                  {/\p{L}/u.exec(department.name)?.[0]?.toUpperCase()}
                </span>
                <span className={styles.text} title={department.name}>
                  {department.name}
                </span>
                <StateMark state={activity.states.get(department.id)} />
              </button>
              <button
                type="button"
                className={styles.departmentNew}
                aria-label={`New task for ${department.name}`}
                title="New task"
                onClick={() => startNewTask(department.id)}
              >
                <Plus size={14} aria-hidden />
              </button>
            </div>
          </ContextMenu>
        );
      })}
      {all.length > SHOWN ? (
        <button type="button" className={styles.all} onClick={() => navigate({ name: "team" })}>
          All {all.length} departments
          <ChevronRight size={13} aria-hidden />
        </button>
      ) : null}
    </>
  );
});
