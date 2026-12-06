import type { EnvironmentSpec } from "@office-town/contract";
import { systemName } from "./system.ts";

const TITLE_LENGTH = 60;

export function environmentName(environment: EnvironmentSpec): string {
  return environment.kind === "wsl" ? `WSL · ${environment.distro}` : systemName;
}

const POLITE_START =
  /^(?:(?:hey|hi|hello|ok|okay)[,!.]?\s+)?(?:(?:please|pls|kindly)\s+)?(?:(?:can|could|would|will) you\s+(?:please\s+)?|i (?:want|need|would like) you to\s+|help me\s+)?/i;

// A short title from the prompt's first sentence, without the polite opening: "Hi, can you
// please write a haiku about the sea. Keep it short" reads "Write a haiku about the sea".
export function taskTitle(prompt: string): string {
  const line = prompt.trim().split("\n")[0] ?? "";
  const sentence = (line.split(/(?<=[.!?])\s+/)[0] ?? line).replace(/[.!?]+$/, "");
  const rest = sentence.replace(POLITE_START, "");
  const title = rest === "" ? sentence : `${rest[0]?.toUpperCase() ?? ""}${rest.slice(1)}`;
  if (title.length <= TITLE_LENGTH) return title;
  const cut = title.slice(0, TITLE_LENGTH - 1);
  const space = cut.lastIndexOf(" ");
  return `${space > TITLE_LENGTH / 2 ? cut.slice(0, space) : cut}…`;
}

// The title a model wrote for the task, else one from its prompt.
export function taskName(task: { prompt: string; title?: string | undefined }): string {
  return task.title ?? taskTitle(task.prompt);
}

export function elapsed(from: string, to: string): string {
  const seconds = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

// 18200 reads as "18.2k".
export function compactCount(count: number): string {
  if (count < 1000) return String(count);
  if (count < 1_000_000) return `${(count / 1000).toFixed(count < 10_000 ? 1 : 0)}k`;
  return `${(count / 1_000_000).toFixed(1)}M`;
}

export function byteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// "4 min ago", "yesterday", "3 days ago".
export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return `${Math.floor(days / 7)} weeks ago`;
}

// One formatter per format, made once: making one costs about 0.09 ms, which a calendar of dates
// adds up on every draw. The page's locale never changes while it runs.
const DATE_FORMATS = {
  clock: { hour: "2-digit", minute: "2-digit" },
  time: { hour: "numeric", minute: "2-digit" },
  weekday: { weekday: "long" },
  shortWeekday: { weekday: "short" },
  dayMonth: { day: "numeric", month: "short" },
  weekdayDayMonth: { weekday: "short", day: "numeric", month: "short" },
  fullDay: { weekday: "short", day: "numeric", month: "short", year: "numeric" },
  monthYear: { month: "long", year: "numeric" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

export type DateFormat = keyof typeof DATE_FORMATS;

const formatters = Object.fromEntries(
  Object.entries(DATE_FORMATS).map(([name, options]) => [
    name,
    new Intl.DateTimeFormat([], options),
  ]),
) as Record<DateFormat, Intl.DateTimeFormat>;

// Reads like `toLocaleDateString([], options)`, which says "Invalid Date" where a formatter throws.
export function dateText(at: Date | number, format: DateFormat): string {
  if (Number.isNaN(Number(at))) return "Invalid Date";
  return formatters[format].format(at);
}

export function clockTime(iso: string): string {
  return dateText(new Date(iso), "clock");
}

// "14:32" today, "Tuesday 14:32" this past week, "12 Nov 14:32" before that.
export function sinceTime(iso: string, now = Date.now()): string {
  const at = new Date(iso);
  if (at.toDateString() === new Date(now).toDateString()) return clockTime(iso);
  const day =
    now - at.getTime() < 6 * 24 * 60 * 60 * 1000
      ? dateText(at, "weekday")
      : dateText(at, "dayMonth");
  return `${day} ${clockTime(iso)}`;
}

// A time within the next day reads as a clock time, a later one as a day.
export function whenNext(iso: string): string {
  const at = new Date(iso);
  if (at.getTime() - Date.now() < 24 * 60 * 60 * 1000) return `at ${clockTime(iso)}`;
  return dateText(at, "weekday");
}
