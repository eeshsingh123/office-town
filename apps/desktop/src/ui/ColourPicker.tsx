import { type AgentColour, agentColours } from "@office-town/contract";
import { Check, Pipette } from "lucide-react";
import { Popover } from "radix-ui";
import { type PointerEvent, useRef, useState } from "react";
import form from "./Form.module.css";
import menu from "./Menu.module.css";

interface ColourPickerProps {
  label: string;
  value: AgentColour;
  onChange: (colour: AgentColour) => void;
}

// Hue in degrees; saturation and value from 0 to 1.
interface Hsv {
  h: number;
  s: number;
  v: number;
}

function hsvOf(hex: string): Hsv {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(
    (at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255,
  );
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  const h =
    range === 0
      ? 0
      : max === r
        ? ((g - b) / range + 6) % 6
        : max === g
          ? (b - r) / range + 2
          : (r - g) / range + 4;
  return { h: h * 60, s: max === 0 ? 0 : range / max, v: max };
}

function hexOfHsv({ h, s, v }: Hsv): AgentColour {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`.toUpperCase();
}

// "#3a6ea5", "3A6EA5" or "#36a" as the stored "#3A6EA5"; anything else is not a colour yet.
function hexOf(text: string): AgentColour | undefined {
  const digits = text.trim().replace(/^#/, "").toUpperCase();
  if (/^[0-9A-F]{6}$/.test(digits)) return `#${digits}`;
  if (/^[0-9A-F]{3}$/.test(digits)) return `#${[...digits].map((digit) => digit + digit).join("")}`;
  return undefined;
}

// Black on light colours, white on dark ones, so the swatch's mark always shows.
function markOn(colour: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) =>
    Number.parseInt(colour.slice(at, at + 2), 16),
  );
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#000" : "#fff";
}

const fraction = (value: number) => Math.min(1, Math.max(0, value));

const pointAt = (event: PointerEvent<HTMLDivElement>) => {
  const box = event.currentTarget.getBoundingClientRect();
  return {
    x: fraction((event.clientX - box.left) / box.width),
    y: fraction((event.clientY - box.top) / box.height),
  };
};

// A drag that redraws at most once a frame, then on release moves to the last point and tells
// `onEnd` once.
function useDrag(onMove: (x: number, y: number) => void, onEnd: () => void) {
  const frame = useRef(0);
  return {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      const { x, y } = pointAt(event);
      onMove(x, y);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const { x, y } = pointAt(event);
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => onMove(x, y));
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      cancelAnimationFrame(frame.current);
      const { x, y } = pointAt(event);
      onMove(x, y);
      onEnd();
    },
  };
}

// The colour being dragged lives here only; the form hears of it once, when the drag ends or a
// full hex code is typed, so a drag never re-renders the page or saves its draft.
function Panel({
  value,
  onChange,
}: {
  value: AgentColour;
  onChange: (colour: AgentColour) => void;
}) {
  const [hsv, setHsv] = useState(() => hsvOf(value));
  const [typed, setTyped] = useState<string>();
  // Read on release, before the last move has re-rendered.
  const latest = useRef(hsv);
  const move = (next: Partial<Hsv>) => {
    latest.current = { ...latest.current, ...next };
    setHsv(latest.current);
  };
  const hex = hexOfHsv(hsv);
  const commit = () => onChange(hexOfHsv(latest.current));
  const area = useDrag((x, y) => move({ s: x, v: 1 - y }), commit);
  const hue = useDrag((x) => move({ h: x * 360 }), commit);
  // A grey has no hue of its own, so the hue slider stays where it was.
  const take = (text: string) => {
    const next = hexOf(text);
    if (next === undefined) return;
    const { h, s, v } = hsvOf(next);
    move(s === 0 ? { s, v } : { h, s, v });
    onChange(next);
  };

  return (
    <div className={form.panel}>
      <div
        className={form.area}
        style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
        role="slider"
        aria-label="Shade"
        aria-valuenow={Math.round(hsv.s * 100)}
        tabIndex={-1}
        {...area}
      >
        <span
          className={form.thumb}
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }}
        />
      </div>
      <div
        className={form.hue}
        role="slider"
        aria-label="Hue"
        aria-valuenow={Math.round(hsv.h)}
        tabIndex={-1}
        {...hue}
      >
        <span
          className={form.thumb}
          style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }}
        />
      </div>
      <label className={form.hexField}>
        <span className={form.hexDot} style={{ background: hex }} aria-hidden />
        <input
          className={form.hexInput}
          aria-label="Hex code"
          spellCheck={false}
          maxLength={7}
          value={typed ?? hex}
          onChange={(event) => {
            setTyped(event.target.value);
            // A full six-digit code shows at once; a short one waits for Enter or leaving the box.
            if (/^#?[0-9a-f]{6}$/i.test(event.target.value.trim())) take(event.target.value);
          }}
          onBlur={() => {
            if (typed !== undefined) take(typed);
            setTyped(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (typed !== undefined) take(typed);
            setTyped(undefined);
          }}
        />
      </label>
    </div>
  );
}

// The pick carries a tick or a ring, so it never rests on colour alone, and a preset's name shows
// under the row. The last swatch opens a picker for any other colour, with a hex box.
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
        <Popover.Root>
          <Popover.Trigger asChild>
            {/* biome-ignore lint/a11y/useSemanticElements: a round swatch, not a native radio button */}
            <button
              type="button"
              role="radio"
              aria-checked={custom}
              aria-label="Any colour"
              title="Any colour"
              className={`${form.swatch} ${form.customSwatch}`}
              style={custom ? { background: value, color: markOn(value) } : undefined}
            >
              <Pipette size={13} aria-hidden />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className={menu.surface} side="bottom" align="end" sideOffset={8}>
              <Panel value={value} onChange={onChange} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
      {picked ? <span className={form.hint}>{picked.label}</span> : null}
    </div>
  );
}
