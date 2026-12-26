import { Leaf } from "lucide-react";
import { MilestoneMark } from "../../ui/Marks.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { MODES, type Modes, type TaskMode } from "./task-options.ts";

// The two ways of working as switches, for a department, a task and the app's defaults.
export function ModeRows({
  value,
  onChange,
  unsetHint,
}: {
  value: Partial<Modes>;
  onChange: (mode: TaskMode, on: boolean) => void;
  // Said where neither on nor off is set.
  unsetHint?: string;
}) {
  return MODES.map(({ key, label, hint }) => (
    <SwitchRow
      key={key}
      icon={
        key === "milestones" ? (
          <MilestoneMark state="now" size={15} />
        ) : (
          <Leaf size={15} aria-hidden />
        )
      }
      label={label}
      hint={value[key] === undefined ? (unsetHint ?? hint) : hint}
      on={value[key] === true}
      onChange={(on) => onChange(key, on)}
    />
  ));
}
