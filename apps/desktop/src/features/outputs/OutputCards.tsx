import type { OutputRecord } from "@office-town/contract";
import { navigate, useApp } from "../../store/app-store.ts";
import type { ShownInput } from "../../trace/team-tools.ts";
import { Button } from "../../ui/Button.tsx";
import { ago } from "../../ui/format.ts";
import { Parts } from "../../ui/Parts.tsx";
import { KIND_LABELS, viewKindOf } from "./kinds.ts";
import styles from "./Outputs.module.css";
import { Picture, pictureSource } from "./Picture.tsx";
import { usePagePicture } from "./use-page-picture.ts";

export const openOutput = (output: OutputRecord) =>
  navigate({ name: "task", taskId: output.taskId, tab: "outputs", output: output.id });

// Its kind, then its version or age, each apart (D-170).
function KindLine({ output }: { output: OutputRecord }) {
  const versions = output.versions.length;
  return (
    <Parts
      parts={[
        KIND_LABELS[viewKindOf(output.target)],
        versions > 1 ? `Version ${versions}` : ago(output.updatedAt),
      ]}
    />
  );
}

// In the chat once an agent shows it, and in the side panel as its latest result.
export function ResultCard({
  output,
  primary = false,
}: {
  output: OutputRecord;
  primary?: boolean;
}) {
  usePagePicture(output);
  // Without a picture yet, a row: a large empty frame says nothing.
  const pictured = pictureSource(output) !== undefined;
  return (
    <div className={`${styles.card} ${pictured ? "" : styles.cardRow}`}>
      <Picture output={output} large={pictured} />
      <div className={styles.cardBody}>
        <div className={styles.cardText}>
          <strong>{output.title}</strong>
          <KindLine output={output} />
        </div>
        <Button variant={primary ? "primary" : "secondary"} onClick={() => openOutput(output)}>
          Open
        </Button>
      </div>
    </div>
  );
}

const folded = (path: string) => path.replaceAll("\\", "/").replace(/^\.\//, "").toLowerCase();

// By what was shown, since showing it again may rename it. A relative or WSL path is the end of
// the stored one; a site's host is stored as localhost.
function showedIt(output: OutputRecord, shows: ShownInput): boolean {
  const { target } = output;
  if (target.kind === "file") {
    if (shows.path === undefined) return false;
    const [stored, given] = [folded(target.path), folded(shows.path)];
    return stored === given || stored.endsWith(`/${given.replace(/^\//, "")}`);
  }
  if (shows.url === undefined || !URL.canParse(shows.url)) return false;
  const [stored, given] = [new URL(target.url), new URL(shows.url)];
  return stored.port === given.port && stored.pathname === given.pathname;
}

// Where an agent called show_result; a later version shows on the same card.
export function ShownResult({ sessionId, shows }: { sessionId: string; shows: ShownInput }) {
  const output = useApp((state) => {
    const taskId = state.sessions[sessionId]?.taskId;
    const ofTask = Object.values(state.outputs).filter((one) => one.taskId === taskId);
    const matching = ofTask.filter((one) => showedIt(one, shows));
    return (
      matching.find((one) => one.title === shows.title) ??
      matching[0] ??
      ofTask.find((one) => one.title === shows.title)
    );
  });
  return output === undefined ? null : <ResultCard output={output} primary />;
}

export function ResultRows({ outputs }: { outputs: readonly OutputRecord[] }) {
  return (
    <ul className={styles.rows}>
      {outputs.map((output) => (
        <li key={output.id}>
          <button type="button" className={styles.row} onClick={() => openOutput(output)}>
            <Picture output={output} />
            <span className={styles.cardText}>
              <strong>{output.title}</strong>
              <KindLine output={output} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
