import { type Keep, readKept, useKept, writeKept } from "../../store/kept.ts";
import { paneFlag } from "../../ui/pane.ts";

const COLLAPSED = paneFlag("sidebar-collapsed");

export type FoldedGroup = "Organise" | "Setup";
const FOLDED: Keep<FoldedGroup[]> = {
  name: "sidebar-folded",
  lasts: "saved",
  start: [],
  parse: (saved) =>
    Array.isArray(saved)
      ? saved.filter((one): one is FoldedGroup => one === "Organise" || one === "Setup")
      : undefined,
};

export function useFolded(group: FoldedGroup): [boolean, () => void] {
  const [folded, setFolded] = useKept(FOLDED);
  const on = folded.includes(group);
  return [on, () => setFolded(on ? folded.filter((one) => one !== group) : [...folded, group])];
}

// A new user starts with the pages the first tasks need; the rest is one click away.
export const foldForNewUser = () => writeKept(FOLDED, ["Organise", "Setup"]);

export const useSidebarCollapsed = () => useKept(COLLAPSED)[0];

export function toggleSidebar(): void {
  writeKept(COLLAPSED, !readKept(COLLAPSED));
}
