import styles from "./Parts.module.css";

// Short facts about one thing, each its own part instead of a line joined by commas, such as
// "8 people" and "Idle" (D-170). Empty parts are left out.
export function Parts({
  parts,
  className,
}: {
  parts: readonly (string | undefined)[];
  className?: string | undefined;
}) {
  const shown = parts.filter((part): part is string => part !== undefined && part !== "");
  return (
    <span className={className === undefined ? styles.parts : `${styles.parts} ${className}`}>
      {shown.map((part) => (
        <span key={part}>{part}</span>
      ))}
    </span>
  );
}
