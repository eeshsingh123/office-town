import {
  Bot,
  CalendarClock,
  FolderGit2,
  Gauge,
  House,
  Inbox,
  LayoutPanelLeft,
  List,
  type LucideIcon,
  Network,
  Plug,
  Plus,
  Rss,
  Search,
  SwatchBook,
  Users,
} from "lucide-react";
import type { CSSProperties } from "react";
import { Use } from "../parts/icons.tsx";

// The app's own sidebar, for the hero's window: the page in view is lit, Needs you carries its
// count, and a department spins while it works.

export type AppPage = "Home" | "Needs you" | "Office" | "Tasks";

const GROUPS: [string, [LucideIcon, string][]][] = [
  [
    "Work",
    [
      [House, "Home"],
      [Rss, "Feed"],
      [Inbox, "Needs you"],
      [List, "Tasks"],
      [CalendarClock, "Automations"],
      [LayoutPanelLeft, "Office"],
    ],
  ],
  [
    "Organise",
    [
      [Users, "Team"],
      [SwatchBook, "Templates"],
      [FolderGit2, "Workspaces"],
    ],
  ],
  [
    "Setup",
    [
      [Bot, "Providers"],
      [Plug, "Connectors"],
      [Gauge, "Usage"],
    ],
  ],
];
const DEPARTMENTS = [
  ["Finance", "#6553ae"],
  ["Game studio", "#5e7a2f"],
  ["Interview prep", "#2f7565"],
  ["Marketing", "#b5602b"],
  ["Research", "#2f7565"],
  ["Trip planning", "#007b93"],
] as const;

export function AppSidebar({
  page,
  waiting,
  working,
}: {
  page: AppPage;
  waiting: number;
  working: string[];
}) {
  const spin = (name: string) => (working.includes(name) ? <i className="spin" /> : null);
  return (
    <div className="side" aria-hidden="true">
      <span className="sd-brand">
        <Use id="mark" />
        Office Town
      </span>
      <span className="sd-new">
        <Plus size={14} />
        New task
        <kbd>Ctrl N</kbd>
      </span>
      <span className="sd-i">
        <Search size={14} />
        Search
        <kbd>Ctrl K</kbd>
      </span>
      {GROUPS.map(([group, items]) => (
        <div className="sd-g" key={group}>
          <small>{group}</small>
          {items.map(([Icon, name]) => (
            <span className={`sd-i${name === page ? " on" : ""}`} data-page={name} key={name}>
              <Icon size={14} />
              {name}
              {name === "Needs you" && waiting ? <b className="sd-n">{waiting}</b> : null}
            </span>
          ))}
        </div>
      ))}
      <span className="sd-i sd-chief">
        <i className="sd-f sq">
          <Network size={10} />
        </i>
        Chief
        {spin("Chief")}
      </span>
      <div className="sd-g">
        <small>Departments</small>
        {DEPARTMENTS.map(([name, colour]) => (
          <span className="sd-i" key={name}>
            <i className="sd-f" style={{ "--c": colour } as CSSProperties}>
              {name[0]}
            </i>
            {name}
            {spin(name)}
          </span>
        ))}
      </div>
    </div>
  );
}
