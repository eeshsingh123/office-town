import type { CSSProperties } from "react";
import { personColour } from "./person-colour.ts";
import styles from "./RoleChip.module.css";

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
    <span
      className={`${styles.chip} ${className}`}
      style={{ "--colour": personColour(colour) } as CSSProperties}
    >
      {role}
    </span>
  );
}
