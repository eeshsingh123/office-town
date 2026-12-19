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

// Bake in the latest release: each installer's link, version, date and size, and its notes, so
// the download cards work and say what they offer without JavaScript. Until the first stable
// release GitHub has none, and every button stays on the Releases page.
interface Latest {
  links: Record<string, string>;
  meta: Record<string, string>;
  notes?: { url: string; version: string };
}

const INSTALLERS: Record<string, RegExp> = {
  win: /^Office-Town-Setup-.*\.exe$/,
  mac: /^Office-Town-.*-arm64\.dmg$/,
  linux: /^Office-Town-.*\.AppImage$/,
};

async function latestRelease(): Promise<Latest> {
  const none = { links: {}, meta: {} };
  try {
    const res = await fetch(
      // The newest stable release, however many betas came after it.
      "https://api.github.com/repos/eeshsingh123/office-town/releases/latest",
      {
        headers: { accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(8000),
      },
    );
    // None before the first release.
    if (!res.ok) return none;
    const release = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      published_at?: string;
      assets?: { name: string; size: number; browser_download_url: string }[];
    };
    const version = release.tag_name?.replace(/^v/, "");
    const date = release.published_at
      ? new Date(release.published_at).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : undefined;
    const out: Latest = { links: {}, meta: {} };
    for (const [os, test] of Object.entries(INSTALLERS)) {
      const asset = release.assets?.find((a) => test.test(a.name));
      if (!asset) continue;
      out.links[os] = asset.browser_download_url;
      const size = `${Math.round(asset.size / 1024 / 1024)} MB`;
      out.meta[os] = [version, date, size].filter(Boolean).join(" · ");
    }
    if (version && release.html_url) out.notes = { url: release.html_url, version };
    return out;
  } catch {
    return none;
  }
}

function withRelease(html: string, latest: Latest): string {
  const { links, meta, notes } = latest;
  return html
    .replace(/<a([^>]*?)data-dl="(win|mac|linux)"([^>]*?)href="[^"]*"/g, (all, a, os, b) => {
      const url = links[os];
      return url ? `<a${a}data-dl="${os}"${b}href="${url}"` : all;
    })
    .replace(/(data-meta="(win|mac|linux)"[^>]*>)<\/small>/g, (all, open, os) => {
      const text = meta[os];
      return text ? `${open}${text}</small>` : all;
    })
    .replace(/(<a[^>]*data-notes=""[^>]*href=")[^"]*(">)[^<]*<\/a>/, (all, open, close) =>
      notes ? `${open}${notes.url}${close}What's new in ${notes.version}</a>` : all,
    );
}

const template = await readFile(join(dist, "index.html"), "utf8");
const latest = await latestRelease();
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
    withRelease(renderPage(), latest),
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
  `Prerendered index.html and 404.html${Object.keys(latest.links).length ? " with the latest release" : ""}`,
);
