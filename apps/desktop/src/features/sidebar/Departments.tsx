import { LoaderCircle, Network, Plus, Users } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { type CSSProperties, memo, useMemo, useState } from "react";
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

// Past this many, the list shows a box to find one and a link to all of them on Team.
const SHOWN = 8;

type DepartmentState = Extract<RowStatus, "needs" | "working" | "review">;

const STATE_LABELS: Record<DepartmentState, string> = {
  needs: "Needs you",
  working: "Working",
  review: "To review",
};

// What a department is doing, from its tasks' statuses: asking wins over working over review.
// The same map while no dot changes, so the list skips the redraws its tasks' other news causes.
function useDepartmentStates(): Map<string, DepartmentState> {
  const items = useTaskItems(useNow());
  const states = new Map<string, DepartmentState>();
  for (const status of ["review", "working", "needs"] as const) {
    for (const item of items) if (item.status === status) states.set(item.team, status);
  }
  const key = [...states]
    .map(([id, state]) => `${id}:${state}`)
    .toSorted()
    .join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key names every state
  return useMemo(() => states, [key]);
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
        className={styles.mark}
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
  return <DepartmentList states={useDepartmentStates()} />;
}

// Each department in its lead's colour, with what it is doing and a one-click New task.
const DepartmentList = memo(function DepartmentList({
  states,
}: {
  states: Map<string, DepartmentState>;
}) {
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const hasChief = useApp((state) => state.chiefId !== undefined);
  const room = useApp((state) => (state.view.name === "office" ? state.view.room : undefined));
  const [find, setFind] = useState("");
  const all = Object.values(departments).toSorted((a, b) => a.name.localeCompare(b.name));
  const words = find.trim().toLowerCase();
  const matching = all.filter((department) => department.name.toLowerCase().includes(words));
  const shown = matching.slice(0, SHOWN);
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
      {all.length > SHOWN ? (
        <input
          className={styles.find}
          type="search"
          value={find}
          placeholder="Find a department"
          aria-label="Find a department"
          onChange={(event) => setFind(event.target.value)}
        />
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
                  className={styles.mark}
                  style={{ "--colour": lead?.colour ?? "#8f897f" } as CSSProperties}
                  aria-hidden
                >
                  {/\p{L}/u.exec(department.name)?.[0]?.toUpperCase()}
                </span>
                <span className={styles.text}>{department.name}</span>
                <StateMark state={states.get(department.id)} />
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
        </button>
      ) : null}
    </>
  );
});
