import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect } from "react";
import { nameOf } from "../../store/agent-names.ts";
import { type AppState, goBack, goForward, useApp, type Visit } from "../../store/app-store.ts";
import { taskName } from "../../ui/format.ts";
import { backKeys, forwardKeys, isBackOrForward } from "../../ui/system.ts";
import styles from "./Sidebar.module.css";

const PAGES: Record<string, string> = {
  home: "Home",
  "new-task": "New task",
  "new-department": "New department",
  team: "Team",
  chief: "Chief",
  "needs-you": "Needs you",
  feed: "Feed",
  tasks: "Tasks",
  templates: "Templates",
  workspaces: "Workspaces",
  usage: "Usage",
  you: "Your profile",
};

function visitLabel({ view, selection }: Visit, state: AppState): string {
  switch (view.name) {
    case "office": {
      const room =
        view.room === "open"
          ? "Open floor"
          : view.room === undefined
            ? undefined
            : state.departments[view.room]?.name;
      const [only] = selection;
      const agent =
        selection.length > 1
          ? `${selection.length} agents`
          : only === undefined
            ? undefined
            : nameOf(state.agents[only]);
      return ["Office", room, agent].filter(Boolean).join(", ");
    }
    case "task": {
      const task = state.tasks[view.taskId]?.task;
      return task === undefined ? "Task" : taskName(task);
    }
    case "department":
      return state.departments[view.departmentId]?.name ?? "Department";
    case "workspace":
      return state.workspaces?.find((one) => one.id === view.workspaceId)?.name ?? "Workspace";
    default:
      return PAGES[view.name] ?? "Previous screen";
  }
}

// The system's Back and Forward keys and the mouse's side buttons, as in a browser.
export function useHistoryKeys(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const way = isBackOrForward(event);
      if (way === undefined) return;
      if (way === "back") goBack();
      else goForward();
      event.preventDefault();
    };
    const onMouseUp = (event: MouseEvent) => {
      if (event.button === 3) goBack();
      else if (event.button === 4) goForward();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);
}

export function HistoryButtons() {
  const back = useApp((state) => {
    const last = state.back.at(-1);
    return last === undefined ? undefined : visitLabel(last, state);
  });
  const forward = useApp((state) => {
    const [next] = state.forward;
    return next === undefined ? undefined : visitLabel(next, state);
  });
  return (
    <span className={styles.history}>
      <button
        type="button"
        className={styles.collapse}
        onClick={goBack}
        disabled={back === undefined}
        aria-label={back === undefined ? "Back" : `Back to ${back}`}
        title={back === undefined ? `Back (${backKeys})` : `Back to ${back} (${backKeys})`}
      >
        <ArrowLeft size={16} aria-hidden />
      </button>
      <button
        type="button"
        className={styles.collapse}
        onClick={goForward}
        disabled={forward === undefined}
        aria-label={forward === undefined ? "Forward" : `Forward to ${forward}`}
        title={
          forward === undefined
            ? `Forward (${forwardKeys})`
            : `Forward to ${forward} (${forwardKeys})`
        }
      >
        <ArrowRight size={16} aria-hidden />
      </button>
    </span>
  );
}

// Back and forward, in one thin row above every page.
export function HistoryRow() {
  return (
    <div className={styles.historyRow}>
      <HistoryButtons />
    </div>
  );
}
