import { Settings, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../../api/client.ts";
import { nameOf } from "../../store/agent-names.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { useDraft } from "../../store/drafts.ts";
import { track } from "../../store/live.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { ConfirmDialog } from "../../ui/ConfirmDialog.tsx";
import { taskName } from "../../ui/format.ts";
import page from "../../ui/Page.module.css";
import { StatePill } from "../../ui/StatusIcon.tsx";
import { ModelTag } from "../profiles/ModelTag.tsx";
import { RequestCard } from "../requests/RequestCard.tsx";
import { TaskStatusOf, TaskStatusTag } from "../tasks/TaskStatusIcon.tsx";
import styles from "./Chief.module.css";
import { ChiefSetup } from "./ChiefSetup.tsx";
import { DepartmentList, DepartmentsFoot } from "./DepartmentList.tsx";
import { useChief } from "./use-chief.ts";

function GoalBox({ name }: { name: string }) {
  const [goal, setGoal] = useDraft("chief-goal", "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const give = async (event: FormEvent) => {
    event.preventDefault();
    const text = goal.trim();
    if (text === "" || sending) return;
    setSending(true);
    setError(undefined);
    try {
      const { task } = await api.startChiefTask(text);
      await track(task.id);
      setGoal("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
    setSending(false);
  };
  return (
    <form className={styles.goalBox} onSubmit={give} data-tour="chief-goal">
      <label htmlFor="chief-goal" className="visually-hidden">
        Give {name} a goal
      </label>
      <input
        id="chief-goal"
        className={styles.goalInput}
        value={goal}
        placeholder="Give it a goal, for example: launch a pricing page with the new plans"
        onChange={(change) => setGoal(change.target.value)}
      />
      <Button type="submit" variant="primary" disabled={goal.trim() === ""} busy={sending}>
        {`Give to ${name}`}
      </Button>
      {error === undefined ? null : (
        <p className={styles.goalError} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

// Removing is blocked while a goal runs or waits its turn.
function RemoveChief({ name, busy }: { name: string; busy: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="danger"
        onClick={() => setOpen(true)}
        disabled={busy}
        title={busy ? "Stop its goal first" : undefined}
      >
        <Trash2 size={14} aria-hidden />
        Remove
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Remove ${name}?`}
        description="Its past goals stay in Tasks and departments keep working. You can set up a new chief later. This cannot be undone."
        confirmLabel="Remove"
        onConfirm={async () => {
          await api.removeChief();
          useApp.setState({ chiefId: undefined });
          navigate({ name: "team" });
        }}
      />
    </>
  );
}

function ChiefHome() {
  const chief = useChief();
  const waiting = useApp((state) =>
    Object.values(state.waiting).find(
      ({ event }) => state.sessions[event.sessionId]?.agentId === chief?.record.id,
    ),
  );
  if (chief === undefined) return null;
  const { record, busy, current, queue } = chief;
  const rules = (record.settings.instructions ?? "")
    .split("\n")
    .filter((line) => line.trim() !== "");

  return (
    <section className={page.page} aria-labelledby="chief-title">
      <div className={styles.home}>
        <header className={styles.homeHead}>
          <Avatar name={nameOf(record)} colour={record.colour} size={56} />
          <div className={styles.homeName}>
            <div className={page.row}>
              <h1 id="chief-title" className={page.title}>
                {nameOf(record)}
              </h1>
              <StatePill state={waiting !== undefined ? "waiting" : busy ? "working" : "idle"} />
            </div>
            <span className={page.hint}>Chief</span>
          </div>
          <Button onClick={() => navigate({ name: "chief", edit: true })}>
            <Settings size={14} aria-hidden />
            Settings
          </Button>
        </header>

        <GoalBox name={nameOf(record)} />

        <div className={styles.homeGrid}>
          <div className={page.main}>
            <section
              className={`${page.panel} ${waiting !== undefined ? styles.needsYou : ""}`}
              aria-labelledby="now-title"
            >
              <span id="now-title" className={page.eyebrow}>
                {busy ? "Working on now" : current === undefined ? "Goals" : "Last goal"}
              </span>
              {current === undefined ? (
                <span className={page.hint}>No goals yet.</span>
              ) : (
                <>
                  <div className={styles.goalHead}>
                    <span className={page.panelTitle}>{taskName(current)}</span>
                    <TaskStatusOf taskId={current.id} />
                  </div>
                  {waiting === undefined ? null : (
                    <RequestCard key={waiting.event.id} event={waiting.event} />
                  )}
                  <div>
                    <Button onClick={() => navigate({ name: "task", taskId: current.id })}>
                      Open the goal
                    </Button>
                  </div>
                </>
              )}
            </section>
            {queue.length === 0 ? null : (
              <section className={page.panel} aria-labelledby="queue-title">
                <span id="queue-title" className={page.eyebrow}>
                  Up next: {queue.length === 1 ? "1 goal" : `${queue.length} goals`}
                </span>
                <ol className={styles.queue}>
                  {queue.map((task) => (
                    <li key={task.id}>
                      <span>{taskName(task)}</span>
                      <TaskStatusTag status="queued" />
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>

          <aside className={page.aside}>
            <section className={page.panel} aria-labelledby="departments-title">
              <span id="departments-title" className={page.eyebrow}>
                Departments it can use
              </span>
              <DepartmentList />
              <DepartmentsFoot />
            </section>
            <section className={page.panel} aria-labelledby="rules-title">
              <div className={page.sectionHead}>
                <span id="rules-title" className={page.eyebrow}>
                  Planning rules
                </span>
                <button
                  type="button"
                  className={styles.edit}
                  onClick={() => navigate({ name: "chief", edit: true })}
                >
                  Edit
                </button>
              </div>
              {rules.length === 0 ? (
                <span className={page.hint}>None yet.</span>
              ) : (
                <ul className={styles.rulesList}>
                  {rules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              )}
              {chief === undefined ? null : (
                <ModelTag settings={chief.record.settings} className={page.hint} />
              )}
            </section>
          </aside>
        </div>
        {/* Last on the page, away from Settings. */}
        <div>
          <RemoveChief name={nameOf(record)} busy={busy || queue.length > 0} />
        </div>
      </div>
    </section>
  );
}

export function ChiefView({ edit }: { edit: boolean }) {
  const chiefId = useApp((state) => state.chiefId);
  return chiefId === undefined || edit ? <ChiefSetup /> : <ChiefHome />;
}
