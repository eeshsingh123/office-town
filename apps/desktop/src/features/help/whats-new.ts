import {
  AtSign,
  DatabaseBackup,
  LayoutDashboard,
  LayoutGrid,
  type LucideIcon,
  MessageCircle,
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
    date: "2026-12-25",
    title: "New setup, Home and task page",
    icon: LayoutDashboard,
    changes: [
      "Setup has four steps and ends by starting your first task. New task and Home offer 12 jobs to start from: pick one, fill in the marked blanks and press Start",
      "File edits show removed lines in red and added lines in green, in a task and on the approval that asks for them. Finished steps fold into one line",
      "Allow or Deny a short request on its row in Needs you and on Home. Press 1 to 9 to answer a question. Approvals no longer show in Feed",
      "When a task is ready to review, the bar above the message box opens its result and its list of things to check. File names in replies open the file, and the last reply has Copy. The person whose chat is open is highlighted, and a one-off task names its agent, such as Hugo Russo (Assistant)",
      "Departments sit under the main pages in the sidebar, and Organise and Setup fold. Fixed: New automation overlapped in a small window, and closing a dialog lost your place on the keyboard",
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
  {
    date: "2026-12-21",
    title: "Calmer chat",
    icon: MessageCircle,
    changes: [
      "Messages you send sit in a soft warm grey box instead of blue, on a task, in chat and in the Office side panel",
      "Your messages show bold, lists, code and line breaks the same on a task and in chat",
      "A long message you send folds after about ten lines, with Show more",
      "Scroll up in a task or a chat and Jump to latest shows above the message box to take you back down",
      "A task's page has the same background as the rest of the app, in light and dark mode",
    ],
  },
  {
    date: "2026-12-21",
    title: "Office layout and any colour",
    icon: LayoutGrid,
    changes: [
      "The Office reads as an org chart: departments in even, centred rows under the chief, and each lead alone at the top of their room with the team below. Arrange rooms at the top of the Office puts rooms you dragged back in place",
      "Pick any colour for a person, a template or yourself: the last swatch opens a picker with a shade area, a hue bar and a hex box. Faces show the exact colour picked",
      "The Talk to pop-up on the Office floor is light in light mode",
      "Fixed: names agents write show in colour in bold text, headings, tables, briefs and results, and after a bracket",
      "Fixed: letters sit in the middle of every face, and faces in the middle of each row of a department's member list in the Office",
    ],
  },
  {
    date: "2026-12-21",
    title: "Tag people in messages",
    icon: AtSign,
    changes: [
      "Type @ in a lead's message box to pick someone from their team. The lead hands that part of the work to the person you tagged, and names agents write show in that person's colour",
      "In the chief's message box, @ lists everyone in your departments",
      "Fixed: the arrow keys now scroll the @, # and / lists to the highlighted item",
      "A person's panel in the Office lists app, model, effort and permissions one per row, with time and tokens as in a task's Details. Long times read in days, such as 15d 6h",
      "Changing the model in a task's Details now changes only that person. To change several people at once, tick them on the department's People tab",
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
