import type { RoleSettings } from "@office-town/contract";
import { AppWindow, Cpu, ExternalLink, Folder, FolderGit2, Info } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { shell } from "../../shell.ts";
import { nameAndKind } from "../../store/agent-names.ts";
import { type Agent, runsOn, stateOf, useWaitingSessions } from "../../store/agents.ts";
import { navigate, useApp, useHarnessName } from "../../store/app-store.ts";
import { isOpen } from "../../store/records.ts";
import { useWorkspaces } from "../../store/workspaces.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { compactCount, sinceTime } from "../../ui/format.ts";
import { Markdown } from "../../ui/Markdown.tsx";
import menu from "../../ui/Menu.module.css";
import { Parts } from "../../ui/Parts.tsx";
import { chipRole, RoleChip } from "../../ui/RoleChip.tsx";
import { STATE_LABELS, StatusIcon } from "../../ui/StatusIcon.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import chip from "../new-task/Composer.module.css";
import { ModelChip } from "../new-task/ModelChip.tsx";
import { useGoneModel, useGoneWords } from "../profiles/GoneModel.tsx";
import { effortLabel } from "../profiles/model-name.ts";
import { ProviderLogo } from "../providers/ProviderLogo.tsx";
import { SendResultRow } from "../updates/SendResultRow.tsx";
import { accountLabel, useIdentities } from "../usage/identity.ts";
import { sessionAccountId } from "../usage/limits.ts";
import { ModeRows } from "./ModeRows.tsx";
import styles from "./RunCard.module.css";
import { type RunFacts, useRunFacts, useRunModel } from "./run-facts.ts";
import { setTaskOption, UPDATES } from "./task-options.ts";

// Who the shown chat belongs to and what it runs on, with the task's switches: a popover from
// "Details" in the task's header, so the chat keeps its width.
interface RunDetailsButtonProps {
  agent: Agent;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RunDetailsButton({ agent, open, onOpenChange }: RunDetailsButtonProps) {
  const facts = useRunFacts(agent, open);
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <Button variant="ghost" title={`${agent.name} on ${facts.model}, ${facts.duration}`}>
          <Info size={14} aria-hidden />
          Details
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={`${menu.surface} ${styles.popover}`}
          side="bottom"
          align="end"
          sideOffset={6}
        >
          <RunDetails agent={agent} facts={facts} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// What the shown chat runs on, beside its permissions under the message box; Details has the rest.
export function ModelLine({ agent, onOpen }: { agent: Agent; onOpen: () => void }) {
  const on = runsOn(agent);
  const model = useRunModel(agent);
  const harness = useHarnessName(on.harness);
  return (
    <button
      type="button"
      className={styles.modelLine}
      title={`${model} on ${harness}`}
      onClick={onOpen}
    >
      <ProviderLogo harness={on.harness} size="sm" />
      <span className={styles.modelLineText}>{model}</span>
      {on.effort === undefined ? null : (
        <span className={styles.muted}>{effortLabel(on.effort)}</span>
      )}
    </button>
  );
}

// Saved on this agent only; a department's people change together on its People tab. An agent
// at work takes it once its turn ends. The picks wait for Apply, as a change closes the agent
// between its turns.
function ModelRow({ agent }: { agent: Agent }) {
  const { record, latest } = agent;
  const [draft, setDraft] = useState<RoleSettings>();
  const [error, setError] = useState<string>();
  const save = (next: RoleSettings) => {
    const { model: _, effort: __, accountId: ___, ...kept } = record.settings;
    return api.updateAgent(record.id, {
      colour: record.colour,
      purpose: record.purpose ?? "",
      settings: { ...kept, ...next },
    });
  };
  const apply = (close: () => void) => {
    if (draft === undefined) return;
    setError(undefined);
    save(draft)
      .then(close)
      .catch((failure: unknown) => {
        setError(failure instanceof Error ? failure.message : String(failure));
      });
  };
  const { harness, model, effort } = record.settings;
  const gone = useGoneWords(useGoneModel([record.settings]));
  const { options } = latest;
  const later =
    isOpen(latest) &&
    (harness !== options.harness || model !== options.model || effort !== options.effort);
  return (
    <li title="Provider, model and thinking" className={styles.modelRow}>
      <Cpu size={14} aria-hidden />
      <span className={styles.modelChange}>
        <ModelChip
          value={draft ?? record.settings}
          recent={[]}
          onChange={setDraft}
          draft={{
            onDiscard: () => setDraft(undefined),
            footer: (close) => (
              <div className={`${chip.menuRow} ${chip.menuFoot} ${styles.applyRow}`}>
                <Button
                  variant="primary"
                  disabled={draft === undefined}
                  onClick={() => apply(close)}
                >
                  Apply
                </Button>
              </div>
            ),
          }}
          triggerClassName={styles.modelButton}
        />
        {gone === undefined ? null : (
          <span className={styles.modelGone}>
            {gone.model} is no longer offered by {gone.app}. Pick another model to keep working.
          </span>
        )}
        {later ? <span className={styles.muted}>From its next task</span> : null}
        {error === undefined ? null : <span className={styles.modelError}>{error}</span>}
      </span>
    </li>
  );
}

// The task's, so they hold for every agent in it; taken at each agent's next check.
function TaskOptionsSection({ taskId }: { taskId: string }) {
  const task = useApp((state) => state.tasks[taskId]?.task);
  if (task === undefined) return null;
  return (
    <section className={styles.options} aria-label="For this task">
      <span className={styles.optionsLabel}>For this task</span>
      {/* Unset only on a chief's goal, whose departments go by their own (D-95). */}
      <ModeRows
        value={task}
        onChange={(mode, on) => setTaskOption(taskId, mode, on)}
        unsetHint="Now as each department is set."
      />
      {/* Only the task with its own Feed card has updates; a piece follows its goal (D-141). */}
      {task.parentTaskId === undefined ? (
        <SwitchRow
          {...UPDATES}
          on={task.updates === true}
          onChange={(on) => setTaskOption(taskId, "updates", on)}
        />
      ) : null}
      {task.origin === undefined && task.parentTaskId === undefined ? (
        <SendResultRow
          on={task.sendResult === true}
          onChange={(on) => setTaskOption(taskId, "sendResult", on)}
        />
      ) : null}
    </section>
  );
}

function RunDetails({ agent, facts }: { agent: Agent; facts: RunFacts }) {
  const traces = useApp((state) => state.traces);
  const waiting = useWaitingSessions().has(agent.latest.id);
  // The account it runs on, when it has a name to show: a nickname or the login's email.
  const on = runsOn(agent);
  // Moved to another AI app with no account picked, the core picks one when it starts.
  const undecided = on.harness !== agent.latest.options.harness && on.accountId === undefined;
  const accountId = undecided ? undefined : sessionAccountId(on);
  const account = useApp((app) => app.accounts.find((one) => one.id === accountId));
  const identity = useIdentities((known) =>
    accountId === undefined ? undefined : known[accountId],
  );
  const accountName =
    account?.folder !== undefined || identity?.email !== undefined
      ? accountLabel(account, identity)
      : undefined;
  const state = stateOf(agent, traces, waiting);
  const { folder } = facts;
  const role = chipRole(agent.record.role, agent.name);
  const workspace = useWorkspaces()?.find((known) => known.id === agent.task.workspaceId);
  return (
    <>
      <div className={styles.who}>
        <Avatar name={agent.name} colour={agent.colour} size={32} />
        <span className={styles.whoText}>
          <span className={styles.nameLine}>
            <strong>{nameAndKind(agent.record)}</strong>
            {role === undefined ? null : <RoleChip role={role} colour={agent.colour} />}
          </span>
          <span className={styles.state}>
            <StatusIcon state={state} size={12} />
            {STATE_LABELS[state]}
          </span>
        </span>
      </div>
      <ul className={styles.facts}>
        <ModelRow agent={agent} />
        <li title="Provider and where it runs">
          <AppWindow size={14} aria-hidden />
          <Parts
            parts={[facts.harness, accountName, `on ${facts.machine}`]}
            className={styles.text}
          />
        </li>
        {workspace === undefined ? null : (
          <li title="Workspace">
            <FolderGit2 size={14} aria-hidden />
            <button
              type="button"
              className={styles.folder}
              onClick={() =>
                navigate({ name: "workspace", workspaceId: workspace.id, tab: "library" })
              }
            >
              <span className={styles.text}>
                {workspace.name}
                <span className={styles.muted}> in the Library</span>
              </span>
            </button>
          </li>
        )}
        {folder === undefined ? null : (
          <li title={folder}>
            <Folder size={14} aria-hidden />
            {shell === undefined ? (
              <span className={styles.text}>{facts.folderAlias}</span>
            ) : (
              <button
                type="button"
                className={styles.folder}
                onClick={() => void shell?.openFolder(folder)}
              >
                <span className={styles.text}>{facts.folderAlias}</span>
                <ExternalLink size={12} aria-hidden />
              </button>
            )}
          </li>
        )}
      </ul>
      <RunStats facts={facts} />
      <TaskOptionsSection taskId={agent.latest.taskId} />
      <FirstBrief agent={agent} />
    </>
  );
}

// Everything the agent was sent at its start: the user's words and what the app adds to them.
function FirstBrief({ agent }: { agent: Agent }) {
  const first = agent.sessions[0]?.id;
  const text = useApp((state) => {
    const trace = first === undefined ? undefined : state.traces[first];
    for (const id of trace?.order ?? []) {
      const item = trace?.items.get(id);
      if (item?.kind === "message" && item.origin?.kind === "brief") return item.text;
    }
    return undefined;
  });
  if (text === undefined) return null;
  return (
    <details className={styles.brief}>
      <summary>What {agent.name} was told</summary>
      <Markdown text={text} />
    </details>
  );
}

// How long the task has run and what it used: the task's Details and an agent's panel show it.
export function RunStats({ facts }: { facts: RunFacts }) {
  const { tokens } = facts;
  return (
    <>
      <div className={styles.stats}>
        <div>
          <span className={styles.statLabel}>Time</span>
          <span className={styles.statValue}>{facts.duration}</span>
          <span className={styles.statNote}>since {sinceTime(facts.startedAt)}</span>
        </div>
        <div>
          <span className={styles.statLabel}>Tokens</span>
          {tokens === undefined ? (
            <span className={styles.statNote}>Counting</span>
          ) : (
            <>
              <span className={styles.statValue}>
                {compactCount(tokens.inputTokens - tokens.cachedInputTokens + tokens.outputTokens)}
              </span>
              <span className={styles.statNote}>
                {compactCount(tokens.inputTokens - tokens.cachedInputTokens)} in,{" "}
                {compactCount(tokens.outputTokens)} out
              </span>
            </>
          )}
        </div>
      </div>
      {tokens === undefined || tokens.cachedInputTokens === 0 ? null : (
        <p className={styles.cached}>
          Plus {compactCount(tokens.cachedInputTokens)} reused from earlier
        </p>
      )}
    </>
  );
}
