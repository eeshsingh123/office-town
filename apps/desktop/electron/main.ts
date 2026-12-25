import { stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { automationListSchema, OPENS_SAFELY, taskPageSchema } from "@office-town/contract";
import {
  app,
  type BrowserWindow,
  dialog,
  type IpcMainInvokeEvent,
  ipcMain,
  Notification,
  nativeTheme,
  net,
  powerMonitor,
  session,
  shell,
  type Tray,
} from "electron";
import { setAppMenu } from "./app-menu.ts";
import { APP_ORIGIN, registerAppScheme, serveApp } from "./app-protocol.ts";
import { type CoreCommand, CoreDamagedError, type CoreProcess, startCore } from "./core-process.ts";
import { CrashLimit } from "./crash-limit.ts";
import {
  becomeDevApp,
  quitWhenDisconnected,
  reloadOnRebuild,
  showDevIcon,
  startedByDevLoop,
} from "./dev-mode.ts";
import { KeepAwake } from "./keep-awake.ts";
import { LogFile } from "./log-file.ts";
import { pictureOfPage, sizedPicture } from "./page-picture.ts";
import {
  canOpenAtLogin,
  openAtLoginNeedsApproval,
  opensAtLogin,
  readPreferences,
  savePreferences,
  setOpenAtLogin,
} from "./preferences.ts";
import { createTray } from "./tray.ts";
import { followUpdates, releasePage, type Updates, updatesInstall } from "./updates.ts";
import { createWindow, showWindow } from "./window.ts";

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const ICON = file("./icon.png");
// Its @2x twin beside it is picked up by name.
const TRAY_TEMPLATE = file("./iconTemplate.png");
const PRELOAD = file("./preload.cjs");
const UI_FOLDER = file("../dist");
// Installed, the core is plain JS outside the archive (D-75); otherwise the sources run (D-19).
const CORE_ENTRY = app.isPackaged
  ? join(process.resourcesPath, "core", "main.mjs")
  : file("../../../packages/service/src/main.ts");
const QUIT_CHECK_TIMEOUT_MS = 3000;
const APP_ID = app.isPackaged ? "town.office.desktop" : "town.office.desktop.development";

// The core runs on Electron's own Node, so users install no Node (D-34).
const coreCommand: CoreCommand = {
  executable: process.execPath,
  args: [CORE_ENTRY, "--stop-when-stdin-closes"],
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
};

let core: CoreProcess | undefined;
// Set while the core starts, so quitting then still stops it.
let coreStarting: Promise<CoreProcess> | undefined;
let window: BrowserWindow | undefined;
let tray: Tray | undefined;
let updates: Updates | undefined;
let quitting = false;
// A Mac quits from the Dock as well as the menu; either way the user is asked first, unless they
// already agreed or the system is logging out or shutting down.
let quitAgreed = false;
let systemEnding = false;
let askingToQuit: Promise<void> | undefined;
const coreCrashes = new CrashLimit();
let preferences = readPreferences();
const keepAwake = new KeepAwake(
  () => core?.ready,
  () => preferences.keepAwake,
);

if (!app.isPackaged) becomeDevApp();
if (startedByDevLoop()) quitWhenDisconnected();
// After becomeDevApp, which gives the development app its own folders.
const log = new LogFile(join(app.getPath("logs"), "office-town.log"));
registerAppScheme();
if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => open());
  // The Dock icon reopens a window closed to the menu bar.
  app.on("activate", () => open());
  app.on("before-quit", stopCoreFirst);
  app.whenReady().then(start).catch(failToStart);
} else {
  app.quit();
}

async function start(): Promise<void> {
  if (process.platform === "win32") app.setAppUserModelId(APP_ID);
  if (process.platform === "darwin") {
    setAppMenu({ openSettings, quit: () => void confirmQuit() });
    powerMonitor.on("shutdown", () => {
      systemEnding = true;
    });
    if (app.isPackaged && (await offerMoveToApplications())) return;
  }
  await launchCore();
  if (quitting || core === undefined) return;
  serveApp(UI_FOLDER, () => {
    if (core === undefined) throw new Error("The core is not running.");
    return core.ready;
  });
  registerBridge();
  denyPagesPermissions();
  window = createWindow({
    icon: ICON,
    preload: PRELOAD,
    isQuitting: () => quitting,
    closeToTray: () => preferences.closeToTray,
    onHidden: noteTrayOnce,
    onQuit: () => void confirmQuit(),
    onLog: (text) => log.write(text),
  });
  if (!app.isPackaged) showDevIcon(window, APP_ID, ICON);
  window.on("show", () => void keepAwake.check());
  window.on("hide", () => void keepAwake.check());
  window.on("focus", () => void keepAwake.check());
  window.on("blur", () => void keepAwake.check());
  keepAwake.start();
  tray = createTray(
    { icon: ICON, template: TRAY_TEMPLATE },
    { open, quit: () => void confirmQuit() },
  );
  if (!app.isPackaged) reloadOnRebuild(UI_FOLDER, () => window);
  if (app.isPackaged) {
    if (preferences.betaUpdates === undefined) {
      preferences = { ...preferences, betaUpdates: app.getVersion().includes("-") };
      savePreferences(preferences);
    }
    updates = followUpdates(preferences.betaUpdates === true, (version) =>
      window?.webContents.send("update-ready", version),
    );
  }
}

// The first time closing hides the window, say where the app went and how to change it.
function noteTrayOnce(): void {
  if (preferences.trayNoteShown || !Notification.isSupported()) return;
  preferences = { ...preferences, trayNoteShown: true };
  savePreferences(preferences);
  new Notification({
    title: `${app.getName()} is still running`,
    body: `Agents keep working in the ${process.platform === "darwin" ? "menu bar" : "tray"}. To quit when you close the window, change it in Settings.`,
    icon: ICON,
  }).show();
}

// An app run from Downloads or the disk image runs from a temporary place, so the first open
// offers to move it. Returns true when it is moving, as the app then opens again from there.
async function offerMoveToApplications(): Promise<boolean> {
  if (preferences.moveDeclined || app.isInApplicationsFolder()) return false;
  const { response } = await dialog.showMessageBox({
    type: "question",
    message: "Move Office Town to your Applications folder?",
    detail:
      "Outside Applications, macOS may ask for permissions again. Office Town reopens after the move.",
    buttons: ["Move to Applications", "Not now"],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 1) {
    preferences = { ...preferences, moveDeclined: true };
    savePreferences(preferences);
    return false;
  }
  quitAgreed = true;
  try {
    return app.moveToApplicationsFolder();
  } catch (error) {
    quitAgreed = false;
    const detail = error instanceof Error ? error.message : String(error);
    await dialog.showMessageBox({
      type: "warning",
      message: "Office Town could not move.",
      detail,
    });
    return false;
  }
}

function open(): void {
  if (window !== undefined) showWindow(window);
}

function openSettings(): void {
  open();
  window?.webContents.send("open-settings");
}

function failToStart(error: unknown): void {
  const title = `${app.getName()} could not start`;
  const detail = error instanceof Error ? error.message : String(error);
  // The error box blocks the whole app until it is closed, so the dev loop could not stop it.
  if (startedByDevLoop()) console.error(`${title}: ${detail}`);
  else if (!quitting) dialog.showErrorBox(title, detail);
  app.exit(1);
}

async function launchCore(recover?: "newest" | "empty"): Promise<void> {
  const args = recover === undefined ? [] : ["--recover", recover];
  coreStarting = startCore(
    { ...coreCommand, args: [...coreCommand.args, ...args] },
    { onCrash, onRestart, onLog: (text) => log.write(text) },
  );
  try {
    const started = await coreStarting;
    // Quitting meanwhile stops it through `coreStarting`.
    if (!quitting) core = started;
  } catch (error) {
    if (!(error instanceof CoreDamagedError) || recover !== undefined) throw error;
    const choice = await askToRecover(error);
    if (choice === undefined) {
      app.quit();
      return;
    }
    await launchCore(choice);
  } finally {
    coreStarting = undefined;
  }
}

// Nothing is replaced without the user's word, and the damaged file always stays.
async function askToRecover({ copyAt }: CoreDamagedError): Promise<"newest" | "empty" | undefined> {
  const at =
    copyAt === undefined
      ? undefined
      : new Date(copyAt).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" });
  const { response } = await dialog.showMessageBox({
    type: "error",
    message: "Office Town's saved history is damaged and can't be opened.",
    detail:
      at === undefined
        ? "There is no copy to go back to. You can start with an empty history. The damaged file is kept in the data folder."
        : `The newest copy was made on ${at}. What happened after that is not in it. The damaged file is kept in the data folder.`,
    buttons: [at === undefined ? "Start empty" : "Restore the copy", "Quit"],
    defaultId: at === undefined ? 1 : 0,
    cancelId: 1,
  });
  if (response === 1) return undefined;
  return at === undefined ? "empty" : "newest";
}

// The page is loaded again, as what it holds may no longer be there.
async function onRestart(): Promise<void> {
  core = undefined;
  if (quitting) return;
  try {
    await launchCore();
    window?.reload();
  } catch (error) {
    await onCrash(error instanceof Error ? error.message : String(error));
  }
}

// Started again by itself, a few times at most. Agents it cut off wait for the user on Home, and
// `serveApp` reads `core` on every request, so the page's event stream reconnects by itself.
async function onCrash(output: string): Promise<void> {
  core = undefined;
  if (quitting) return;
  if (!coreCrashes.allows()) {
    const { response } = await dialog.showMessageBox({
      type: "error",
      message: "Office Town keeps stopping. Restart it to continue.",
      detail: `${output.trim().split("\n").slice(-12).join("\n")}\n\nThe full log is in ${log.path}`,
      buttons: ["Restart", "Quit"],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 1) {
      app.quit();
      return;
    }
    coreCrashes.reset();
  }
  try {
    await launchCore();
  } catch (error) {
    await onCrash(error instanceof Error ? error.message : String(error));
  }
}

// Includes agents done with their turn and waiting for another message.
async function openAgents(): Promise<number> {
  if (core === undefined) return 0;
  const { url, token } = core.ready;
  const response = await net.fetch(`${url}/tasks?active=true`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(QUIT_CHECK_TIMEOUT_MS),
  });
  const { tasks } = taskPageSchema.parse(await response.json());
  return tasks
    .flatMap((task) => task.sessions)
    .filter((session) => session.status === "starting" || session.status === "running").length;
}

// Automations on a schedule miss their runs while the app is closed (D-125).
async function scheduledAutomations(): Promise<number> {
  if (core === undefined) return 0;
  const { url, token } = core.ready;
  const response = await net.fetch(`${url}/automations`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(QUIT_CHECK_TIMEOUT_MS),
  });
  const { automations } = automationListSchema.parse(await response.json());
  // One that watches for events misses them too while closed.
  return automations.filter(
    (one) =>
      one.enabled &&
      one.paused === undefined &&
      (one.nextRunAt !== undefined || one.trigger.kind === "event"),
  ).length;
}

const wontRun = (count: number) =>
  `${count === 1 ? "1 automation won't" : `${count} automations won't`} run while Office Town is closed.`;

function quitQuestion(open: number | undefined): string {
  if (open === undefined)
    return "Office Town is not responding, so it can't tell which agents are still working.";
  return open === 1 ? "An agent is still working." : `${open} agents are still working.`;
}

const STOP_QUESTIONS = {
  quit: {
    detail: "Quitting stops your working agents. You can resume their tasks later.",
    button: "Quit",
  },
  update: {
    detail: "Restarting stops your working agents. You can resume their tasks after the update.",
    button: "Restart",
  },
};

// A core that does not answer must not stop the user from quitting: they are asked instead.
async function agreeToStopAgents(reason: keyof typeof STOP_QUESTIONS): Promise<boolean> {
  const open = await openAgents().catch((error: unknown) => {
    console.error("Could not count the open agents.", error);
    return undefined;
  });
  // An update restarts at once, and a missed run catches up, so only a quit asks about these.
  const scheduled =
    reason === "quit"
      ? await scheduledAutomations().catch((error: unknown) => {
          console.error("Could not count the automations.", error);
          return 0;
        })
      : 0;
  if (open === 0 && scheduled === 0) return true;
  const { detail, button } = STOP_QUESTIONS[reason];
  const keep = "Keep running in the tray";
  const buttons = scheduled === 0 ? [button, "Cancel"] : [button, keep, "Cancel"];
  const { response } = await dialog.showMessageBox({
    type: "question",
    message: open === 0 ? wontRun(scheduled) : quitQuestion(open),
    detail:
      open === 0
        ? "Keep it running in the tray and they run on time."
        : scheduled === 0
          ? detail
          : `${detail} ${wontRun(scheduled)}`,
    buttons,
    defaultId: buttons.length - 1,
    cancelId: buttons.length - 1,
  });
  if (buttons[response] === keep) window?.hide();
  return response === 0;
}

async function confirmQuit(): Promise<void> {
  askingToQuit ??= agreeToStopAgents("quit")
    .then((agreed) => {
      if (!agreed) return;
      quitAgreed = true;
      app.quit();
    })
    .finally(() => {
      askingToQuit = undefined;
    });
  return askingToQuit;
}

// The update installs only after the core has stopped its agents (D-75).
async function restartToUpdate(): Promise<void> {
  const waiting = updates;
  const version = waiting?.ready();
  if (waiting === undefined || version === undefined) return;
  // A build that cannot install the update itself opens its download page instead.
  if (!updatesInstall()) return shell.openExternal(releasePage(version));
  if (!(await agreeToStopAgents("update"))) return;
  quitAgreed = true;
  await stopCore();
  waiting.install();
  // If the updater cannot start the installer it does not quit, and the app would be left with no
  // window and no tray.
  app.quit();
}

// Every way of quitting passes here, so the core always gets to record its agents as interrupted.
function stopCoreFirst(event: Electron.Event): void {
  if (process.platform === "darwin" && !quitAgreed && !systemEnding) {
    event.preventDefault();
    void confirmQuit();
    return;
  }
  quitting = true;
  if (core === undefined && coreStarting === undefined) return;
  event.preventDefault();
  void stopCore().finally(() => app.quit());
}

async function stopCore(): Promise<void> {
  quitting = true;
  keepAwake.stop();
  const stopping = core ?? (await coreStarting?.catch(() => undefined));
  core = undefined;
  tray?.destroy();
  window?.hide();
  await stopping?.stop();
}

function fromApp(event: IpcMainInvokeEvent): void {
  if (!event.senderFrame?.url.startsWith(`${APP_ORIGIN}/`)) {
    throw new Error("Only the app's own page may call the shell.");
  }
}

// Pages agents made ask for nothing: no camera, microphone, location or notifications (M8).
function denyPagesPermissions(): void {
  const fromAppPage = (url: string) => url.startsWith(`${APP_ORIGIN}/`) || url === APP_ORIGIN;
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback, details) =>
    callback(fromAppPage(details.requestingUrl)),
  );
  session.defaultSession.setPermissionCheckHandler((_contents, _permission, origin) =>
    fromAppPage(origin),
  );
}

async function existingFile(path: unknown): Promise<string> {
  if (typeof path !== "string" || !(await stat(path)).isFile()) {
    throw new Error("Only an existing file can be opened.");
  }
  return path;
}

function registerBridge(): void {
  const chooseFolders = async (several: boolean): Promise<string[]> => {
    const options: Electron.OpenDialogOptions = {
      properties: [
        "openDirectory",
        "createDirectory",
        ...(several ? ["multiSelections" as const] : []),
      ],
    };
    const picked =
      window === undefined
        ? await dialog.showOpenDialog(options)
        : await dialog.showOpenDialog(window, options);
    return picked.canceled ? [] : picked.filePaths;
  };
  ipcMain.handle("pick-folder", async (event) => {
    fromApp(event);
    return (await chooseFolders(false))[0] ?? null;
  });
  ipcMain.handle("pick-folders", async (event) => {
    fromApp(event);
    return chooseFolders(true);
  });
  ipcMain.handle("open-folder", async (event, path: unknown) => {
    fromApp(event);
    // Only folders: opening a file would run whatever program the system pairs with it.
    if (typeof path !== "string" || !(await stat(path)).isDirectory()) {
      throw new Error("Only a folder can be opened.");
    }
    const error = await shell.openPath(path);
    if (error !== "") throw new Error(error);
  });
  ipcMain.handle("show-file", async (event, path: unknown) => {
    fromApp(event);
    shell.showItemInFolder(await existingFile(path));
  });
  ipcMain.handle("open-file", async (event, path: unknown) => {
    fromApp(event);
    const file = await existingFile(path);
    // An agent may have written it, so only kinds that cannot run when opened (M8).
    if (!OPENS_SAFELY.has(extname(file).slice(1).toLowerCase())) {
      throw new Error(
        "The app opens only documents, pictures and media. Open this from its folder.",
      );
    }
    const error = await shell.openPath(file);
    if (error !== "") throw new Error(error);
  });
  // A picture of part of the window: a marked spot, or a result's picture (M8).
  ipcMain.handle("capture", async (event, area: unknown, width: unknown) => {
    fromApp(event);
    const { x, y, width: w, height: h } = (area ?? {}) as Record<string, unknown>;
    if (![x, y, w, h].every((value) => typeof value === "number" && Number.isFinite(value))) {
      throw new Error("A capture needs an area.");
    }
    const zoom = event.sender.getZoomFactor();
    const rect = [x, y, w, h].map((value) => Math.round((value as number) * zoom));
    const [left = 0, top = 0, across = 1, down = 1] = rect;
    const image = await event.sender.capturePage({ x: left, y: top, width: across, height: down });
    return typeof width === "number" && width > 0 ? sizedPicture(image, width) : image.toPNG();
  });
  ipcMain.handle("picture-of-page", (event, url: unknown, width: unknown) => {
    fromApp(event);
    if (typeof url !== "string" || typeof width !== "number" || width <= 0) {
      throw new Error("A picture needs an address and a width.");
    }
    return pictureOfPage(url, width);
  });
  ipcMain.handle("show-window", (event) => {
    fromApp(event);
    open();
  });
  ipcMain.handle("app-version", (event) => {
    fromApp(event);
    return app.isPackaged ? app.getVersion() : `${app.getVersion()} dev`;
  });
  ipcMain.handle("update-ready", (event) => {
    fromApp(event);
    return updates?.ready() ?? null;
  });
  ipcMain.handle("update-status", (event) => {
    fromApp(event);
    return updates?.status() ?? null;
  });
  ipcMain.handle("check-for-updates", (event) => {
    fromApp(event);
    return updates?.check() ?? null;
  });
  ipcMain.handle("desktop-preferences", (event) => {
    fromApp(event);
    return {
      closeToTray: preferences.closeToTray,
      keepAwake: preferences.keepAwake,
      openAtLogin: opensAtLogin(),
      canOpenAtLogin: canOpenAtLogin(),
      openAtLoginNeedsApproval: openAtLoginNeedsApproval(),
      updatesInstall: updatesInstall(),
      betaUpdates: preferences.betaUpdates === true,
    };
  });
  ipcMain.handle("set-beta-updates", (event, on: unknown) => {
    fromApp(event);
    if (typeof on !== "boolean") throw new Error("Expected on or off.");
    preferences = { ...preferences, betaUpdates: on };
    savePreferences(preferences);
    updates?.followBetas(on);
  });
  ipcMain.handle("set-close-to-tray", (event, on: unknown) => {
    fromApp(event);
    if (typeof on !== "boolean") throw new Error("Expected on or off.");
    preferences = { ...preferences, closeToTray: on };
    savePreferences(preferences);
  });
  ipcMain.handle("set-keep-awake", (event, on: unknown) => {
    fromApp(event);
    if (typeof on !== "boolean") throw new Error("Expected on or off.");
    preferences = { ...preferences, keepAwake: on };
    savePreferences(preferences);
    void keepAwake.check();
  });
  ipcMain.handle("set-open-at-login", (event, on: unknown) => {
    fromApp(event);
    if (typeof on !== "boolean") throw new Error("Expected on or off.");
    setOpenAtLogin(on);
    return opensAtLogin();
  });
  ipcMain.handle("restart-to-update", (event) => {
    fromApp(event);
    return restartToUpdate();
  });
  // The window frame follows the theme the user picks in the app.
  ipcMain.handle("set-theme", (event, theme: unknown) => {
    fromApp(event);
    if (theme !== "light" && theme !== "dark" && theme !== "system") {
      throw new Error("Unknown theme.");
    }
    nativeTheme.themeSource = theme;
  });
}
