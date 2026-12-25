import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { copyFile, mkdir, rename, statfs } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Backup } from "@office-town/contract";
import { isWholeFile } from "./check-file.ts";
import { transaction } from "./database.ts";
import type { Store } from "./store.ts";

const FOLDER = "backups";
const STORE = "store.db";
const COPY = /^store-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z\.db$/;
const BEFORE_UPDATE = /^store\.db\.bak-v\d+$/;
const PART = ".part";
const LOGS = ["", "-wal", "-shm"];
const KEPT = 3;
// Older copies go once they pass this together, so a large history never fills the disk.
const OLDER_MOST_BYTES = 2 * 1024 ** 3;
// Left free after a copy.
const SPARE_BYTES = 512 * 1024 ** 2;

export class BackupError extends Error {
  readonly damaged: boolean;

  constructor(message: string, damaged = false) {
    super(message);
    this.name = "BackupError";
    this.damaged = damaged;
  }
}

const stamp = () => `${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}Z`;
const megabytes = (bytes: number) => `${Math.ceil(bytes / 1024 ** 2)} MB`;
const pathOf = (dataFolder: string, { name, beforeUpdate }: Backup) =>
  beforeUpdate ? join(dataFolder, name) : join(dataFolder, FOLDER, name);

function namesIn(folder: string): string[] {
  return existsSync(folder) ? readdirSync(folder) : [];
}

// Newest first.
export function listBackups(dataFolder: string): Backup[] {
  const copies = namesIn(join(dataFolder, FOLDER)).flatMap((name): Backup[] => {
    const [, day, hour, minute, second] = COPY.exec(name) ?? [];
    if (day === undefined) return [];
    const { size } = statSync(join(dataFolder, FOLDER, name));
    const createdAt = `${day}T${hour}:${minute}:${second}Z`;
    return [{ name, createdAt, bytes: size, beforeUpdate: false }];
  });
  const updates = namesIn(dataFolder).flatMap((name): Backup[] => {
    if (!BEFORE_UPDATE.test(name)) return [];
    const { size, mtime } = statSync(join(dataFolder, name));
    return [{ name, createdAt: mtime.toISOString(), bytes: size, beforeUpdate: true }];
  });
  return [...copies, ...updates].toSorted(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

// The newest is always kept; older ones only up to the number and the size above.
function removeOld(dataFolder: string): void {
  const copies = listBackups(dataFolder).filter(({ beforeUpdate }) => !beforeUpdate);
  let older = 0;
  for (const [index, copy] of copies.entries()) {
    if (index > 0) older += copy.bytes;
    if (index >= KEPT || older > OLDER_MOST_BYTES) rmSync(pathOf(dataFolder, copy));
  }
}

function removeParts(folder: string): void {
  for (const name of namesIn(folder)) if (name.includes(PART)) rmSync(join(folder, name));
}

// Copied in small steps beside the agents' work, checked, and only then given its name, so a copy
// that is listed is whole. Older ones go last.
export async function backUp(
  store: Store,
  dataFolder: string,
  stopped: () => boolean,
): Promise<void> {
  const folder = join(dataFolder, FOLDER);
  await mkdir(folder, { recursive: true });
  removeParts(folder);
  const { databaseBytes } = await store.size();
  const { bavail, bsize } = await statfs(folder);
  const needed = databaseBytes + SPARE_BYTES;
  if (bavail * bsize < needed) {
    throw new BackupError(`There is not enough free disk space. It needs ${megabytes(needed)}.`);
  }
  const part = join(folder, `store${PART}`);
  try {
    await store.copyTo(part, stopped);
    // A copy has the same pages as the history, so damage in it is damage there.
    if (!(await isWholeFile(part))) {
      throw new BackupError("Office Town's saved history is damaged.", true);
    }
    await rename(part, join(folder, `store-${stamp()}.db`));
  } finally {
    removeParts(folder);
  }
  removeOld(dataFolder);
}

// The files of a restore under way, beside the store: the copy to open next, whether to keep what
// it replaces, and what it replaced.
const restoreFiles = (dataFolder: string) => {
  const store = join(dataFolder, STORE);
  return { store, next: `${store}.restore`, note: `${store}.restoring`, old: `${store}.replaced` };
};

function moveStore(from: string, to: string): void {
  for (const log of LOGS) if (existsSync(from + log)) renameSync(from + log, to + log);
}

function removeStore(file: string): void {
  for (const log of LOGS) rmSync(file + log, { force: true });
}

const damagedName = (dataFolder: string) => join(dataFolder, `store-damaged-${stamp()}.db`);

// Sets a copy up to be opened at the next start, which `openRestored` does. `keepOld`: what it
// replaces has no copy of its own, so its file stays.
export async function prepareRestore(
  dataFolder: string,
  backup: Backup,
  keepOld: () => Promise<boolean>,
): Promise<void> {
  const { next, note } = restoreFiles(dataFolder);
  const part = `${next}${PART}`;
  try {
    await copyFile(pathOf(dataFolder, backup), part);
    if (!(await isWholeFile(part))) {
      throw new BackupError("This copy is damaged. Pick another one.");
    }
    writeFileSync(note, (await keepOld()) ? "keep" : "remove");
    renameSync(part, next);
  } finally {
    rmSync(part, { force: true });
  }
}

// Before the store opens: puts a prepared copy in its place. Each step can be cut off and done again.
export function placeRestored(dataFolder: string): void {
  const { store, next, note, old } = restoreFiles(dataFolder);
  if (!existsSync(next)) {
    // Cut off before there was a copy to open, so the store is as it was.
    if (!existsSync(old)) rmSync(note, { force: true });
    return;
  }
  moveStore(store, old);
  renameSync(next, store);
}

// Once it opened. What it would do again, such as a message already sent or a run that already
// happened after the copy was made, is left out: automations start from now.
export function settleRestored(dataFolder: string, db: DatabaseSync): void {
  const { note, old } = restoreFiles(dataFolder);
  if (!existsSync(note)) return;
  transaction(db, () => {
    db.exec(`
      UPDATE outbox SET state = 'failed' WHERE state = 'waiting';
      UPDATE automations SET next_run_at = NULL, source_state = NULL;
      UPDATE automation_events SET pending = 0;
    `);
    db.prepare(`
      UPDATE automation_runs
      SET status = CASE status WHEN 'waiting' THEN 'skipped' ELSE 'stopped' END,
          reason = 'An older copy of the history was restored.', ended_at = ?
      WHERE ended_at IS NULL`).run(Date.now());
  });
  if (readFileSync(note, "utf8") === "keep") moveStore(old, damagedName(dataFolder));
  else removeStore(old);
  rmSync(note);
}

// The restored copy did not open, so what was there comes back. False when no restore was under way.
export function undoRestored(dataFolder: string): boolean {
  const { store, note, old } = restoreFiles(dataFolder);
  if (!existsSync(note) || !existsSync(old)) return false;
  removeStore(store);
  moveStore(old, store);
  rmSync(note);
  return true;
}

export async function newestGood(dataFolder: string): Promise<Backup | undefined> {
  for (const copy of listBackups(dataFolder)) {
    if (await isWholeFile(pathOf(dataFolder, copy))) return copy;
  }
  return undefined;
}

// The user's choice for a damaged store: its newest good copy, or an empty one. The damaged file is
// kept beside it.
export async function recoverStore(dataFolder: string, choice: "newest" | "empty"): Promise<void> {
  const copy = choice === "newest" ? await newestGood(dataFolder) : undefined;
  if (choice === "newest" && copy === undefined) {
    throw new BackupError("There is no copy that can be opened.");
  }
  if (copy !== undefined) return prepareRestore(dataFolder, copy, async () => true);
  moveStore(restoreFiles(dataFolder).store, damagedName(dataFolder));
}
