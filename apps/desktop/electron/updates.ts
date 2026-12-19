import { readFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import electronUpdater from "electron-updater";

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;

// What Settings' About says. "latest" is only said after a check that found nothing newer.
export type UpdateStatus =
  | { state: "unknown" }
  | { state: "checking" }
  | { state: "latest" }
  | { state: "downloading"; version: string }
  | { state: "ready"; version: string }
  // Found, for a build that cannot install it itself: the user downloads it.
  | { state: "available"; version: string }
  | { state: "failed" };

export interface Updates {
  // The version downloaded and waiting to install, if any.
  ready(): string | undefined;
  status(): UpdateStatus;
  // Resolves once the check has an answer; a found update then downloads in the background.
  check(): Promise<UpdateStatus>;
  install(): void;
  // Starts or stops following betas, from the next check.
  followBetas(on: boolean): void;
}

// An unsigned Mac build cannot replace itself (the Mac updater needs a signature), so packaging
// says whether this build installs updates or only tells the user (D-116).
export function updatesInstall(): boolean {
  try {
    const manifest = JSON.parse(readFileSync(join(app.getAppPath(), "package.json"), "utf8"));
    return manifest.updatesInstall !== false;
  } catch {
    return true;
  }
}

export const releasePage = (version: string): string =>
  `https://github.com/eeshsingh123/office-town/releases/tag/v${version}`;

// Following betas takes whichever is newest, a beta or a release; off, only releases (D-75). The
// update downloads in the background and installs on quit, once the core has stopped its agents.
export function followUpdates(betas: boolean, onReady: (version: string) => void): Updates {
  const { autoUpdater } = electronUpdater;
  const installs = updatesInstall();
  autoUpdater.autoDownload = installs;
  const follow = (on: boolean) => {
    // The channel names the update file to read. Setting it also allows going back a version,
    // which would open newer data in an older app, so that is turned off again: a beta that
    // stops following betas keeps its version until a release passes it.
    autoUpdater.channel = on ? "beta" : "latest";
    autoUpdater.allowPrerelease = on;
    autoUpdater.allowDowngrade = false;
  };
  follow(betas);
  let status: UpdateStatus = { state: "unknown" };
  const isReady = () => status.state === "ready";
  autoUpdater.on("checking-for-update", () => {
    if (!isReady()) status = { state: "checking" };
  });
  autoUpdater.on("update-not-available", () => {
    if (!isReady()) status = { state: "latest" };
  });
  autoUpdater.on("update-available", ({ version }) => {
    if (isReady()) return;
    if (installs) {
      status = { state: "downloading", version };
      return;
    }
    status = { state: "available", version };
    onReady(version);
  });
  autoUpdater.on("update-downloaded", ({ version }) => {
    status = { state: "ready", version };
    onReady(version);
  });
  autoUpdater.on("error", (error) => {
    console.error("Could not check for an update.", error);
    if (!isReady()) status = { state: "failed" };
  });
  // The error event above has logged any failure already.
  const check = async (): Promise<UpdateStatus> => {
    await autoUpdater.checkForUpdates().catch(() => undefined);
    return status;
  };
  void check();
  setInterval(() => void check(), CHECK_EVERY_MS);
  return {
    ready: () =>
      status.state === "ready" || status.state === "available" ? status.version : undefined,
    status: () => status,
    check,
    install: () => autoUpdater.quitAndInstall(),
    followBetas: follow,
  };
}
