import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { Popover } from "radix-ui";
import { type KeyboardEvent, useState } from "react";
import menu from "../../ui/Menu.module.css";
import styles from "./Setup.module.css";
import { isoDay, today } from "./when-form.ts";
import { clockText, dayText } from "./words.ts";

const pad = (value: number) => String(value).padStart(2, "0");

// "9", "9am", "9.30pm", "17:30" or "1730", read as "HH:MM"; undefined when it is not a time.
export function readTime(text: string): string | undefined {
  const match = /^(\d{1,2})(?:[:.h]?(\d{2}))?\s*([ap])?\.?m?\.?$/i.exec(text.trim());
  if (match === null) return undefined;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? "0");
  const half = match[3]?.toLowerCase();
  if (minutes > 59 || hours > 23 || (half !== undefined && (hours < 1 || hours > 12))) {
    return undefined;
  }
  if (half === "p" && hours < 12) hours += 12;
  if (half === "a" && hours === 12) hours = 0;
  return `${pad(hours)}:${pad(minutes)}`;
}

// As the computer shows times: with AM and PM, or on a 24-hour clock.
const TWELVE_HOUR = ["h11", "h12"].includes(
  new Intl.DateTimeFormat([], { hour: "numeric" }).resolvedOptions().hourCycle ?? "h23",
);
const HOURS = TWELVE_HOUR
  ? Array.from({ length: 12 }, (_, index) => ({ value: index + 1, text: String(index + 1) }))
  : Array.from({ length: 24 }, (_, index) => ({ value: index, text: pad(index) }));
const MINUTES = Array.from({ length: 60 }, (_, index) => ({ value: index, text: pad(index) }));
const HALVES = [
  { value: 0, text: "AM" },
  { value: 12, text: "PM" },
];

// One wheel of the clock; it keeps its choice in the middle.
function ClockColumn({
  label,
  items,
  selected,
  onPick,
}: {
  label: string;
  items: { value: number; text: string }[];
  selected: number;
  onPick: (value: number) => void;
}) {
  return (
    <div
      className={styles.clockColumn}
      role="listbox"
      aria-label={label}
      ref={(list) => {
        const picked = list?.querySelector<HTMLElement>('[aria-selected="true"]');
        if (list && picked) {
          list.scrollTop = picked.offsetTop - (list.clientHeight - picked.offsetHeight) / 2;
        }
      }}
    >
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="option"
          aria-selected={item.value === selected}
          className={styles.clockOption}
          onClick={() => onPick(item.value)}
        >
          {item.text}
        </button>
      ))}
    </div>
  );
}

// A time picked like an alarm clock, an hour, a minute and AM or PM, or typed as it is said.
export function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (time: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const read = text.trim() === "" ? undefined : readTime(text);
  const [hours = 0, minutes = 0] = value.split(":").map(Number);
  const half = hours >= 12 ? 12 : 0;
  const set = (nextHours: number, nextMinutes: number) =>
    onChange(`${pad(nextHours)}:${pad(nextMinutes)}`);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || read === undefined) return;
    event.preventDefault();
    onChange(read);
    setOpen(false);
  };
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setText("");
      }}
    >
      <Popover.Trigger className={styles.inline} aria-label={`${label}: ${clockText(value)}`}>
        <Clock size={14} aria-hidden />
        {clockText(value)}
        <ChevronDown size={14} className={styles.chevron} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={`${menu.surface} ${styles.picker}`}
          align="start"
          sideOffset={6}
        >
          <input
            className={styles.pickerInput}
            aria-label={label}
            placeholder={`Type a time, such as ${TWELVE_HOUR ? "8:43pm" : "20:43"}`}
            value={text}
            // biome-ignore lint/a11y/noAutofocus: the picker opens to take a typed time
            autoFocus
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
          />
          {text.trim() === "" ? null : (
            <p className={styles.pickerNote} aria-live="polite">
              {read === undefined ? (
                "Not a time yet."
              ) : (
                <>
                  Read as <b>{clockText(read)}</b>. Press Enter to use it.
                </>
              )}
            </p>
          )}
          <div className={styles.clock} data-twelve={TWELVE_HOUR || undefined}>
            <ClockColumn
              label="Hour"
              items={HOURS}
              selected={TWELVE_HOUR ? hours % 12 || 12 : hours}
              onPick={(picked) => set(TWELVE_HOUR ? (picked % 12) + half : picked, minutes)}
            />
            <ClockColumn
              label="Minute"
              items={MINUTES}
              selected={minutes}
              onPick={(picked) => set(hours, picked)}
            />
            {TWELVE_HOUR ? (
              <ClockColumn
                label="AM or PM"
                items={HALVES}
                selected={half}
                onPick={(picked) => set((hours % 12) + picked, minutes)}
              />
            ) : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// "30 Nov", "30/11/2026" or "2026-11-30"; a date with no year is the next one to come.
export function readDate(text: string, now = new Date()): string | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  const numeric = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?$/.exec(trimmed);
  let date: Date;
  if (iso !== null) date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  else if (numeric !== null) {
    // Day first, as most of the world writes it.
    const year = numeric[3] === undefined ? now.getFullYear() : Number(numeric[3]);
    date = new Date(year < 100 ? 2000 + year : year, Number(numeric[2]) - 1, Number(numeric[1]));
  } else {
    const parsed = new Date(/\d{4}/.test(trimmed) ? trimmed : `${trimmed} ${now.getFullYear()}`);
    if (Number.isNaN(parsed.getTime())) return undefined;
    date = parsed;
  }
  if (Number.isNaN(date.getTime())) return undefined;
  if (iso === null && !/\d{4}/.test(trimmed) && isoDay(date) < isoDay(now)) {
    date.setFullYear(date.getFullYear() + 1);
  }
  return isoDay(date);
}

const shifted = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return isoDay(date);
};

function quickPicks(): { label: string; date: string }[] {
  const toMonday = (8 - new Date().getDay()) % 7 || 7;
  return [
    { label: "Today", date: today() },
    { label: "Tomorrow", date: shifted(1) },
    { label: "Next Monday", date: shifted(toMonday) },
    { label: "In a week", date: shifted(7) },
  ];
}

// Weeks start on the computer's own first day.
function firstWeekday(): number {
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  const first = locale.getWeekInfo?.().firstDay ?? locale.weekInfo?.firstDay ?? 1;
  return first % 7;
}

// A date typed or picked: four quick picks, then a month to page through. Days before `from`
// are greyed out; today has a ring.
export function DateField({
  label,
  value,
  from = today(),
  onChange,
}: {
  label: string;
  value: string;
  from?: string;
  onChange: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const picked = new Date(`${value}T12:00:00`);
  const [month, setMonth] = useState(() => new Date(picked.getFullYear(), picked.getMonth(), 1));
  const start = firstWeekday();
  const blanks = (month.getDay() - start + 7) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const names = Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 10, 1 + ((start + index) % 7)).toLocaleDateString([], { weekday: "short" }),
  );
  const read = readDate(text);
  const usable = read !== undefined && read >= from;
  const pick = (date: string) => {
    onChange(date);
    setOpen(false);
  };
  const shift = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setText("");
        if (next) setMonth(new Date(picked.getFullYear(), picked.getMonth(), 1));
      }}
    >
      <Popover.Trigger className={styles.inline} aria-label={`${label}: ${dayText(value)}`}>
        <CalendarDays size={14} aria-hidden />
        {dayText(value)}
        <ChevronDown size={14} className={styles.chevron} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={`${menu.surface} ${styles.picker}`}
          align="start"
          sideOffset={6}
        >
          <input
            className={styles.pickerInput}
            aria-label={label}
            placeholder={dayText(value)}
            value={text}
            // biome-ignore lint/a11y/noAutofocus: the picker opens to take a typed date
            autoFocus
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !usable) return;
              event.preventDefault();
              pick(read);
            }}
          />
          {text.trim() === "" ? null : (
            <p className={styles.pickerNote} aria-live="polite">
              {read === undefined ? (
                "Not a date yet. Try 30 Nov or 30/11/2026."
              ) : !usable ? (
                "That day has passed."
              ) : (
                <>
                  Read as <b>{dayText(read)}</b>. Press Enter to use it.
                </>
              )}
            </p>
          )}
          <div className={styles.quick}>
            {quickPicks().map((quick) => (
              <button
                key={quick.label}
                type="button"
                className={styles.quickPick}
                aria-pressed={quick.date === value}
                disabled={quick.date < from}
                onClick={() => pick(quick.date)}
              >
                {quick.label}
              </button>
            ))}
          </div>
          <div className={styles.calendarHead}>
            <span>{month.toLocaleDateString([], { month: "long", year: "numeric" })}</span>
            <span>
              <button
                type="button"
                className={styles.calendarStep}
                aria-label="Month before"
                onClick={() => shift(-1)}
              >
                <ChevronLeft size={15} aria-hidden />
              </button>
              <button
                type="button"
                className={styles.calendarStep}
                aria-label="Month after"
                onClick={() => shift(1)}
              >
                <ChevronRight size={15} aria-hidden />
              </button>
            </span>
          </div>
          <div className={styles.calendarGrid}>
            {names.map((name) => (
              <span key={name} className={styles.calendarDay} aria-hidden>
                {name.slice(0, 2)}
              </span>
            ))}
            {Array.from({ length: blanks }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: blank cells before the 1st never move
              <span key={`blank-${index}`} />
            ))}
            {Array.from({ length: days }, (_, index) => {
              const date = isoDay(new Date(month.getFullYear(), month.getMonth(), index + 1));
              return (
                <button
                  key={date}
                  type="button"
                  className={styles.calendarCell}
                  aria-pressed={date === value}
                  aria-label={dayText(date)}
                  aria-current={date === today() ? "date" : undefined}
                  disabled={date < from}
                  onClick={() => pick(date)}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
