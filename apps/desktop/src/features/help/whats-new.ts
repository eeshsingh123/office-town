import { type LucideIcon, Plug, Rss, Wrench } from "lucide-react";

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
    title: "The chief's work in Tasks, Feed previews and the office floor",
    icon: Rss,
    changes: [
      "Tasks lists every department task the chief handed out, under the chief's goal and named by its part, also after the goal is finished",
      "A chief's goal page shows the chief, each department's part and the people on it, with their status. Drag the edge of that list to widen it. A sub-agent hangs from the agent that started it and says when its result went back",
      "Feed shows a result's files as a grid of previews, up to four with a count for the rest. Text files show their first lines",
      "On the office floor, walking into the chief's room opens the chief, its lines to the departments it used stay after the goal ends, and holding Space while you drag moves the floor",
      "A task on the Board opens that task. A department named in the chief's list or on a task page opens its settings. Usage by team is grouped by account or team, biggest first",
    ],
  },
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
