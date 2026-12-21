import type { CSSProperties } from "react";
import styles from "./RoleChip.module.css";

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// The role a chip shows beside a name: none when the name already says every word of it, so
// "Studio Lead" never gets a "Lead" chip, and none for a role that says nothing (D-170).
export function chipRole(role: string | undefined, name: string): string | undefined {
  const words = wordsOf(role ?? "");
  if (words.length === 0 || role === "Member") return undefined;
  const named = new Set(wordsOf(name));
  return words.every((word) => named.has(word)) ? undefined : role?.trim();
}

// Someone's role, softly in their own colour so it stands apart from the name and handle.
export function RoleChip({
  role,
  colour,
  className = "",
}: {
  role: string;
  colour: string;
  className?: string | undefined;
}) {
  return (
    <span className={`${styles.chip} ${className}`} style={{ "--colour": colour } as CSSProperties}>
      {role}
    </span>
  );
}
