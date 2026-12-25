import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";

const MOST_BYTES = 2 * 1024 * 1024;

const sizeOf = (path: string) => statSync(path, { throwIfNoEntry: false })?.size ?? 0;

// What went wrong, kept on this computer for the user to look at or send. When it is full it
// becomes the ".old" file, replacing the last one, so the two never pass 4 MB.
export class LogFile {
  readonly path: string;

  constructor(path: string) {
    this.path = path;
  }

  write(text: string): void {
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      if (sizeOf(this.path) > MOST_BYTES) renameSync(this.path, `${this.path}.old`);
      appendFileSync(this.path, `[${new Date().toISOString()}] ${text.trimEnd()}\n`);
    } catch (error) {
      console.error("Could not write the log.", error);
    }
  }
}
