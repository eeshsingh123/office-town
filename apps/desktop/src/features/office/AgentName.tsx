import { Pencil } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../../api/client.ts";
import { keepAgent } from "../../store/live.ts";
import styles from "./Office.module.css";

// "Ben Smith" reads as "@ben-smith": lowercase letters, digits and hyphens, at most 32 after the
// "@", as the core accepts. The one helper for every name field (the profile, the chief).
export function toHandle(text: string): string {
  const words = text
    .trim()
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 32)
    .replace(/-+$/, "");
  return `@${words}`;
}

// Edits the display name; the handle leads use stays, and changes only in the profile.
export function AgentName({ agentId, name }: { agentId: string; name: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(name);
  const [error, setError] = useState<string>();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const displayName = text.trim();
    if (displayName === "" || displayName === name) {
      setEditing(false);
      return;
    }
    try {
      keepAgent(await api.renameAgent(agentId, { displayName }));
      setEditing(false);
      setError(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };

  if (!editing) {
    return (
      <span className={styles.name}>
        <strong>{name}</strong>
        <button
          type="button"
          className={styles.rename}
          aria-label={`Rename ${name}`}
          onClick={() => {
            setText(name);
            setEditing(true);
          }}
        >
          <Pencil size={12} aria-hidden />
        </button>
      </span>
    );
  }
  return (
    <form onSubmit={save} className={styles.renameForm}>
      <input
        aria-label="New name"
        className={styles.renameInput}
        value={text}
        // biome-ignore lint/a11y/noAutofocus: the user just asked to type a name
        autoFocus
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setEditing(false);
        }}
        onBlur={() => {
          if (error === undefined) setEditing(false);
        }}
      />
      {error === undefined ? null : (
        <span className={styles.renameError} role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
