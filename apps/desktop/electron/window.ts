import { app, BrowserWindow, dialog, nativeTheme, shell } from "electron";
import { APP_ORIGIN } from "./app-protocol.ts";
import { addTextMenu } from "./context-menu.ts";
import { CrashLimit } from "./crash-limit.ts";

interface WindowOptions {
  icon: string;
  preload: string;
  isQuitting: () => boolean;
  // Closing hides the window, so agents keep running in the tray (D-34), unless the user chose in
  // Settings that closing quits (D-111).
  closeToTray: () => boolean;
  onHidden: () => void;
  onQuit: () => void;
  onLog: (text: string) => void;
}

export function createWindow({
  icon,
  preload,
  isQuitting,
  closeToTray,
  onHidden,
  onQuit,
  onLog,
}: WindowOptions): BrowserWindow {
  const window = new BrowserWindow({
    title: app.getName(),
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    icon,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#121211" : "#F7F7F5",
    webPreferences: { preload, sandbox: true, contextIsolation: true },
  });
  window.once("ready-to-show", () => window.show());
  // The page has one fixed title; the window keeps the app name, which tells the dev app apart.
  window.on("page-title-updated", (event) => event.preventDefault());
  window.on("close", (event) => {
    if (isQuitting()) return;
    event.preventDefault();
    if (!closeToTray()) {
      onQuit();
      return;
    }
    window.hide();
    onHidden();
  });
  // Links in agent text open in the user's browser; the window itself never leaves the app.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`${APP_ORIGIN}/`)) event.preventDefault();
  });
  addTextMenu(window);
  reloadAfterCrash(window, isQuitting, onLog);
  void window.loadURL(`${APP_ORIGIN}/`);
  return window;
}

// The page keeps nothing of its own, so loading it again shows everything as the core has it.
function reloadAfterCrash(
  window: BrowserWindow,
  isQuitting: () => boolean,
  onLog: (text: string) => void,
): void {
  const crashes = new CrashLimit();
  window.webContents.on("render-process-gone", (_event, { reason, exitCode }) => {
    if (reason === "clean-exit" || isQuitting()) return;
    onLog(`The window's page stopped (${reason}, ${exitCode}).`);
    // Reloading inside this event can crash the app itself (electron/electron#51900).
    setTimeout(async () => {
      if (!crashes.allows()) {
        const { response } = await dialog.showMessageBox({
          type: "error",
          message: "Office Town's window keeps stopping.",
          detail: "Your agents are still working. Reload the window to see them.",
          buttons: ["Reload", "Quit"],
          defaultId: 0,
          cancelId: 0,
        });
        if (response === 1) {
          app.quit();
          return;
        }
        crashes.reset();
      }
      if (!window.isDestroyed()) window.reload();
    }, 0);
  });
}

export function showWindow(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
