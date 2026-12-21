import { type TextareaHTMLAttributes, useLayoutEffect, useRef, useState } from "react";
import { Markdown } from "./Markdown.tsx";
import styles from "./MarkdownField.module.css";

type MarkdownFieldProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange" | "onFocus" | "onBlur"
> & {
  value: string;
  onChange: (value: string) => void;
  // Names the formatted view for screen readers: "Edit <label>".
  label: string;
};

// Long stored text reads formatted until clicked; then it is a plain textarea until it loses focus.
export function MarkdownField({
  value,
  onChange,
  label,
  className = "",
  ...rest
}: MarkdownFieldProps) {
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const opened = useRef(false);

  useLayoutEffect(() => {
    if (!editing || !opened.current) return;
    opened.current = false;
    const element = box.current;
    element?.focus();
    element?.setSelectionRange(value.length, value.length);
  }, [editing, value.length]);

  if (!editing && value.trim() !== "") {
    const open = () => {
      opened.current = true;
      setEditing(true);
    };
    return (
      // biome-ignore lint/a11y/useSemanticElements: a button cannot hold the formatted blocks
      <div
        role="button"
        tabIndex={0}
        aria-label={`Edit ${label}`}
        className={`${className} ${styles.formatted}`}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          open();
        }}
      >
        <Markdown text={value} />
      </div>
    );
  }
  return (
    <textarea
      {...rest}
      ref={box}
      className={className}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      // Typing into an empty field keeps it a textarea until it loses focus.
      onFocus={() => setEditing(true)}
      onBlur={() => setEditing(false)}
    />
  );
}
