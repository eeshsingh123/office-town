import { Fragment } from "react";
import styles from "./Fields.module.css";

// "file_path" and "filePath" both read as "File path".
function label(name: string): string {
  const words = name
    .replaceAll(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (typeof value === "object" && Object.keys(value).length === 0);

function Value({ value, depth }: { value: unknown; depth: number }) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null || typeof value !== "object") return String(value);
  if (depth > 2) return JSON.stringify(value);
  if (!Array.isArray(value)) return <Fields value={value} depth={depth + 1} />;
  return (
    <ul className={styles.list}>
      {value.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: items have no other identity
        <li key={index}>
          <Value value={item} depth={depth + 1} />
        </li>
      ))}
    </ul>
  );
}

export const hasFields = (value: unknown): value is object =>
  value !== null && typeof value === "object" && Object.values(value).some((one) => !isEmpty(one));

// What a tool was given, as named lines instead of its JSON.
export function Fields({ value, depth = 0 }: { value: object; depth?: number }) {
  return (
    <dl className={styles.fields}>
      {Object.entries(value)
        .filter(([, field]) => !isEmpty(field))
        .map(([name, field]) => (
          <Fragment key={name}>
            <dt>{label(name)}</dt>
            <dd>
              <Value value={field} depth={depth} />
            </dd>
          </Fragment>
        ))}
    </dl>
  );
}
