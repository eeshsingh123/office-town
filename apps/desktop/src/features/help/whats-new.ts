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
    date: "2026-12-19",
    title: "Choose whether to get betas",
    icon: Wrench,
    changes: [
      "Settings > Storage and About has a Get beta versions switch. On, the app also updates to betas, which bring new features before each release. Off, it updates only to releases",
      "If you installed a beta, the switch starts on, so you keep getting betas after a release comes out",
      "Quitting while agents are closing no longer ends with an error in the background, from Feed saving a post after the app's data was closed",
    ],
  },
  {
    date: "2026-12-07",
    title: "Work summaries that add up",
    icon: Wrench,
    changes: [
      'The one-line summary of an agent\'s work counts each file once: eight changes to the same file now read "Edited 1 file", not "Edited 8 files". Reads, deletes, moves and fetched pages count the same way',
      'A step that failed is no longer counted as done; the summary ends with how many failed, such as "Edited 1 file, 1 failed"',
      'Several uses of the same kind of tool read "Used tools 3 times", not "Used 3 tools"',
    ],
  },
  {
    date: "2026-12-07",
    title: "A smoother app while agents write",
    icon: Wrench,
    changes: [
      "Home, the office floor and the sidebar stay smooth while agents write, and a long answer keeps up as it streams in",
      "A page's picture on a Feed post is sharp: it is taken at the page's full width, and an older, smaller one is taken again when you next see it",
      "A Feed post you have seen before keeps its picture's colours; only its text reads quieter",
      "A follow-up message to a finished task goes on the task's same Feed post, which moves to the top with the newest result and says Updated, instead of a second post",
    ],
  },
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
