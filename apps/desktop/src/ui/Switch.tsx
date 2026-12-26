import type { ReactNode } from "react";
import styles from "./Switch.module.css";

interface SwitchProps {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}

export function Switch({ label, on, onChange, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={styles.switch}
      disabled={disabled}
      onClick={() => onChange(!on)}
    />
  );
}

// A named setting with an optional one-line hint, its control at the end of the row: the one row
// look on Settings and for every on and off in the app (D-111).
export function SettingRow({
  label,
  icon,
  hint,
  children,
}: {
  label: string;
  // The mark the setting has elsewhere in the app.
  icon?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.row}>
      <span className={styles.text}>
        <strong className={styles.label}>
          {icon}
          {label}
        </strong>
        {hint === undefined ? null : <span className={styles.hint}>{hint}</span>}
      </span>
      {children}
    </div>
  );
}

export function SwitchRow({
  label,
  icon,
  hint,
  ...props
}: SwitchProps & { icon?: ReactNode; hint?: string }) {
  return (
    <SettingRow label={label} icon={icon} {...(hint === undefined ? {} : { hint })}>
      <Switch label={label} {...props} />
    </SettingRow>
  );
}
