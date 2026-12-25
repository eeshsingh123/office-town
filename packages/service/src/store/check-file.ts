import { Worker } from "node:worker_threads";

// Reading a large file takes seconds, so it happens beside the agents' work, not in it. A row that
// breaks a rule of its table is not damage: the file still reads and copies well.
const CHECK = `
const { workerData, parentPort } = require("node:worker_threads");
const { DatabaseSync } = require("node:sqlite");
let whole = false;
try {
  const db = new DatabaseSync(workerData);
  db.exec("PRAGMA ignore_check_constraints = ON");
  // An empty file reads as a whole, empty database.
  whole = db.prepare("PRAGMA user_version").get().user_version > 0 &&
    Object.values(db.prepare("PRAGMA quick_check(1)").get())[0] === "ok";
  // One file, with no log beside it.
  db.exec("PRAGMA journal_mode = DELETE");
  db.close();
} catch {
  whole = false;
}
parentPort.postMessage(whole);
`;

export function isWholeFile(file: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(CHECK, { eval: true, workerData: file });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", () => resolve(false));
  });
}
