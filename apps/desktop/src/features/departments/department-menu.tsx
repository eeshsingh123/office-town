import { LayoutGrid, Pin, PinOff, Plus, Settings, Square, Trash2 } from "lucide-react";
import { navigate, useApp } from "../../store/app-store.ts";
import { teamAtWork } from "../../store/records.ts";
import { confirmed, type MenuAction, type MenuContent, MenuHeader } from "../../ui/ActionMenu.tsx";
import { Avatar } from "../../ui/Avatar.tsx";
import { taskName } from "../../ui/format.ts";
import { Parts } from "../../ui/Parts.tsx";
import { STATE_LABELS } from "../../ui/StatusIcon.tsx";
import { startNewTask } from "../new-task/start-new-task.ts";
import { selectRoom } from "../office/office-state.ts";
import { pin, pinnedNow, unpin } from "../office/pins.ts";
import { stopTeamAsk } from "../task/stop-asks.ts";
import { RemoveDepartmentDialog } from "./RemoveDepartmentDialog.tsx";
import { peopleLine } from "./team-line.ts";

// Read when the menu opens; Stop team asks first, as on the department's panel.
export function departmentMenu(departmentId: string): MenuContent | undefined {
  const { departments, agents, tasks, sessions } = useApp.getState();
  const department = departments[departmentId];
  if (department === undefined) return undefined;
  const members = Object.values(agents).filter((agent) => agent.departmentId === departmentId);
  const ids = members.map((agent) => agent.id);
  const pinned = pinnedNow();
  const allPinned = ids.length > 0 && ids.every((id) => pinned.includes(id));
  const latest = Object.values(tasks)
    .map((entry) => entry.task)
    .filter((task) => task.departmentId === departmentId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const working =
    latest !== undefined &&
    teamAtWork(
      latest,
      (tasks[latest.id]?.sessionIds ?? []).flatMap((id) => sessions[id] ?? []),
    );

  const actions: MenuAction[] = [
    { label: "Open", icon: LayoutGrid, run: () => selectRoom(departmentId) },
    {
      label: "New task here",
      icon: Plus,
      run: () => startNewTask(departmentId),
    },
    {
      label: "Department settings",
      icon: Settings,
      run: () => navigate({ name: "department", departmentId }),
    },
  ];
  if (ids.length > 0) {
    actions.push({
      label: allPinned ? "Unpin its agents" : "Pin its agents",
      icon: allPinned ? PinOff : Pin,
      run: () => (allPinned ? unpin(ids) : pin(ids)),
    });
  }
  if (working) {
    actions.push(
      confirmed(
        { label: "Stop team", icon: Square },
        stopTeamAsk(latest.id, "Stop team", taskName(latest)),
      ),
    );
  }
  // A team at work is stopped first; the core refuses it until then.
  actions.push({
    label: "Remove department",
    icon: Trash2,
    danger: true,
    disabled: working,
    ...(working ? { note: "Stop its task first" } : {}),
    dialog: (props) => <RemoveDepartmentDialog department={department} {...props} />,
  });
  const lead = agents[department.leadAgentId];
  return {
    header: (
      <MenuHeader
        face={<Avatar name={department.name} colour={lead?.colour ?? "var(--text-3)"} size={22} />}
        title={department.name}
        detail={
          <Parts
            parts={[peopleLine(members.length), working ? STATE_LABELS.working : STATE_LABELS.idle]}
          />
        }
      />
    ),
    actions,
  };
}
