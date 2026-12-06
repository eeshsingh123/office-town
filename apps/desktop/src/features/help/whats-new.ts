import { CalendarClock, type LucideIcon, Plug, Rss, ScrollText, Type, Wrench } from "lucide-react";

export interface Release {
  // YYYY-MM-DD, newest first.
  date: string;
  title: string;
  icon: LucideIcon;
  changes: string[];
}

export const RELEASES: Release[] = [
  {
    date: "2026-12-06",
    title: "The chief's room on the office floor",
    icon: Wrench,
    changes: [
      "On the office floor, the chief's plan line (for example 2 of 3 departments) no longer covers the chief, and the chief's speech bubble no longer covers the Chief sign. The chief's room is a little taller to fit them",
    ],
  },
  {
    date: "2026-12-05",
    title: "Clearer task screens",
    icon: Wrench,
    changes: [
      "Under the message box, the chat shows which model, thinking level and provider it runs on. Click it to open Details",
      "While an agent works between steps, the chat says Working, with how long since its last update",
      "The time in Details counts up every second while the agent works",
      "Tokens show Counting until the provider reports them, instead of 0",
      "In full screen, the version menu opens again, and versions read Version 1, Version 2",
      "Empty Scratch folders older than a day are cleared when the app starts. If you message an older Scratch task whose folder was deleted, it gets a new one",
    ],
  },
  {
    date: "2026-12-05",
    title: "OpenCode's free models are back",
    icon: Wrench,
    changes: [
      "OpenCode's model list shows its free models again, beside your OpenCode Go and other models. Newer OpenCode versions add the free ones a moment after the rest, and the list used to stop before they came",
      "The app's built-in parts, Electron among them, now carry their latest security fixes",
    ],
  },
  {
    date: "2026-11-29",
    title: "Adding apps in Connectors",
    icon: Plug,
    changes: [
      "Add an app now sits under your apps on the Connectors page, with every app in a grid",
      "Add an app lists the apps you already have first, then the best-known: Slack, Discord and Telegram, then Gmail, GitHub, Notion and others",
      "Picking an app to add opens its setup in a side panel, the same one every other connection uses, and that panel is wider",
      "Every app in Add an app works the same way: Gmail, Google Calendar and Google Drive open the side panel too, with the sign-in button inside",
      "Apps you already have show a green Connected pill",
      "Side panels slide in and out smoothly instead of appearing at once",
      "On a ready-made automation that reads Gmail or Google Calendar, Set up now opens the sign-in through Claude instead of scrolling the page",
      "Warnings across the app share one look: what is wrong, what it means, and a button that fixes it",
    ],
  },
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
      "An automation that runs after another sits under it in the list, joined by a line, and names the one it follows",
      "Each automation shows when it runs next, or last ran, in its own column",
    ],
  },
  {
    date: "2026-11-29",
    title: "Pages keep their place",
    icon: ScrollText,
    changes: [
      "Going back to a page opens it where you left it, scrolled to the same spot",
      "A folded team in Tasks lists its open tasks and those to review, then its newest finished ones; Show older tasks reveals the rest",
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
