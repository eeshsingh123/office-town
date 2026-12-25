import type { Onboarding } from "@office-town/contract";
import {
  BookOpen,
  Bug,
  CalendarCheck,
  FileText,
  FolderOpen,
  FolderSearch,
  Inbox,
  type LucideIcon,
  Map as MapIcon,
  Newspaper,
  Scale,
  ScanSearch,
  Telescope,
} from "lucide-react";
import { SOLO, teamTarget } from "../new-task/targets.ts";
import { READY_TEAMS } from "../ready-made/teams.ts";

export type Purpose = NonNullable<Onboarding["purpose"]>;

export const PURPOSES: { value: Purpose; label: string }[] = [
  { value: "software", label: "Building software" },
  { value: "business", label: "Running a business" },
  { value: "exploring", label: "Everyday things" },
];

// A task, written out with {blanks} to fill in, or an automation set up from a recipe.
type Job =
  | { kind: "task"; prompt: string; team?: string; needsProject?: true }
  | { kind: "automation"; recipe: string; runs: string };

export interface Starter {
  id: string;
  purpose: Purpose;
  icon: LucideIcon;
  title: string;
  youGet: string;
  job: Job;
}

// Real jobs, four for each kind of use, written so the result is worth keeping.
export const STARTERS: Starter[] = [
  {
    id: "review-changes",
    purpose: "software",
    icon: ScanSearch,
    title: "Review my latest changes",
    youGet: "The real problems, worst first, each with its file, line and fix",
    job: {
      kind: "task",
      team: "code-review-team",
      needsProject: true,
      prompt:
        "Review the changes on the current branch of this project. List real problems only, worst first. For each one give the file and line, when it goes wrong, and how to fix it. Do not change any files.",
    },
  },
  {
    id: "fix-bug",
    purpose: "software",
    icon: Bug,
    title: "Fix a bug",
    youGet: "The smallest fix, a test that proves it, and what caused it",
    job: {
      kind: "task",
      team: "bug-fix-team",
      needsProject: true,
      prompt:
        "This goes wrong in the project: {what happens}. It should do this instead: {what you expected}.\n\nFind the cause and make the smallest fix. Add a test that fails without the fix. Then tell me the cause in two sentences.",
    },
  },
  {
    id: "explain-project",
    purpose: "software",
    icon: BookOpen,
    title: "Explain this project to me",
    youGet: "One page: what it does, how to run it, and where to be careful",
    job: {
      kind: "task",
      needsProject: true,
      prompt:
        "Write a guide to this project for someone joining it today. Say what it does, how to run it, what the main parts are and how they work together. End with the three places that are riskiest to change, and why. Show it as a page. Do not change the project.",
    },
  },
  {
    id: "nightly-tests",
    purpose: "software",
    icon: CalendarCheck,
    title: "Check my tests every night",
    youGet: "A note only when a test breaks, with the likely cause",
    job: { kind: "automation", recipe: "nightly-test-check", runs: "Runs every night" },
  },
  {
    id: "notes-to-document",
    purpose: "business",
    icon: FileText,
    title: "Turn notes into a document",
    youGet: "A finished page you can send, written only from your notes",
    job: {
      kind: "task",
      team: "content-team",
      prompt:
        "Turn my notes into a {proposal, report or email} for {who will read it}. Keep it to one page. If something important is missing, ask me instead of making it up.\n\nMy notes: {paste your notes here}",
    },
  },
  {
    id: "compare-options",
    purpose: "business",
    icon: Scale,
    title: "Compare options before I decide",
    youGet: "A recommendation, one table, and a link for every claim",
    job: {
      kind: "task",
      team: "research-desk",
      prompt:
        "Compare {the products or options} for {what you need it for}. Cover the price, the limits and what people complain about. Start with what you recommend and why, then one table, then a link for every claim.",
    },
  },
  {
    id: "search-folder",
    purpose: "business",
    icon: FolderSearch,
    title: "List dates, amounts and to-dos in a folder",
    youGet: "Every date, amount and thing to do, the soonest first",
    job: {
      kind: "task",
      prompt:
        "Read every file in {the folder, such as C:/Contracts}. List every date, amount and thing I have to do, the soonest first, with the file each one came from. Say which files you could not read. Do not change any file.",
    },
  },
  {
    id: "inbox-digest",
    purpose: "business",
    icon: Inbox,
    title: "Sum up my inbox every morning",
    youGet: "The emails that need a reply first, then the rest in one line each",
    job: { kind: "automation", recipe: "inbox-digest", runs: "Runs on weekdays" },
  },
  {
    id: "answer-question",
    purpose: "exploring",
    icon: Telescope,
    title: "Answer a question with sources",
    youGet: "The answer in two sentences, then the reasons with links",
    job: {
      kind: "task",
      team: "research-desk",
      prompt:
        "Find out {your question}. Give me the answer in two sentences first, then the reasons, with a link for every claim. Say where sources disagree and what you could not check.",
    },
  },
  {
    id: "plan-trip",
    purpose: "exploring",
    icon: MapIcon,
    title: "Plan a trip",
    youGet: "A page for each day, what it costs, and what to book first",
    job: {
      kind: "task",
      prompt:
        "Plan {number of days} in {place} for {who is going}, with a budget of {amount}. Give each day a short plan that keeps places close together. Add a table of what it all costs, and mark what has to be booked early. Show it as a page.",
    },
  },
  {
    id: "tidy-folder",
    purpose: "exploring",
    icon: FolderOpen,
    title: "Tidy a messy folder",
    youGet: "A plan of new folders for you to approve, then the files moved into them",
    job: {
      kind: "task",
      prompt:
        "Tidy up {the folder, such as my Downloads}. First show me the folders you would make and what goes in each, and wait for my OK. Then move the files. Never delete anything: list what looks like a copy or no longer needed, and I will decide.",
    },
  },
  {
    id: "topic-news",
    purpose: "exploring",
    icon: Newspaper,
    title: "Follow the news on my topics",
    youGet: "Five stories each morning with why they matter",
    job: { kind: "automation", recipe: "morning-brief", runs: "Runs on weekdays" },
  },
];

export const starterById = (id: string | undefined) =>
  STARTERS.find((starter) => starter.id === id);

export const startersFor = (purpose: Purpose) =>
  STARTERS.filter((starter) => starter.purpose === purpose);

export const isStarterText = (text: string) =>
  STARTERS.some(({ job }) => job.kind === "task" && job.prompt === text);

// Who takes a starter's task: its ready-made team, or one assistant.
export const starterTarget = ({ job }: Starter) =>
  job.kind === "task" && job.team !== undefined ? teamTarget(job.team) : SOLO;

export const whoDoes = ({ job }: Starter): string =>
  job.kind === "automation"
    ? job.runs
    : (READY_TEAMS.find((team) => team.id === job.team)?.name ?? "Assistant");

const BLANK = /\{[^{}]+\}/g;

// The starter's own blanks still in the text; braces the user typed are left alone.
export function blanksIn(text: string, starter: Starter | undefined): string[] {
  if (starter?.job.kind !== "task") return [];
  return (starter.job.prompt.match(BLANK) ?? []).filter((blank) => text.includes(blank));
}
