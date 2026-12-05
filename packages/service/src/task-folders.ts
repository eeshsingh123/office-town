import { randomUUID } from "node:crypto";
import { mkdirSync, opendirSync, readdirSync, rmdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { SessionOptions, WorkspaceRecord } from "@office-town/contract";
import type { Store } from "./store/store.ts";

// Where a task's agents work: the first folder, then the others they may edit, then read only.
export interface TaskFolders {
  workspacePath: string;
  additionalPaths: string[];
  readOnlyPaths: string[];
  // The first folder is this task's own, made for it in a Scratch workspace.
  scratch?: boolean;
}

// In what a Scratch task's agents read first, so one folder stays one folder.
export const SCRATCH_ASK =
  "This task has its own folder, the one you start in. Put every file in it: never make a folder beside it or write outside it.";

export class FolderNotFoundError extends Error {
  constructor(folder: string) {
    super(`The folder "${folder}" does not exist.`);
    this.name = "FolderNotFoundError";
  }
}

export class FolderNotOpenError extends Error {
  constructor() {
    super(
      "Office Town can't open this folder. Allow it in System Settings > Privacy & Security > Files and Folders.",
    );
    this.name = "FolderNotOpenError";
  }
}

// macOS asks the user before an app reads Documents, Desktop, Downloads, iCloud Drive or an outside
// disk. Reading one entry when the folder is added asks while the user is there, not mid-task.
function askForFolderAccess(folder: string): void {
  if (process.platform !== "darwin") return;
  try {
    const listing = opendirSync(folder);
    listing.readSync();
    listing.closeSync();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EPERM" || code === "EACCES") throw new FolderNotOpenError();
    throw error;
  }
}

export function requireFolders(folders: string[]): void {
  for (const folder of folders) {
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
      throw new FolderNotFoundError(folder);
    }
  }
}

// The folders each Scratch workspace makes its tasks in.
function scratchRoots(store: Store): string[] {
  return store
    .listWorkspaces()
    .filter((workspace) => workspace.kind === "scratch")
    .flatMap((workspace) =>
      workspace.folders[0] === undefined ? [] : [workspace.folders[0].path],
    );
}

// A Scratch task folder holds nothing the app needs, so one that was deleted is made again.
function isScratchTaskFolder(store: Store, folder: string): boolean {
  const parent = resolve(dirname(folder));
  return scratchRoots(store).some((root) => resolve(root) === parent);
}

// A resumed session runs where it started, so its folders must still be there. With `restore`, a
// Scratch task folder that is gone is made again; without it, a check counts it as there.
export function requireSessionFolders(
  store: Store,
  { workspacePath, additionalPaths = [] }: SessionOptions,
  restore = false,
): void {
  const ownFolder = workspacePath !== undefined && isScratchTaskFolder(store, workspacePath);
  if (ownFolder && restore) mkdirSync(workspacePath, { recursive: true });
  requireFolders(
    workspacePath === undefined || (ownFolder && !restore)
      ? additionalPaths
      : [workspacePath, ...additionalPaths],
  );
}

const TASK_FOLDER = /^d{4}-d{2}-d{2} d{2}-d{2} [0-9a-f]{8}$/;
const EMPTY_KEPT_MS = 24 * 60 * 60 * 1000;

// Every Scratch task gets a folder when it starts, and many end with nothing in it. An empty one
// untouched for a day goes at start-up; a task resumed later gets it back (requireSessionFolders).
export function clearEmptyScratchFolders(store: Store, now = Date.now()): void {
  for (const root of scratchRoots(store)) {
    let names: string[];
    try {
      names = readdirSync(root);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!TASK_FOLDER.test(name)) continue;
      const folder = join(root, name);
      try {
        const info = statSync(folder);
        if (!info.isDirectory() || now - info.mtimeMs < EMPTY_KEPT_MS) continue;
        if (readdirSync(folder).length === 0) rmdirSync(folder);
      } catch {
        // In use or already gone: left for the next start.
      }
    }
  }
}

export const pathsOf = (workspace: WorkspaceRecord): string[] =>
  workspace.folders.map((folder) => folder.path);

export function workspacePaths(store: Store, workspaceId: string): string[] {
  const workspace = store.getWorkspace(workspaceId);
  return workspace === undefined ? [] : pathsOf(workspace);
}

// A Scratch workspace's first folder is made when a task needs it.
export function requireWorkspaceFolders({
  kind,
  folders,
}: Pick<WorkspaceRecord, "kind" | "folders">) {
  const paths = folders.slice(kind === "scratch" ? 1 : 0).map((folder) => folder.path);
  requireFolders(paths);
  for (const path of paths) askForFolderAccess(path);
}

// Scratch gives each task a new folder, so tasks never overwrite each other; its parent is made if
// missing, as the default one is only made when first needed.
export function foldersForTask(store: Store, workspaceId: string): TaskFolders {
  const { kind, folders } = store.useWorkspace(workspaceId);
  const [main, ...others] = folders;
  if (main === undefined) throw new FolderNotFoundError(workspaceId);
  requireFolders(others.map((folder) => folder.path));
  if (kind === "scratch") mkdirSync(main.path, { recursive: true });
  else requireFolders([main.path]);
  return {
    workspacePath: kind === "scratch" ? createTaskFolder(main.path, new Date()) : main.path,
    additionalPaths: others.filter((folder) => folder.access === "edit").map((f) => f.path),
    readOnlyPaths: others.filter((folder) => folder.access === "read").map((f) => f.path),
    ...(kind === "scratch" ? { scratch: true } : {}),
  };
}

// The time and an id, never the prompt: an agent took a cut-off sentence for a wrong name and made
// the full one beside it. The app shows an alias (`scratchAlias`).
function createTaskFolder(parent: string, now: Date): string {
  const two = (part: number) => String(part).padStart(2, "0");
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const time = `${two(now.getHours())}-${two(now.getMinutes())}`;
  const folder = join(parent, `${day} ${time} ${randomUUID().slice(0, 8)}`);
  mkdirSync(folder);
  return folder;
}
