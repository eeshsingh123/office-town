import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import type { ReactNode } from "react";
import menu from "../../ui/Menu.module.css";
import styles from "./Setup.module.css";

interface DropdownOption<T extends string> {
  value: T;
  label: string;
  description?: string | undefined;
  icon?: ReactNode;
}

// One choice from a short list: a full-width field, or a word inside a sentence (`inline`).
export function Dropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  inline = false,
  shown,
}: {
  label: string;
  value: T | undefined;
  options: readonly DropdownOption<T>[];
  onChange: (value: T) => void;
  inline?: boolean;
  // What the closed field says, when not the option's own label.
  shown?: ReactNode;
}) {
  const current = options.find((option) => option.value === value);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className={inline ? styles.inline : styles.select}
        aria-label={`${label}: ${current?.label ?? "none"}`}
      >
        {current?.icon}
        <span className={styles.selectText}>{shown ?? current?.label ?? "Choose one"}</span>
        <ChevronDown size={14} className={styles.chevron} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={`${menu.surface} ${menu.choices}`}
          align="start"
          sideOffset={4}
        >
          <DropdownMenu.RadioGroup
            value={value ?? ""}
            onValueChange={(next) => {
              const chosen = options.find((option) => option.value === next);
              if (chosen !== undefined) onChange(chosen.value);
            }}
          >
            {options.map((option) => (
              <DropdownMenu.RadioItem key={option.value} value={option.value} className={menu.item}>
                {option.icon}
                <span className={menu.itemText}>
                  {option.label}
                  {option.description === undefined ? null : (
                    <span className={menu.itemDescription}>{option.description}</span>
                  )}
                </span>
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
