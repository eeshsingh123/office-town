// Turns the built page into static HTML (readable with JavaScript off, good link previews):
// fills dist/index.html and writes dist/404.html, then drops the build-only server bundle.
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = join(import.meta.dirname, "..");
const dist = join(root, "dist");
const server = join(root, "dist-server");
const { renderPage, renderNotFound } = (await import(
  pathToFileURL(join(server, "server.js")).href
)) as {
  renderPage: () => string;
  renderNotFound: () => string;
};

// Bake in the latest installers, so the download buttons work without JavaScript. Until the
// first stable release, GitHub has none and every button stays on the Releases page.
async function latestInstallers(): Promise<Record<string, string>> {
  try {
    const res = await fetch(
      "https://api.github.com/repos/eeshsingh123/office-town/releases?per_page=20",
      {
        headers: { accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return {};
    // Betas are prereleases; only a stable release counts.
    const list = (await res.json()) as {
      draft: boolean;
      prerelease: boolean;
      assets?: { name: string; browser_download_url: string }[];
    }[];
    const release = list.find((r) => !r.prerelease && !r.draft);
    if (!release) return {};
    const pick = (test: RegExp) =>
      release.assets?.find((a) => test.test(a.name))?.browser_download_url;
    const out: Record<string, string> = {};
    const win = pick(/^Office-Town-Setup-.*\.exe$/);
    const mac = pick(/^Office-Town-.*-arm64\.dmg$/);
    const linux = pick(/^Office-Town-.*\.AppImage$/);
    if (win) out.win = win;
    if (mac) out.mac = mac;
    if (linux) out.linux = linux;
    return out;
  } catch {
    return {};
  }
}

function withInstallers(html: string, links: Record<string, string>): string {
  return html.replace(
    /<a([^>]*?)data-dl="(win|mac|linux)"([^>]*?)href="[^"]*"/g,
    (all, a, os, b) => {
      const url = links[os];
      return url ? `<a${a}data-dl="${os}"${b}href="${url}"` : all;
    },
  );
}

const template = await readFile(join(dist, "index.html"), "utf8");
const links = await latestInstallers();
const page = (title: string, description: string, body: string) =>
  template
    .replaceAll("<!--title-->", title)
    .replaceAll("<!--description-->", description)
    .replace("<!--app-->", body);

await writeFile(
  join(dist, "index.html"),
  page(
    "Office Town: a team of AI agents on your own AI plans",
    "Describe a task and a team of AI agents plans and does it, on the AI plans you already have or free models. Free and open source for Windows, macOS and Linux.",
    withInstallers(renderPage(), links),
  ),
);
await writeFile(
  join(dist, "404.html"),
  page(
    "Not found · Office Town",
    "This page isn't here. Office Town's home page is.",
    renderNotFound(),
  ),
);
await rm(server, { recursive: true, force: true });
console.log(
  `Prerendered index.html and 404.html${Object.keys(links).length ? " with the latest installers" : ""}`,
);
