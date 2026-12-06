import { Code, LayoutDashboard, type LucideIcon, Rss, Wrench } from "lucide-react";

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
    title: "A smoother office floor and a bigger Library",
    icon: Wrench,
    changes: [
      "Walking on the office floor stays smooth with many teams: each step moves only you, not the whole floor",
      "Add folders in the Library picks several folders at once. The Library takes files of any size, and a file sent with a message can be up to 100 MB, up from 20 MB",
      "In a team's Files, Add from Library is off when every Library file is already given to the team, and says so when you point at it. Before, it opened an empty menu",
    ],
  },
  {
    date: "2026-12-06",
    title: "A new Home",
    icon: LayoutDashboard,
    changes: [
      "Home shows four tiles under the Describe box: what needs you, what is working, what to review and the tokens used in the last 7 days. Each opens its list",
      "Below them, what waits for you with an Answer or Review button, your tasks in Working, To review and Recent tabs with each task's step, and the latest Feed posts",
      "An Activity card shows the tasks started each day or each week, coloured by team, the tokens used under each, and under the chart two calendars side by side: tasks per day and tokens per day over the past 2 months",
      "Upcoming automation runs on Home list each planned run, its team and when it runs",
      "An answered question shows what was asked in a shaded block and your answer under it, in Needs you and Feed. Waiting and Answered are tabs under the Needs you title",
    ],
  },
  {
    date: "2026-12-06",
    title: "Past answers and an output's code",
    icon: Code,
    changes: [
      "An answered question in Feed shows what the agent asked and what you answered",
      "Needs you has an Answered list of the questions, approvals and plans you answered before, with search",
      "A page an agent made has a Code view beside its preview: read, copy and edit its code, then save. Code and text files open in the same editor",
      "Saving is refused if the file changed since you opened it, so an agent's newer change is never lost unless you choose to save over it",
    ],
  },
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
