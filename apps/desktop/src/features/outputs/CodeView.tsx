import {
  MAX_EDIT_BYTES,
  MAX_PREVIEW_TEXT_BYTES,
  type OutputFileQuery,
} from "@office-town/contract";
import { Copy, Save, Undo2 } from "lucide-react";
import { type KeyboardEvent, useEffect, useState } from "react";
import { api, fileAddress } from "../../api/client.ts";
import { forSession, useKept } from "../../store/kept.ts";
import { Button } from "../../ui/Button.tsx";
import { byteSize } from "../../ui/format.ts";
import { showToast } from "../../ui/Toast.tsx";
import styles from "./Outputs.module.css";

interface File {
  // With LF line ends, as the editor gives them back.
  text: string;
  // The file's own line ends, put back on save so an edit never changes every line.
  crlf: boolean;
  size: number;
  modifiedAt: number;
}

// Unsaved edits, kept for the session so switching to the preview and back keeps them. `base` is
// when the file last changed as the edit began.
interface Draft {
  of: string;
  base: number;
  text: string;
}

const INDENT = "  ";
const LF = "\n";
const CRLF = "\r\n";

// A file's text to read, copy and edit (D-149). `savePath` is set only for the file as it is now.
export function CodeView({
  taskId,
  query,
  keepAs,
  savePath,
  onSaved,
}: {
  taskId: string;
  query: OutputFileQuery;
  keepAs: string;
  savePath: string | undefined;
  onSaved: () => void;
}) {
  const queryKey = JSON.stringify(query);
  const [file, setFile] = useState<File>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useKept(forSession<Draft | undefined>(`${keepAs}.code`, undefined));

  useEffect(() => {
    let current = true;
    setFile(undefined);
    setFailed(false);
    fetch(fileAddress(taskId, JSON.parse(queryKey) as OutputFileQuery, MAX_PREVIEW_TEXT_BYTES))
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const size = Number(response.headers.get("x-file-size") ?? 0);
        const modifiedAt = Number(response.headers.get("x-file-modified") ?? 0);
        const text = await response.text();
        if (current) {
          const crlf = text.includes(CRLF);
          setFile({ text: text.replaceAll(CRLF, LF), crlf, size, modifiedAt });
        }
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [taskId, queryKey]);

  if (failed) return <p className={styles.loading}>The file could not be read.</p>;
  if (file === undefined) return <p className={styles.loading}>Reading the file</p>;

  const mine = draft?.of === queryKey ? draft : undefined;
  const text = mine?.text ?? file.text;
  const edited = mine !== undefined && mine.text !== file.text;
  // Someone else, an agent most likely, changed the file after this edit began.
  const stale = edited && mine.base !== file.modifiedAt;
  const readOnly =
    savePath === undefined
      ? "An older version: read only"
      : file.size > MAX_EDIT_BYTES
        ? `Over ${byteSize(MAX_EDIT_BYTES)}: read only here`
        : undefined;
  const lines = text === "" ? 0 : text.split("\n").length;

  const change = (next: string) =>
    setDraft({ of: queryKey, base: mine?.base ?? file.modifiedAt, text: next });
  const copy = () =>
    navigator.clipboard
      .writeText(text)
      .then(() => showToast("Copied"))
      .catch(() => showToast("It could not be copied."));
  const save = async (over: number) => {
    if (savePath === undefined) return;
    setSaving(true);
    try {
      const saved = file.crlf ? text.replaceAll(LF, CRLF) : text;
      await api.saveFile(taskId, { path: savePath, text: saved, modifiedAt: over });
      setDraft(undefined);
      showToast("Saved");
      onSaved();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "The file could not be saved.");
    } finally {
      setSaving(false);
    }
  };
  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (edited && !stale && !saving) void save(mine.base);
      return;
    }
    if (event.key !== "Tab" || event.shiftKey || readOnly !== undefined) return;
    // Tab indents in a code editor; Shift+Tab still leaves it.
    event.preventDefault();
    const box = event.currentTarget;
    const { selectionStart, selectionEnd } = box;
    change(text.slice(0, selectionStart) + INDENT + text.slice(selectionEnd));
    requestAnimationFrame(() => box.setSelectionRange(selectionStart + 2, selectionStart + 2));
  };

  return (
    <div className={styles.codeStage}>
      <div className={styles.codeBar}>
        <span className={styles.codeState} data-edited={edited}>
          {stale
            ? "The file changed since you began editing"
            : edited
              ? "Edited, not saved"
              : (readOnly ?? `${lines.toLocaleString()} ${lines === 1 ? "line" : "lines"}`)}
        </span>
        <div className={styles.codeActions}>
          <Button variant="ghost" onClick={() => void copy()}>
            <Copy size={14} aria-hidden />
            Copy
          </Button>
          {edited ? (
            <>
              <Button variant="ghost" onClick={() => setDraft(undefined)}>
                <Undo2 size={14} aria-hidden />
                Discard
              </Button>
              <Button
                variant="primary"
                disabled={saving}
                onClick={() => void save(stale ? file.modifiedAt : mine.base)}
              >
                <Save size={14} aria-hidden />
                {stale ? "Save over it" : "Save"}
              </Button>
            </>
          ) : null}
        </div>
      </div>
      <textarea
        className={styles.codeEdit}
        value={text}
        readOnly={readOnly !== undefined}
        spellCheck={false}
        wrap="off"
        aria-label="The file's text"
        onChange={(event) => change(event.target.value)}
        onKeyDown={keys}
      />
      {file.size > MAX_PREVIEW_TEXT_BYTES ? (
        <p className={styles.cut}>
          Showing the first {byteSize(MAX_PREVIEW_TEXT_BYTES)} of {byteSize(file.size)}.
        </p>
      ) : null}
    </div>
  );
}
