import type {
  AgentRecord,
  ChangedFile,
  HandoverFile,
  OutputRecord,
  SpottedSite,
} from "@office-town/contract";
import { ChevronDown, FileText, Globe, Package } from "lucide-react";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { forSession, useKept } from "../../store/kept.ts";
import { ContextMenu } from "../../ui/ActionMenu.tsx";
import { Avatar } from "../../ui/Avatar.tsx";
import { ConfirmDialog } from "../../ui/ConfirmDialog.tsx";
import { Count } from "../../ui/Count.tsx";
import { EmptyState } from "../../ui/EmptyState.tsx";
import { ago } from "../../ui/format.ts";
import { Parts } from "../../ui/Parts.tsx";
import { fileMenu } from "../attachments/file-menu.ts";
import { fileName, KIND_LABELS, latestDocument, shownPath, viewKindOf } from "./kinds.ts";
import styles from "./Outputs.module.css";
import { KindIcon, Picture } from "./Picture.tsx";
import { useTaskOutputs } from "./use-task-outputs.ts";
import { type Shown, Viewer } from "./Viewer.tsx";

// Changed files start folded; this many show once opened, then "Show more".
const CHANGED_PAGE = 8;

function keyOf(shown: Shown): string {
  if (shown.kind === "result") return `result:${shown.output.id}`;
  if (shown.kind === "spotted") return `spotted:${shown.site.url}`;
  if (shown.kind === "handover") return `handover:${shown.file.sessionId}`;
  return `file:${shown.file.path}`;
}

export const pickedIn = (taskId: string) =>
  forSession<Shown | undefined>(`outputs.${taskId}.picked`, undefined);

export function OutputsPane({
  taskId,
  chosen,
  onChoose,
}: {
  taskId: string;
  // A result's id, from the view.
  chosen: string | undefined;
  onChoose: (outputId: string | undefined) => void;
}) {
  const { results, outputs, failed, read } = useTaskOutputs(taskId);
  const agents = useApp((state) => state.agents);
  // A file or site picked here; a result picked is in the view.
  const [picked, setPicked] = useKept(pickedIn(taskId));
  const [foldedByUser, setFoldedByUser] = useState<boolean>();
  const [changedShown, setChangedShown] = useState(CHANGED_PAGE);
  const roots = outputs?.roots ?? [];
  const running = new Set(outputs?.running);
  // Someone else's page in browser mode is this one; it is never offered as a site.
  const spotted = (outputs?.spotted ?? []).filter(
    ({ url }) => new URL(url).origin !== window.location.origin,
  );
  const changed = outputs?.changed ?? [];
  const handovers = outputs?.handovers ?? [];
  const ended = useApp((state) => state.tasks[taskId]?.task.state === "ended");
  // Unfolded while it is all there is to see.
  const changedOpen = foldedByUser === undefined ? results.length === 0 : !foldedByUser;

  // From the latest read, so a file changed again shows its new state.
  const current = ((): Shown | undefined => {
    const viewed = results.find((output) => output.id === chosen);
    if (viewed !== undefined) return { kind: "result", output: viewed };
    if (picked?.kind === "file") {
      const file = changed.find((one) => one.path === picked.file.path);
      if (file !== undefined) return { kind: "file", file };
    }
    if (picked?.kind === "spotted") {
      const site = spotted.find((one) => one.url === picked.site.url);
      if (site !== undefined) return { kind: "spotted", site };
    }
    if (picked?.kind === "handover") {
      const file = handovers.find((one) => one.sessionId === picked.file.sessionId);
      if (file !== undefined) return { kind: "handover", file };
    }
    // A site may have stopped and open on its restart offer, so anything else opens first.
    const first = results.find((output) => output.target.kind !== "site") ?? results[0];
    if (first !== undefined) return { kind: "result", output: first };
    const file = latestDocument(changed);
    return file === undefined ? undefined : { kind: "file", file };
  })();
  const choose = (shown: Shown) => {
    setPicked(shown);
    onChoose(shown.kind === "result" ? shown.output.id : undefined);
  };
  const currentKey = current === undefined ? undefined : keyOf(current);

  if (outputs === undefined && results.length === 0) {
    return (
      <div className={styles.empty}>
        <p>{failed ? "The outputs could not be read." : "Reading the outputs"}</p>
      </div>
    );
  }
  if (
    results.length === 0 &&
    changed.length === 0 &&
    spotted.length === 0 &&
    handovers.length === 0
  ) {
    return (
      <div className={styles.empty}>
        <EmptyState
          icon={Package}
          title="No outputs yet"
          hint="Files and results this task makes show up here."
          size="panel"
        />
      </div>
    );
  }

  return (
    <div className={styles.pane}>
      <nav className={styles.list} aria-label="Outputs">
        {results.length === 0 ? null : (
          <section className={styles.group}>
            <h2 className={styles.groupLabel}>
              Results <span>{results.length}</span>
            </h2>
            <ul className={styles.items}>
              {results.map((output) => (
                <li key={output.id}>
                  <ResultItem
                    output={output}
                    agent={agents[output.agentId]}
                    live={output.target.kind === "site" && running.has(output.target.url)}
                    chosen={currentKey === `result:${output.id}`}
                    onChoose={() => choose({ kind: "result", output })}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
        {spotted.length === 0 ? null : (
          <section className={styles.group}>
            <h2 className={styles.groupLabel}>
              Running <span>{spotted.length}</span>
            </h2>
            <ul className={styles.items}>
              {spotted.map((site) => (
                <li key={site.url}>
                  <SpottedItem
                    site={site}
                    agentName={nameOf(agents[site.agentId])}
                    chosen={currentKey === `spotted:${site.url}`}
                    onChoose={() => choose({ kind: "spotted", site })}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
        {handovers.length === 0 ? null : (
          <Handovers
            taskId={taskId}
            files={handovers}
            agents={agents}
            ended={ended}
            currentKey={currentKey}
            onChoose={(file) => choose({ kind: "handover", file })}
            onCleared={() => {
              if (picked?.kind === "handover") setPicked(undefined);
              read();
            }}
          />
        )}
        {changed.length === 0 ? null : (
          <section className={styles.changed}>
            <button
              type="button"
              className={styles.changedHead}
              aria-expanded={changedOpen}
              onClick={() => setFoldedByUser(changedOpen)}
            >
              <ChevronDown
                size={14}
                aria-hidden
                className={changedOpen ? styles.chevronOpen : styles.chevron}
              />
              {results.length === 0 ? "Changed files" : "Other changed files"}
              <span className={styles.count}>
                <Count value={changed.length} />
              </span>
            </button>
            {changedOpen ? (
              <ul className={styles.files}>
                {changed.slice(0, changedShown).map((file) => (
                  <li key={file.path}>
                    <FileItem
                      file={file}
                      roots={roots}
                      chosen={currentKey === `file:${file.path}`}
                      onChoose={() => choose({ kind: "file", file })}
                    />
                  </li>
                ))}
                {changed.length > changedShown ? (
                  <li className={styles.more}>
                    <button
                      type="button"
                      className={styles.link}
                      onClick={() => setChangedShown(changedShown + CHANGED_PAGE * 4)}
                    >
                      Show {Math.min(changed.length - changedShown, CHANGED_PAGE * 4)} more
                    </button>
                  </li>
                ) : null}
              </ul>
            ) : null}
          </section>
        )}
      </nav>
      {current === undefined ? (
        <div className={styles.empty}>
          <p>Pick something from the list to see it here.</p>
        </div>
      ) : (
        <Viewer
          key={currentKey}
          taskId={taskId}
          keepAs={`outputs.${taskId}.${currentKey}`}
          shown={current}
          roots={roots}
          running={
            current.kind === "spotted" ||
            (current.kind === "result" &&
              current.output.target.kind === "site" &&
              running.has(current.output.target.url))
          }
          contextTokens={outputs?.contextTokens ?? {}}
          freshOnly={outputs?.freshOnly ?? []}
          movedTo={outputs?.movedTo ?? {}}
          onRestarted={read}
        />
      )}
    </div>
  );
}

function ResultItem({
  output,
  agent,
  live,
  chosen,
  onChoose,
}: {
  output: OutputRecord;
  agent: AgentRecord | undefined;
  live: boolean;
  chosen: boolean;
  onChoose: () => void;
}) {
  const kind = viewKindOf(output.target);
  const state = kind === "site" ? (live ? "Running" : "Stopped") : ago(output.updatedAt);
  // The state first, so a narrow list cuts the name, which the avatar also shows.
  const meta = [KIND_LABELS[kind], state, nameOf(agent)]
    .filter((part) => part !== undefined)
    .join(", ");
  return (
    <button
      type="button"
      className={`${styles.item} ${chosen ? styles.chosen : ""}`}
      aria-current={chosen ? "true" : undefined}
      onClick={onChoose}
    >
      <Picture output={output} live={live} />
      <span className={styles.itemText}>
        <strong>{output.title}</strong>
        <span className={styles.meta}>
          {agent === undefined ? null : (
            <Avatar name={nameOf(agent)} colour={agent.colour} size={18} />
          )}
          <span>{meta}</span>
        </span>
      </span>
    </button>
  );
}

// What each agent wrote for the session that carried on from it (D-94). Cleared only once the
// task is done, as a running agent may still search its earlier conversation.
function Handovers({
  taskId,
  files,
  agents,
  ended,
  currentKey,
  onChoose,
  onCleared,
}: {
  taskId: string;
  files: readonly HandoverFile[];
  agents: Record<string, AgentRecord>;
  ended: boolean;
  currentKey: string | undefined;
  onChoose: (file: HandoverFile) => void;
  onCleared: () => void;
}) {
  const [clearing, setClearing] = useState(false);
  return (
    <section className={styles.group}>
      <div className={styles.groupHead}>
        <h2 className={styles.groupLabel}>
          Handovers <span>{files.length}</span>
        </h2>
        {ended ? (
          <button type="button" className={styles.link} onClick={() => setClearing(true)}>
            Clear
          </button>
        ) : null}
      </div>
      <ul className={styles.items}>
        {files.map((file) => {
          const agent = agents[file.agentId];
          const chosen = currentKey === `handover:${file.sessionId}`;
          return (
            <li key={file.sessionId}>
              <button
                type="button"
                className={`${styles.item} ${chosen ? styles.chosen : ""}`}
                aria-current={chosen ? "true" : undefined}
                onClick={() => onChoose(file)}
              >
                <span className={styles.picture}>
                  <FileText size={18} aria-hidden />
                </span>
                <span className={styles.itemText}>
                  <strong>{`${nameOf(agent) ?? "An agent"}'s handover`}</strong>
                  <span className={styles.meta}>
                    {agent === undefined ? null : (
                      <Avatar name={nameOf(agent)} colour={agent.colour} size={18} />
                    )}
                    <Parts parts={["Markdown", ago(file.at)]} />
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={clearing}
        onOpenChange={setClearing}
        title="Clear the handover files?"
        description="They are removed from this computer. Every chat stays in the task."
        confirmLabel="Clear"
        danger
        onConfirm={async () => {
          await api.clearHandovers(taskId);
          onCleared();
        }}
      />
    </section>
  );
}

function SpottedItem({
  site,
  agentName,
  chosen,
  onChoose,
}: {
  site: SpottedSite;
  agentName: string | undefined;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      className={`${styles.item} ${styles.spotted} ${chosen ? styles.chosen : ""}`}
      aria-current={chosen ? "true" : undefined}
      onClick={onChoose}
    >
      <span className={styles.picture}>
        <Globe size={18} aria-hidden />
        <span className={styles.liveDot} aria-hidden />
      </span>
      <span className={styles.itemText}>
        <strong>{new URL(site.url).host}</strong>
        <span className={styles.meta}>
          <span>{agentName === undefined ? "Running" : `In ${agentName}'s output`}</span>
        </span>
      </span>
    </button>
  );
}

function FileItem({
  file,
  roots,
  chosen,
  onChoose,
}: {
  file: ChangedFile;
  roots: readonly string[];
  chosen: boolean;
  onChoose: () => void;
}) {
  const path = shownPath(file.path, roots);
  const row = (
    <button
      type="button"
      className={`${styles.file} ${chosen ? styles.fileChosen : ""}`}
      aria-current={chosen ? "true" : undefined}
      title={path}
      onClick={onChoose}
    >
      <KindIcon kind={viewKindOf({ kind: "file", path: file.path })} size={14} />
      <span className={styles.filePath}>
        <span className={styles.fileDir}>{path.slice(0, path.length - fileName(path).length)}</span>
        {fileName(path)}
      </span>
      {file.deleted ? <span className={styles.deleted}>Deleted</span> : null}
    </button>
  );
  if (file.deleted) return row;
  return <ContextMenu menu={() => fileMenu(file.path, "file")}>{row}</ContextMenu>;
}
