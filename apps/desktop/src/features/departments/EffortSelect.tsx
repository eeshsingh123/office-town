import type { RoleSettings } from "@office-town/contract";
import { ChevronDown } from "lucide-react";
import { useApp } from "../../store/app-store.ts";
import { useCatalog } from "../profiles/model-line.ts";
import { effortLabel, effortsOf } from "../profiles/model-name.ts";
import styles from "./TeamPeople.module.css";

// How hard the picked model thinks, from the values that model takes; Default leaves it to the app.
export function EffortSelect({
  id,
  label,
  value,
  className,
  onChange,
}: {
  id?: string;
  // Read by screen readers when no visible label names it.
  label?: string;
  value: RoleSettings;
  className: string | undefined;
  onChange: (effort: string | undefined) => void;
}) {
  const description = useApp((state) =>
    state.harnesses.find((known) => known.harness === value.harness),
  );
  const { models } = useCatalog(description, value.environment);
  const efforts = description?.capabilities.effort ? effortsOf(models, value.model) : [];
  const shown = value.effort !== undefined && !efforts.includes(value.effort) ? [value.effort] : [];
  return (
    <span className={`${className ?? ""} ${styles.selectWrap}`}>
      <select
        id={id}
        aria-label={label}
        className={styles.nativeSelect}
        value={value.effort ?? ""}
        disabled={efforts.length === 0 && value.effort === undefined}
        onChange={(event) => onChange(event.target.value === "" ? undefined : event.target.value)}
      >
        <option value="">Default</option>
        {[...shown, ...efforts].map((effort) => (
          <option key={effort} value={effort}>
            {effortLabel(effort)}
          </option>
        ))}
      </select>
      <ChevronDown size={15} className={styles.chevron} aria-hidden />
    </span>
  );
}
