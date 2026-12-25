import { useState } from "react";
import { api } from "../../api/client.ts";
import { fileChanges } from "../../trace/file-changes.ts";
import type { TraceAction } from "../../trace/trace.ts";
import { byteSize } from "../../ui/format.ts";
import styles from "./StepDetail.module.css";
import { StepInput } from "./StepInput.tsx";

// The rest of a long result is read from the core on request (D-30).
function OverflowNote({ action, onReadFull }: { action: TraceAction; onReadFull: () => void }) {
  const { overflow } = action;
  if (overflow === undefined) return null;
  const size = byteSize(overflow.bytes);
  if (action.resultSequence === undefined) {
    return <span className={styles.note}>Showing the end of {size} of output.</span>;
  }
  return (
    <button type="button" className={styles.link} onClick={onReadFull}>
      {overflow.truncated
        ? `Show the part of ${size} that was kept`
        : `Show the full result (${size})`}
    </button>
  );
}

// What a step did, once opened: the change, command or search, then what came back.
export function StepDetail({ action, sessionId }: { action: TraceAction; sessionId: string }) {
  const [full, setFull] = useState<string>();
  const [error, setError] = useState<string>();
  const { resultSequence } = action;
  const readFull = async () => {
    if (resultSequence === undefined) return;
    try {
      setFull(await api.readResult(sessionId, resultSequence));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };
  // A finished edit only reports back that it was made, which its lines already show.
  const told = action.status === "completed" && fileChanges(action.input).length > 0;
  const result = told ? undefined : (full ?? action.result ?? action.output)?.trim();
  return (
    <div className={styles.detail}>
      <StepInput input={action.input} words={action.words} />
      {result === undefined || result === "" ? null : (
        <pre className={styles.result} data-failed={action.status === "failed"}>
          {result}
        </pre>
      )}
      {full === undefined && !told ? <OverflowNote action={action} onReadFull={readFull} /> : null}
      {error === undefined ? null : <span className={styles.error}>{error}</span>}
    </div>
  );
}
