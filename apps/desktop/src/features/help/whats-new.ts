import {
  AtSign,
  LayoutGrid,
  type LucideIcon,
  MessageCircle,
  Sparkles,
  TriangleAlert,
  Users,
  Wrench,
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
  {
    date: "2026-12-21",
    title: "Agent names, colours and Improve",
    icon: Sparkles,
    changes: [
      "New people get a unique first and last name, such as Maya Patel. Rename someone from their panel in the Office",
      "Twelve person colours. A new person gets the colour least used in their department",
      "An Improve button in every long text box: describe boxes, New task, instructions, team rules and automation tasks. It rewrites your text and lists what it added. Pick its model from the logo beside the button",
      "Office desks show each person's name, role and status. Task chat shows how long each step has taken",
      "Usage now counts drafting and Improve, under Drafting. Fixed: Apply on a department's People tab reloaded the app",
    ],
  },
  {
    date: "2026-12-21",
    title: "Department builder",
    icon: Users,
    changes: [
      "Describing a team shows each step as it is drafted, with Stop. Teams of more than five people show an outline of groups and roles first",
      "Undo and History on the describe box go back to any earlier version",
      "A department's page is one column. Tick several people to change their model or effort together",
      "Put people in groups. Each group gets its own desks in the Office",
      "Remove department is in each department's menu",
    ],
  },
  {
    date: "2026-12-20",
    title: "Codex sub-agents",
    icon: Wrench,
    changes: [
      "When a Codex agent starts a sub-agent, it shows up under the agent with its own steps and answer, as Claude's do. This works with Codex 0.179",
      "Codex steps that only wait for or message a sub-agent show as steps of the agent, not as extra sub-agents",
      "The tokens a Codex sub-agent uses count toward its agent's usage",
      "Connectors no longer lists ChatGPT's Plugin Management, which agents have no use for",
    ],
  },
  {
    date: "2026-12-19",
    title: "Models a provider no longer offers",
    icon: TriangleAlert,
    changes: [
      "When a provider stops offering a model your agent is saved on, its profile, chat box and task details say so, with the model picker right there. You can't message that agent or start work with it until you pick another model",
      "An automation whose model is gone does not run. Needs you shows it with a model picker: save and run now, or save and skip this run",
      "OpenCode's default model follows OpenCode's newest free DeepSeek Flash, so it keeps working when OpenCode renames or replaces it",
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
