import { type AgentColour, agentColours } from "@office-town/contract";
import { Check, Pipette } from "lucide-react";
import form from "./Form.module.css";

interface ColourPickerProps {
  label: string;
  value: AgentColour;
  onChange: (colour: AgentColour) => void;
}

// The pick carries a tick and its name shows under the row, so it never rests on colour alone.
// The last swatch opens the system's colour picker, which also takes a hex code.
export function ColourPicker({ label, value, onChange }: ColourPickerProps) {
  const picked = agentColours.find((colour) => colour.value === value);
  const custom = picked === undefined;
  return (
    <div className={form.swatchPicker}>
      <div role="radiogroup" aria-label={label} className={form.swatches}>
        {agentColours.map((colour) => (
          // biome-ignore lint/a11y/useSemanticElements: a round swatch, not a native radio button
          <button
            key={colour.value}
            type="button"
            role="radio"
            aria-checked={value === colour.value}
            aria-label={colour.label}
            title={colour.label}
            className={form.swatch}
            style={{ background: colour.value }}
            onClick={() => onChange(colour.value)}
          >
            {value === colour.value ? <Check size={14} strokeWidth={3} aria-hidden /> : null}
          </button>
        ))}
        <label
          className={`${form.swatch} ${form.customSwatch}`}
          style={custom ? { background: value } : undefined}
          title="Pick any colour"
          data-picked={custom}
        >
          {custom ? (
            <Check size={14} strokeWidth={3} aria-hidden />
          ) : (
            <Pipette size={13} aria-hidden />
          )}
          <input
            type="color"
            className={form.colourInput}
            aria-label="Pick any colour"
            value={value.toLowerCase()}
            onChange={(event) => onChange(event.target.value.toUpperCase())}
          />
        </label>
      </div>
      <span className={form.hint}>{picked?.label ?? `Your colour, ${value}`}</span>
    </div>
  );
}
