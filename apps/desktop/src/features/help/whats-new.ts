import { type LucideIcon, Sparkles, TriangleAlert, Users, Wrench } from "lucide-react";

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
    title: "Real names, more colours and Improve",
    icon: Sparkles,
    changes: [
      "Every new person gets an easy first and last name, such as Maya Patel, never shared with anyone else, and their job shows as the chip beside it. People who shared a first name get a last name once. Rename one from its panel; the handle its lead uses is in its profile",
      "Twelve person colours instead of eight, and each new person takes the colour least used in their department, so a team rarely repeats one",
      "Facts sit side by side instead of in one long line: the AI app's logo, the model and the effort apart, and a person's role, department and app apart in the Office",
      "Apply on a department's People tab works again: it drafts your change and shows it, instead of reloading the app",
      "Stop on a draft now says the last finished version is kept",
      "Improve sits inside the box you write in: a describe box, a new task, a person's instructions, team rules or an automation's task. It rewrites your text as clear, structured Markdown, says what it added, and asks about anything only you know",
      "Pick the model Improve uses from the logo beside its button. It is the same model that drafts departments, chiefs and automations",
      "Improve's questions stay after Use it, so you can answer them and improve again. A long suggestion shows its start, with Show all",
      "Drafting and Improve show their steps in one calm list, with the time so far and Stop. A finished suggestion keeps its steps under Improved in",
      "A person's instructions and an automation's task read formatted until you click them, and so do a describe box and New task when their text is Markdown",
      "Drafting and Improve count toward your usage, shown as Drafting",
      "A new font, Google Sans Flex, and long replies with clearer headings, lists and spacing",
      "In the Office, each desk is a name plate: the person's name, their role in their own colour, and Idle when they have nothing to do. A department's name sits inside its room, and only people who share a role are grouped",
      "Team lists show each person's name with their role as a soft chip in their colour. Faces and chips use calmer, easier-to-read colours in light and dark mode",
      "In a task's chat, the step running now shows its time so far, a failed step says Failed, and Working shows the time since the last update",
      "New task always opens the New task page, even from Home, and Home's task box has Improve too",
      "The Office floor is more compact: desks sit closer and a lead sits beside a small group, so a whole team fits on screen",
      "Templates has two matching sections, Agent templates and Reviewers, each with its own button and a small empty box",
      "Cleaner colours in light and dark mode: neutral warm greys instead of beige, and a charcoal dark mode where cards stand out from the page",
      "When an account runs out, the Office bar says it in a few words, like Claude Code 100% used, and you walk in front of desks, not behind them",
    ],
  },
  {
    date: "2026-12-21",
    title: "A simpler department builder",
    icon: Users,
    changes: [
      "Describing a team shows each step as it is drafted, with Stop. A team of more than five people stops at an outline of groups and roles first, so you can change it before the full draft",
      "Each change you describe applies only that change. The box lists what changed and why, and Undo or History takes you back to any version",
      "A department's page is one column: name, what it does, then its people. Tick people to change their model or effort together, or click one to edit them",
      "People can be put in groups. Each group sits at its own desks in the Office",
      "Drafted people use the model you named, or else your default model, so no model is picked for you",
      "Remove department is now in each department's menu. Deleting its agents and task history also takes it off every Library item and app it was given",
      "Lines across the app read in plain words instead of dots, such as Lead in Research or Opus 5.5 on Claude Code",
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
