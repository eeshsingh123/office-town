import claude from "../../../desktop/src/features/providers/logos/claude.svg?raw";
import codex from "../../../desktop/src/features/providers/logos/codex.svg?raw";
import copilot from "../../../desktop/src/features/providers/logos/copilot.svg?raw";
import cursor from "../../../desktop/src/features/providers/logos/cursor.svg?raw";
import muse from "../../../desktop/src/features/providers/logos/muse.svg?raw";
import { MONO_LOGOS, type ProviderId } from "../data.ts";

// The app's own provider logos, turned into symbols once so each use is a small <use>.
function symbol(id: string, svg: string): string {
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? "0 0 24 24";
  const inner = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(svg)?.[1] ?? "";
  return `<symbol id="${id}" viewBox="${viewBox}">${inner}</symbol>`;
}

const GH =
  "M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z";

// The app icon: a 3x3 grid of rooms, one amber for "needs you".
const MARK =
  '<rect width="512" height="512" rx="116" fill="#1f2735"/><rect x="84" y="84" width="96" height="96" rx="18" fill="#313d52"/><rect x="208" y="84" width="96" height="96" rx="18" fill="#9fb2cf"/><rect x="332" y="84" width="96" height="96" rx="18" fill="#313d52"/><rect x="84" y="208" width="96" height="96" rx="18" fill="#9fb2cf"/><rect x="208" y="208" width="96" height="96" rx="18" fill="#313d52"/><rect x="332" y="208" width="96" height="96" rx="18" fill="#e2b35e"/><rect x="84" y="332" width="96" height="96" rx="18" fill="#313d52"/><rect x="208" y="332" width="96" height="96" rx="18" fill="#313d52"/><rect x="332" y="332" width="96" height="96" rx="18" fill="#9fb2cf"/>';

const SPRITE = [
  symbol("claude", claude),
  symbol("codex", codex),
  symbol("copilot", copilot),
  symbol("cursor", cursor),
  symbol("muse", muse),
  '<symbol id="opencode" viewBox="0 0 240 300"><path d="M180 240H60V120H180V240Z" fill="currentColor" opacity=".35"/><path d="M180 60H60V240H180V60ZM240 300H0V0H240V300Z" fill="currentColor"/></symbol>',
  `<symbol id="gh" viewBox="0 0 16 16"><path fill="currentColor" d="${GH}"/></symbol>`,
  `<symbol id="mark" viewBox="0 0 512 512">${MARK}</symbol>`,
  '<symbol id="grip" viewBox="0 0 8 12"><circle cx="2" cy="2" r="1.1"/><circle cx="6" cy="2" r="1.1"/><circle cx="2" cy="6" r="1.1"/><circle cx="6" cy="6" r="1.1"/><circle cx="2" cy="10" r="1.1"/><circle cx="6" cy="10" r="1.1"/></symbol>',
].join("");

export function Sprite() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: "absolute" }}
      aria-hidden="true"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: our own logo files, read at build time
      dangerouslySetInnerHTML={{ __html: SPRITE }}
    />
  );
}

export function Logo({ id, className }: { id: ProviderId; className?: string }) {
  const mono = MONO_LOGOS.includes(id) ? " logo-mono" : "";
  return (
    <svg className={`lg${mono}${className ? ` ${className}` : ""}`} aria-hidden="true">
      <use href={`#${id}`} />
    </svg>
  );
}

export function Use({ id, className }: { id: string; className?: string }) {
  return (
    <svg className={className} aria-hidden="true">
      <use href={`#${id}`} />
    </svg>
  );
}

// Drawn duotone icons: the first string is the soft fill, the second the ink strokes. Strokes get
// pathLength 1 so they can draw themselves in when the section scrolls into view.
const DRAWN: Record<string, [fill: string, ink: string]> = {
  target: [
    '<circle class="y" cx="24" cy="24" r="16"/>',
    '<circle class="k" cx="24" cy="24" r="16"/><circle class="k" cx="24" cy="24" r="8"/><path class="k" d="M24 24l13-13M33 11h4v4"/>',
  ],
  steps: [
    '<rect class="y" x="8" y="8" width="32" height="32" rx="7"/>',
    '<rect class="k" x="8" y="8" width="32" height="32" rx="7"/><path class="k" d="M14 18l3 3 5-6M26 18h8M14 30l3 3 5-6M26 30h8"/>',
  ],
  clock: [
    '<circle class="y" cx="24" cy="24" r="16"/>',
    '<circle class="k" cx="24" cy="24" r="16"/><path class="k" d="M24 15v10l7 4"/>',
  ],
  chipi: [
    '<rect class="y" x="13" y="13" width="22" height="22" rx="5"/>',
    '<rect class="k" x="13" y="13" width="22" height="22" rx="5"/><path class="k" d="M19 8v5M29 8v5M19 35v5M29 35v5M8 19h5M8 29h5M35 19h5M35 29h5M20 20h8v8h-8z"/>',
  ],
  check: [
    '<rect class="y" x="8" y="8" width="32" height="32" rx="9"/>',
    '<rect class="k" x="8" y="8" width="32" height="32" rx="9"/><path class="k" d="M16 24l6 6 11-12"/>',
  ],
  note: [
    '<path class="y" d="M12 6h18l8 8v28H12z"/>',
    '<path class="k" d="M12 6h18l8 8v28H12zM30 6v8h8M18 22h14M18 29h9"/><path class="k" d="M6 34l5-4v8z"/>',
  ],
  shield: [
    '<path class="y" d="M24 6l15 6v11c0 9-6 16-15 19C15 39 9 32 9 23V12z"/>',
    '<path class="k" d="M24 6l15 6v11c0 9-6 16-15 19C15 39 9 32 9 23V12z"/><path class="k" d="M17 24l5 5 9-10"/>',
  ],
  stop: [
    '<path class="y" d="M17 6h14l11 11v14L31 42H17L6 31V17z"/>',
    '<path class="k" d="M17 6h14l11 11v14L31 42H17L6 31V17z"/><path class="k" d="M18 24h12"/>',
  ],
  key: [
    '<circle class="y" cx="16" cy="24" r="10"/>',
    '<circle class="k" cx="16" cy="24" r="10"/><path class="k" d="M26 24h16M36 24v6M41 24v4"/><circle class="k" cx="16" cy="24" r="3"/>',
  ],
  plug: [
    '<rect class="y" x="12" y="16" width="24" height="14" rx="5"/>',
    '<path class="k" d="M18 6v10M30 6v10M12 16h24v6a12 12 0 0 1-24 0zM24 34v8"/>',
  ],
  rooms: [
    '<rect class="y" x="7" y="7" width="15" height="15" rx="4"/><rect class="y" x="26" y="26" width="15" height="15" rx="4"/>',
    '<rect class="k" x="7" y="7" width="15" height="15" rx="4"/><rect class="k" x="26" y="7" width="15" height="15" rx="4"/><rect class="k" x="7" y="26" width="15" height="15" rx="4"/><rect class="k" x="26" y="26" width="15" height="15" rx="4"/>',
  ],
  bell: [
    '<path class="y" d="M24 7a11 11 0 0 0-11 11v8l-4 7h30l-4-7v-8A11 11 0 0 0 24 7z"/>',
    '<path class="k" d="M24 7a11 11 0 0 0-11 11v8l-4 7h30l-4-7v-8A11 11 0 0 0 24 7zM19 37a5 5 0 0 0 10 0"/>',
  ],
  feed: [
    '<rect class="y" x="8" y="8" width="32" height="32" rx="7"/>',
    '<rect class="k" x="8" y="8" width="32" height="32" rx="7"/><path class="k" d="M15 17h18M15 24h18M15 31h11"/>',
  ],
  repeat: [
    '<circle class="y" cx="24" cy="24" r="15"/>',
    '<path class="k" d="M37 20A14 14 0 0 0 12 15M11 28a14 14 0 0 0 25 5M12 8v7h7M36 40v-7h-7"/>',
  ],
  sun: [
    '<circle class="y" cx="24" cy="24" r="9"/>',
    '<circle class="k" cx="24" cy="24" r="9"/><path class="k" d="M24 6v5M24 37v5M6 24h5M37 24h5M11 11l3.5 3.5M33.5 33.5 37 37M37 11l-3.5 3.5M14.5 33.5 11 37"/>',
  ],
  folder: [
    '<path class="y" d="M6 14a3 3 0 0 1 3-3h10l4 5h16a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z"/>',
    '<path class="k" d="M6 14a3 3 0 0 1 3-3h10l4 5h16a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3zM24 22v10M19 27h10"/>',
  ],
  issue: [
    '<circle class="y" cx="24" cy="24" r="16"/>',
    '<circle class="k" cx="24" cy="24" r="16"/><circle class="k" cx="24" cy="24" r="3"/>',
  ],
  noacct: [
    '<circle class="y" cx="24" cy="17" r="8"/>',
    '<circle class="k" cx="24" cy="17" r="8"/><path class="k" d="M9 40c2-8 8-12 15-12s13 4 15 12M8 8l32 32"/>',
  ],
  nosend: [
    '<path class="y" d="M14 36h20a9 9 0 0 0 1-18 12 12 0 0 0-23 3 8 8 0 0 0 2 15z"/>',
    '<path class="k" d="M14 36h20a9 9 0 0 0 1-18 12 12 0 0 0-23 3 8 8 0 0 0 2 15zM8 8l32 32"/>',
  ],
  window: [
    '<rect class="y" x="6" y="9" width="36" height="30" rx="6"/>',
    '<rect class="k" x="6" y="9" width="36" height="30" rx="6"/><path class="k" d="M6 17h36M13 25h10M13 31h16"/><circle class="k" cx="35" cy="28" r="3"/>',
  ],
  gauge: [
    '<path class="y" d="M8 32a16 16 0 0 1 32 0z"/>',
    '<path class="k" d="M8 32a16 16 0 0 1 32 0M24 32l8-9M8 38h32"/>',
  ],
  queue: [
    '<rect class="y" x="8" y="10" width="26" height="8" rx="3"/>',
    '<rect class="k" x="8" y="10" width="26" height="8" rx="3"/><rect class="k" x="8" y="22" width="20" height="8" rx="3"/><rect class="k" x="8" y="34" width="14" height="6" rx="3"/><circle class="k" cx="36" cy="33" r="6"/><path class="k" d="M36 30v3l2 1"/>',
  ],
  code: [
    '<rect class="y" x="6" y="9" width="36" height="30" rx="7"/>',
    '<rect class="k" x="6" y="9" width="36" height="30" rx="7"/><path class="k" d="M19 18l-6 6 6 6M29 18l6 6-6 6M26 16l-4 16"/>',
  ],
  books: [
    '<rect class="y" x="8" y="10" width="10" height="30" rx="2"/>',
    '<rect class="k" x="8" y="10" width="10" height="30" rx="2"/><rect class="k" x="20" y="10" width="10" height="30" rx="2"/><path class="k" d="M33 12l7-2 6 28-7 2z"/>',
  ],
  doc: [
    '<path class="y" d="M12 6h16l9 9v27H12z"/>',
    '<path class="k" d="M12 6h16l9 9v27H12zM28 6v9h9M18 25h13M18 32h9"/>',
  ],
  stamp: [
    '<rect class="y" x="8" y="30" width="32" height="8" rx="3"/>',
    '<path class="k" d="M18 30v-6a6 6 0 1 1 12 0v6M8 33a3 3 0 0 1 3-3h26a3 3 0 0 1 3 3v5H8zM12 43h24"/>',
  ],
};

export function Ic({
  name,
  amber,
  className,
}: {
  name: string;
  amber?: boolean;
  className?: string;
}) {
  const [fill, ink] = DRAWN[name] ?? ["", ""];
  const html = fill + ink.replace(/class="k"/g, 'class="k" pathLength="1"');
  return (
    <svg
      className={`ic${amber ? " a" : ""}${className ? ` ${className}` : ""}`}
      viewBox="0 0 48 48"
      aria-hidden="true"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed icon paths from this file
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
