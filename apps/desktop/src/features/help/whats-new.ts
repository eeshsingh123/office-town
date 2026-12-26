import {
  ChartNoAxesColumn,
  Columns3,
  Cpu,
  DatabaseBackup,
  Diamond,
  LayoutDashboard,
  type LucideIcon,
  MessageCircle,
  Users,
} from "lucide-react";

export interface Release {
  // YYYY-MM-DD, newest first.
  date: string;
  title: string;
  icon: LucideIcon;
  changes: string[];
}

export const RELEASES: Release[] = [
  {
    date: "2026-12-26",
    title: "New names for the people in your departments",
    icon: Users,
    changes: [
      "New people get a friendly first name and a nature word as the last name, such as Hazel Harbor or Otto Pebble, so no one looks like a real person",
      "People you already have keep their names. To rename someone, open their panel in the Office",
    ],
  },
  {
    date: "2026-12-26",
    title: "Milestones that are planned and checked",
    icon: Diamond,
    changes: [
      "With Milestones on, the lead plans the work as a list of milestones, each with what to check, and does them one at a time. It can change the list as it learns more. You can add, edit or remove milestones on the task page",
      "Another agent tries each finished milestone before the next one starts, and sends it back with what failed. If it fails a second time, you are asked what to do. Pick its model in Settings, under New tasks",
      "Each department has its own Milestones and Efficient switches, in its settings. Milestones is on for new departments. For one task, change them under the message box. A goal for the chief uses each department's own switches",
      "Team shows each department's people, its task, its progress, and whether Milestones and Efficient are on. The same icons show in the Office, in Tasks and on the task page",
      "Fixed: icons sat lower than the text beside them, most visibly under the message box",
    ],
  },
  {
    date: "2026-12-26",
    title: "OpenCode chats show their real length",
    icon: MessageCircle,
    changes: [
      "Fixed: with OpenCode 2, the app counted a chat as many times longer than it was. A short chat could be moved to a new one in Efficient mode, or Needs you could ask whether to move it",
    ],
  },
  {
    date: "2026-12-26",
    title: "The model you pick shows everywhere",
    icon: Cpu,
    changes: [
      "When you change a person's model in a task's Details, the model under the message box changes too. Before, it kept the old one until you sent a message. The team list in a task and the Office show the new model as well",
      "If you change it while the person is working, they finish on the model they started with and your next message uses the new one. Before, messages sent soon after they finished still went to the old model",
    ],
  },
  {
    date: "2026-12-25",
    title: "Chats keep your place",
    icon: MessageCircle,
    changes: [
      "In a task, each person's chat opens where you left it when you come back, also after new work has arrived. Before, it could jump to the top or the bottom",
      "A long chat now appears all at once when you open it, instead of piece by piece. Going back to a chat you had open is instant",
      "A line of steps too long to fit shows in full when you hover over it. Click it to open the steps, and the whole line stays readable",
      "Adding a milestone to a task takes one sentence: what the finished work should have. The form says who works on it, and a finished agent continues from where it stopped",
      "The two halves of Home now line up under the number tiles and end at the same height. Latest in Feed shows as many posts as fit",
    ],
  },
  {
    date: "2026-12-25",
    title: "Home numbers and Grok Build",
    icon: ChartNoAxesColumn,
    changes: [
      "Home shows four numbers under the task box again: what needs you, what is working, what to review and the tokens used in the last 7 days. Click one to open its page. The Activity charts are back from your first task",
      "Home has a Worth checking card: tasks that failed or stopped in the last 7 days, automations whose last run failed, and a department that used half or more of your tokens. It shows only when there is something to check",
      "Cursor is now called Grok Build, the name its maker gave it. If you have cursor-agent installed, it keeps working. A new install from Providers uses the new grok program, which can't open chats started in cursor-agent",
      "Your profile shows your picture beside your name and colour, and it changes as you edit. Answer length is one switch, with No preference",
      "In the task box, More is now More options, with an icon. On Team, a closed department shows its name and number of people, without the lead's model. Fixed: numbers and letters sat too high in round badges and faces",
    ],
  },
  {
    date: "2026-12-25",
    title: "Tasks as a board",
    icon: Columns3,
    changes: [
      "Tasks has a List and Board switch at the top. The Board shows a column each for Needs you, In progress, To review and Done, with the same search and filters as the list. It has moved here from the Office",
      "Team has tabs for who needs you, who is working and who is idle. Workspaces has tabs for your folders, Scratch and what is in use now",
      "Templates can be filtered by provider and by free models at the same time. A workspace's Library, Answered in Needs you and Add an app have the same search and filters as the other pages",
      "With more than 8 departments, the sidebar keeps the ones that need you, are working or were used last. All departments, below them, opens Team, where you can search the rest",
      "Switches such as Light and Dark, Preview and Code or Used and Left look the same everywhere, and the picked one is blue",
    ],
  },
  {
    date: "2026-12-25",
    title: "New setup, Home and task page",
    icon: LayoutDashboard,
    changes: [
      "Setup has four steps and ends by starting your first task. New task and Home offer 12 jobs to start from: pick one, fill in the marked blanks and press Start",
      "File edits show removed lines in red and added lines in green, in a task and on the approval that asks for them. Finished steps fold into one line",
      "Allow or Deny a short request on its row in Needs you and on Home. Press 1 to 9 to answer a question. Approvals no longer show in Feed",
      "When a task is ready to review, the bar above the message box opens its result and its list of things to check. File names in replies open the file, and the last reply has Copy. The person whose chat is open is highlighted, and a one-off task names its agent, such as Hazel Harbor (Assistant)",
      "Departments sit under the main pages in the sidebar, and Organise and Setup fold. Fixed: New automation overlapped in a small window, and closing a dialog lost your place on the keyboard",
      "Add a chief works like New department: describe it or build it manually, then check it in a Review step. A drawn example there and in Help shows how a chief works. When you set up several departments at once, each has its own tile",
    ],
  },
  {
    date: "2026-12-25",
    title: "Backups and crash fixes",
    icon: DatabaseBackup,
    changes: [
      "Settings has a Backups section. Your tasks, chats, teams and settings are copied once a day, the last 3 copies are kept, and Restore takes you back to one. If the saved history is ever damaged, the app offers the newest copy when it opens",
      "Office Town starts again by itself after a crash. If it stops more than 3 times in 5 minutes, it asks you what to do",
      "When a provider has lost a chat, the chat says so. Send a message to start a new one with the task and the earlier messages",
      "An agent that never answers is shown as failed, not finished. Paused work that can't resume stays on Home with the reason",
      "Fixed: a chat that failed while it was reopening could not be continued, an app in Connectors could lose its permission settings, and long command output slowed the app down",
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
