import { createHash } from "node:crypto";
import { chmodSync, createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";

// Characters Windows refuses in a file name, and control characters.
const UNSAFE_IN_NAME = /[<>:"/|?*\p{Cc}]/gu;

// Windows also drops a trailing dot or space.
export function safeFileName(name: string): string {
  const safe = basename(name.replaceAll("\\", "/"))
    .replace(UNSAFE_IN_NAME, "_")
    .replace(/[. ]+$/, "")
    .trim();
  return safe === "" ? "file" : safe;
}

export interface SavedFile {
  path: string;
  bytes: number;
  sha256: string;
}

// One folder per attachment, so its name stays the user's and two files of one name never meet.
export class AttachmentFiles {
  readonly #root: string;

  constructor(root: string) {
    this.#root = root;
  }

  #pathOf(id: string, name: string): string {
    const folder = join(this.#root, id);
    mkdirSync(folder, { recursive: true });
    return join(folder, safeFileName(name));
  }

  // Read-only on disk, so what the user picked is what every agent gets.
  save(id: string, name: string, content: Buffer): SavedFile {
    const path = this.#pathOf(id, name);
    writeFileSync(path, content, { flag: "wx" });
    chmodSync(path, 0o444);
    return {
      path,
      bytes: content.length,
      sha256: createHash("sha256").update(content).digest("hex"),
    };
  }

  // Written as it arrives, never whole in memory, so a file of any size fits (D-151). A failed
  // write leaves nothing behind.
  async saveFrom(id: string, name: string, content: AsyncIterable<Uint8Array>): Promise<SavedFile> {
    const path = this.#pathOf(id, name);
    const hash = createHash("sha256");
    let bytes = 0;
    try {
      await pipeline(
        content,
        async function* (chunks: AsyncIterable<Uint8Array>) {
          for await (const chunk of chunks) {
            hash.update(chunk);
            bytes += chunk.length;
            yield chunk;
          }
        },
        createWriteStream(path, { flags: "wx" }),
      );
    } catch (failure) {
      await this.remove(id);
      throw failure;
    }
    chmodSync(path, 0o444);
    return { path, bytes, sha256: hash.digest("hex") };
  }

  async remove(id: string): Promise<void> {
    await rm(join(this.#root, id), { recursive: true, force: true });
  }
}
