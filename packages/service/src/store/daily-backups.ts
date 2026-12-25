import type { BackupList } from "@office-town/contract";
import { BackupError, backUp, listBackups, prepareRestore } from "./backups.ts";
import { RecordNotFoundError, type Store } from "./store.ts";

const MINUTE_MS = 60_000;
// Launch reads providers and brings work back; a copy waits until that is over.
const FIRST_LOOK_MS = 5 * MINUTE_MS;
const LOOK_EVERY_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * 60 * MINUTE_MS;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

// A copy of the history a day while the app is open, and one whenever the user asks.
export class DailyBackups {
  readonly #store: Store;
  readonly #dataFolder: string;
  readonly #restart: () => void;
  #timer: NodeJS.Timeout | undefined;
  #running: Promise<void> | undefined;
  #problem: BackupList["problem"];
  #stopped = false;

  // `restart`: ends the core so the app starts it again, on the restored copy.
  constructor(store: Store, dataFolder: string, restart: () => void) {
    this.#store = store;
    this.#dataFolder = dataFolder;
    this.#restart = restart;
  }

  start(): void {
    this.#lookIn(FIRST_LOOK_MS);
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#timer);
    await this.#running?.catch(() => undefined);
  }

  list(): BackupList {
    const backups = listBackups(this.#dataFolder);
    return this.#problem === undefined ? { backups } : { backups, problem: this.#problem };
  }

  // One at a time: a second ask shares the copy being made.
  now(): Promise<void> {
    this.#running ??= backUp(this.#store, this.#dataFolder, () => this.#stopped)
      .then(
        () => {
          this.#problem = undefined;
        },
        (error: unknown) => {
          const damaged = error instanceof BackupError && error.damaged;
          this.#problem = { damaged, message: messageOf(error) };
          throw error;
        },
      )
      .finally(() => {
        this.#running = undefined;
      });
    return this.#running;
  }

  // The history as it is now is copied first, so a restore can itself be undone.
  async restore(name: string): Promise<void> {
    const backup = listBackups(this.#dataFolder).find((copy) => copy.name === name);
    if (backup === undefined) throw new RecordNotFoundError("backup");
    if (this.#store.listActiveTasks().some((task) => task.state === "working")) {
      throw new BackupError("Agents are still working. Stop them first.");
    }
    await prepareRestore(this.#dataFolder, backup, async () => {
      try {
        await this.now();
        return false;
      } catch (error) {
        // Damaged history cannot be copied, so its file is kept instead.
        if (error instanceof BackupError && error.damaged) return true;
        throw error;
      }
    });
    this.#restart();
  }

  #lookIn(ms: number): void {
    this.#timer = setTimeout(() => {
      this.#look()
        .catch((error: unknown) => console.error("Could not back up the history.", error))
        .finally(() => {
          if (!this.#stopped) this.#lookIn(LOOK_EVERY_MS);
        });
    }, ms);
    this.#timer.unref();
  }

  async #look(): Promise<void> {
    const newest = listBackups(this.#dataFolder).find(({ beforeUpdate }) => !beforeUpdate);
    if (newest !== undefined && Date.now() - Date.parse(newest.createdAt) < DAY_MS) return;
    await this.now();
  }
}
