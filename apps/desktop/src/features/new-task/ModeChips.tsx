import { Check, ChevronDown, Leaf } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { MilestoneMark } from "../../ui/Marks.tsx";
import menu from "../../ui/Menu.module.css";
import { MODES, type Modes, type TaskMode } from "../task/task-options.ts";
import styles from "./Composer.module.css";

type Picked = Partial<Record<TaskMode, boolean>>;

const ModeIcon = ({ mode, on }: { mode: TaskMode; on: boolean }) =>
  mode === "milestones" ? (
    <MilestoneMark state={on ? "now" : "todo"} size={15} />
  ) : (
    <Leaf size={15} aria-hidden />
  );

const EACH = "each";
const WHOLE: { value: string; label: string; on: boolean | undefined }[] = [
  { value: EACH, label: "As each department is set", on: undefined },
  { value: "on", label: "On for the whole goal", on: true },
  { value: "off", label: "Off for the whole goal", on: false },
];
const OFF_LABEL = { milestones: "No milestones", efficient: "Not efficient" } as const;

// A chief's goal goes by each department's own setting unless one is picked for all of it.
function GoalModeChip({
  mode,
  label,
  picked,
  onPick,
}: {
  mode: TaskMode;
  label: string;
  picked: boolean | undefined;
  onPick: (on: boolean | undefined) => void;
}) {
  const value = WHOLE.find((one) => one.on === picked)?.value ?? EACH;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={styles.chip} data-on={picked === true}>
        <ModeIcon mode={mode} on={picked === true} />
        {picked === false ? OFF_LABEL[mode] : label}
        <ChevronDown size={13} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={`${menu.surface} ${menu.choices}`}
          align="start"
          sideOffset={4}
        >
          <DropdownMenu.RadioGroup
            value={value}
            onValueChange={(next) => onPick(WHOLE.find((one) => one.value === next)?.on)}
          >
            {WHOLE.map((one) => (
              <DropdownMenu.RadioItem key={one.value} value={one.value} className={menu.item}>
                <span className={menu.itemText}>{one.label}</span>
                <DropdownMenu.ItemIndicator>
                  <Check size={14} className={menu.check} aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// How the task runs: each starts as whoever takes it is set, and a click changes it for this one.
export function ModeChips({
  base,
  picked,
  onPick,
}: {
  base: Modes;
  picked: Picked;
  // Unset again once it is the same as the setting it starts from.
  onPick: (mode: TaskMode, on: boolean | undefined) => void;
}) {
  return MODES.map(({ key, label, hint }) => {
    const start = base[key];
    if (start === undefined) {
      return (
        <GoalModeChip
          key={key}
          mode={key}
          label={label}
          picked={picked[key]}
          onPick={(on) => onPick(key, on)}
        />
      );
    }
    const on = picked[key] ?? start;
    return (
      <button
        key={key}
        type="button"
        className={styles.chip}
        aria-pressed={on}
        data-on={on}
        title={hint}
        onClick={() => onPick(key, !on === start ? undefined : !on)}
      >
        <ModeIcon mode={key} on={on} />
        {label}
      </button>
    );
  });
}
