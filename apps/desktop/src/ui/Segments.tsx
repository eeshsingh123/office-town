import type { LucideIcon } from "lucide-react";
import { Count } from "./Count.tsx";
import styles from "./Segments.module.css";

export interface Segment<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  // Left out at zero, and until it is known.
  count?: number | undefined;
  // Shown on hover.
  title?: string;
}

interface SegmentsProps<T extends string> {
  label: string;
  // Unset when none is picked, such as a setting that differs between providers.
  value: T | undefined;
  options: readonly Segment<T>[];
  onChange: (value: T) => void;
  // For toolbars and rows of small controls; the usual one is as tall as a button.
  small?: boolean;
}

// The one switch between a few ways to show or set something, the picked one filled.
export function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
  small = false,
}: SegmentsProps<T>) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: pressed buttons, as the chips elsewhere
    <div
      role="group"
      aria-label={label}
      className={`${styles.segments} ${small ? styles.small : ""}`}
    >
      {options.map(({ value: option, label: text, icon: Icon, count = 0, title }) => (
        <button
          key={option}
          type="button"
          title={title}
          aria-pressed={value === option}
          onClick={() => {
            if (value !== option) onChange(option);
          }}
        >
          {Icon === undefined ? null : <Icon size={small ? 14 : 15} aria-hidden />}
          {text}
          {count === 0 ? null : (
            <Count value={count} tone={value === option ? "accent" : "plain"} />
          )}
        </button>
      ))}
    </div>
  );
}
