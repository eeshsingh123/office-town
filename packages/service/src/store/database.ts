import { readdirSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { migrations } from "./migrations.ts";
import { StoreFileError } from "./store.ts";

// So a different SQLite file is never migrated by mistake.
const APPLICATION_ID = 0x4f54_4f57;

const SQLITE_BUSY = 5;
const DAMAGE = new Set([/* SQLITE_CORRUPT */ 11, /* SQLITE_NOTADB */ 26]);

// Never true of a store that is only locked or unreachable, which must not be replaced.
export function isDamage(error: unknown): boolean {
  const code = (error as { errcode?: number }).errcode;
  // The low byte is the kind; the rest says where it was found.
  return code !== undefined && DAMAGE.has(code & 0xff);
}

// Free pages past this go back to the disk, such as after a big prune.
export const FREE_PAGES_KEPT = 1024;

export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  try {
    // The exclusive lock keeps one core per data folder; the OS drops it if the process dies.
    // auto_vacuum works only on a new file; without a size limit the WAL keeps its biggest size.
    db.exec(`
      PRAGMA locking_mode = EXCLUSIVE;
      PRAGMA auto_vacuum = INCREMENTAL;
      PRAGMA journal_mode = WAL;
      PRAGMA journal_size_limit = 8388608;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
    `);
    migrate(db, file);
    if (readNumber(db, "PRAGMA freelist_count") > FREE_PAGES_KEPT) {
      db.exec("PRAGMA incremental_vacuum");
    }
    db.exec("PRAGMA optimize = 0x10002");
  } catch (error) {
    db.close();
    if ((error as { errcode?: number }).errcode === SQLITE_BUSY) {
      throw new StoreFileError(`Office Town is already running and using ${file}.`);
    }
    throw error;
  }
  return db;
}

export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    // Some errors, such as a full disk, already rolled the transaction back.
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

export function readNumber(db: DatabaseSync, sql: string): number {
  return Number(Object.values(db.prepare(sql).get() ?? {})[0]);
}

function migrate(db: DatabaseSync, file: string): void {
  const version = readNumber(db, "PRAGMA user_version");
  const fresh = version === 0 && readNumber(db, "SELECT count(*) FROM sqlite_schema") === 0;
  if (!fresh && readNumber(db, "PRAGMA application_id") !== APPLICATION_ID) {
    throw new StoreFileError(`${file} is not a store of this app.`);
  }
  if (version > migrations.length) {
    throw new StoreFileError(
      `${file} was written by a newer version of the app (schema ${version}, this version knows ${migrations.length}).`,
    );
  }
  if (version === migrations.length) return;
  const backup = `${file}.bak-v${version}`;
  if (!fresh) copyBefore(db, backup);
  // With foreign keys off, dropping the old table does not delete the rows that point at it.
  db.exec("PRAGMA foreign_keys = OFF");
  try {
    for (const [offset, migration] of migrations.slice(version).entries()) {
      transaction(db, () => {
        if (typeof migration === "string") db.exec(migration);
        else migration(db);
        if (db.prepare("PRAGMA foreign_key_check").get() !== undefined) {
          throw new StoreFileError(`${file} has rows that point at nothing after migrating.`);
        }
        if (fresh) db.exec(`PRAGMA application_id = ${APPLICATION_ID}`);
        db.exec(`PRAGMA user_version = ${version + offset + 1}`);
      });
    }
  } finally {
    db.exec("PRAGMA foreign_keys = ON");
  }
  if (!fresh) removeOlderBackups(file, backup);
}

// The user's history cannot be recreated, so a copy is kept before its schema changes. It gets its
// name only once it is whole, so one cut off half-way is never taken for a copy.
function copyBefore(db: DatabaseSync, backup: string): void {
  const part = `${backup}.part`;
  rmSync(part, { force: true });
  db.prepare("VACUUM INTO ?").run(part);
  renameSync(part, backup);
}

// Only the copy made before the latest change is kept, so backups never pile up.
function removeOlderBackups(file: string, kept: string): void {
  const prefix = `${basename(file)}.bak-v`;
  for (const name of readdirSync(dirname(file))) {
    if (name.startsWith(prefix) && name !== basename(kept)) rmSync(join(dirname(file), name));
  }
}
