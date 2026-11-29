import { CalendarClock, Inbox, type LucideIcon, Rss, ScrollText, Type, Wrench } from "lucide-react";

export interface Release {
  // YYYY-MM-DD, newest first.
  date: string;
  title: string;
  icon: LucideIcon;
  changes: string[];
}

export const RELEASES: Release[] = [
  {
    date: "2026-11-29",
    title: "Automations on one page",
    icon: CalendarClock,
    changes: [
      "Setting up an automation is one page, with a summary of what you'll get beside it",
      "Each run is given today's date, what started it and the last result, so instructions need no placeholders",
      "When an app has something new: pick the app and what to look for, then Check now to see what it finds before saving",
      "An automation's page lists everything it found. Retry a failed one, or run one that never ran, from its menu",
      "Schedules your agents suggest show on Automations with their reason, ready to set up or dismiss",
      "Times are picked like an alarm clock: the hour, the minute, then AM or PM",
      "Next runs show the coming week, so every day you picked is there",
      "Files and options sit inside the instructions box",
      "The runs list shows each run's number and full date and time in their own columns",
      "Draft saved shows only once you have changed something",
      "Picking how an automation starts no longer empties the page",
    ],
  },
  {
    date: "2026-11-29",
    title: "Pages keep their place",
    icon: ScrollText,
    changes: [
      "Going back to a page opens it where you left it, scrolled to the same spot",
      "A folded team in Tasks lists its open tasks, then its newest finished ones; Show older tasks reveals the rest",
    ],
  },
  {
    date: "2026-11-29",
    title: "Clearer wording",
    icon: Type,
    changes: [
      "Settings, automations, connectors, chats and error messages say what they mean in plainer words",
      "When a provider stops unexpectedly, the error names it, such as Claude Code",
      "Continue on a stopped or failed task is now called Resume",
      "Open at login in Settings is now called Open at sign-in",
    ],
  },
  {
    date: "2026-11-28",
    title: "Pictures in Feed",
    icon: Rss,
    changes: [
      "A result that made a page, site or image shows its picture on its Feed post. Click it to open it in Outputs",
      "The newest Feed posts now sit under a Latest heading",
      "Going back to Feed from a task or an output returns you to the post you left",
      "Empty pages show their message in the middle of the page",
    ],
  },
  {
    date: "2026-11-28",
    title: "OpenCode models list again",
    icon: Wrench,
    changes: [
      "The model picker lists OpenCode's models again with OpenCode 2.4, which had left the list empty",
      "The model picker shows each provider by name only, without notes or usage under it",
      "OpenCode agents can no longer set up OpenCode's own automations, which would run outside Office Town. Use Automations instead",
    ],
  },
  {
    date: "2026-11-28",
    title: "Clearer empty pages",
    icon: Inbox,
    changes: [
      "Empty pages show an icon and say what will appear there",
      "When nothing matches your filters, Clear filters shows once, beside the filters",
      "With no automations yet, the Automations page says so",
      "When Feed or Tasks cannot load, Try again shows under the message",
    ],
  },
];

// Several releases can share a day, so one is told apart by its title too.
export const releaseKey = ({ date, title }: Release) => `${date} ${title}`;

const newest = RELEASES[0];
export const LATEST = newest === undefined ? "" : releaseKey(newest);

// What came out since the user last looked; at most the newest few. A mark saved by an older
// version holds only a date, so that day's releases show again once.
export function unseen(seen: string | undefined): Release[] {
  const at = RELEASES.findIndex((release) => releaseKey(release) === seen);
  const fresh =
    seen === undefined
      ? RELEASES
      : at >= 0
        ? RELEASES.slice(0, at)
        : RELEASES.filter((release) => release.date >= seen.slice(0, 10));
  return fresh.slice(0, 2);
}
