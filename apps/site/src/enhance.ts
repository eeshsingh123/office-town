// The small touches that need the browser: theme switch, download for this system, the Feed /
// Agent switch, sections rising in, the drawn diagrams stepping through, and the Hire buttons.
// The page reads fine without any of it.

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) =>
  r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [
  ...r.querySelectorAll<T>(s),
];

const OS_NAME = { win: "Windows", mac: "macOS", linux: "Linux" } as const;
interface Release {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  assets?: { name: string; size: number; browser_download_url: string }[];
}
type Os = keyof typeof OS_NAME;

export function enhance() {
  const root = document.documentElement;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Also set in the page's head, before the first paint; here for a page saved without it.
  root.classList.add("js");
  themeSwitch(root, still);
  header();
  downloads();
  watch(still);
  reveals(still);
  diagrams(still);
  for (const b of $$<HTMLButtonElement>(".hire")) {
    b.addEventListener("click", () => {
      b.textContent = "Hired";
      b.classList.add("done");
    });
  }
}

// Follows the system until the visitor picks; the pick is remembered.
function themeSwitch(root: HTMLElement, still: boolean) {
  const button = $<HTMLButtonElement>("#theme");
  if (!button) return;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => (root.dataset.theme ? root.dataset.theme === "dark" : system.matches);
  const label = () =>
    button.setAttribute("aria-label", isDark() ? "Switch to light theme" : "Switch to dark theme");
  label();
  system.addEventListener("change", label);
  button.addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    const apply = () => {
      root.dataset.theme = next;
      try {
        localStorage.setItem("ot-theme", next);
      } catch {
        // Storage can be off; the pick still holds for this visit.
      }
      label();
    };
    if (still) return apply();
    if (document.startViewTransition) {
      // A circle grows from the switch to reveal the other theme.
      const r = button.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      document
        .startViewTransition(apply)
        .ready.then(() =>
          root.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
            {
              duration: 560,
              easing: "cubic-bezier(.4,0,.2,1)",
              pseudoElement: "::view-transition-new(root)",
            },
          ),
        )
        .catch(() => {});
    } else {
      root.classList.add("fading");
      apply();
      setTimeout(() => root.classList.remove("fading"), 400);
    }
  });
}

function header() {
  const top = $("#top");
  if (!top) return;
  const update = () => top.classList.toggle("on", scrollY > 8);
  addEventListener("scroll", update, { passive: true });
  update();
}

function detectOs(): Os {
  const ua = navigator.userAgent;
  if (/Mac/.test(ua)) return "mac";
  if (/Linux|X11/.test(ua) && !/Android/.test(ua)) return "linux";
  return "win";
}

// Names the visitor's system on the main button, and links each button to its installer once
// GitHub has a stable release. Until then they all open the Releases page.
function downloads() {
  const os = detectOs();
  const main = $("[data-dl=auto]");
  const label = main && $("span", main);
  if (label) label.textContent = `Download for ${OS_NAME[os]}`;
  if (main) $("use", main)?.setAttribute("href", `#os-${os}`);
  // The line under the button names the two other systems, in a fixed order.
  const others = (Object.keys(OS_NAME) as Os[]).filter((o) => o !== os);
  $$<HTMLAnchorElement>("[data-also]").forEach((a, i) => {
    const o = others[i];
    if (!o) return;
    a.dataset.also = o;
    $("use", a)?.setAttribute("href", `#os-${o}`);
    a.lastChild?.replaceWith(OS_NAME[o]);
  });
  $(`.os[data-os=${os}]`)?.classList.add("me");
  const own = $<HTMLAnchorElement>(`a[data-dl=${os}]`);
  if (main instanceof HTMLAnchorElement && own) main.href = own.href;

  // The newest stable release, however many betas came after it; none before the first release.
  // The build bakes the same in, so this only matters for a release newer than the page.
  fetch("https://api.github.com/repos/eeshsingh123/office-town/releases/latest", {
    headers: { accept: "application/vnd.github+json" },
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((release: Release | null) => {
      if (!release?.assets) return;
      const tests: Record<Os, RegExp> = {
        win: /^Office-Town-Setup-.*\.exe$/,
        mac: /^Office-Town-.*-arm64\.dmg$/,
        linux: /^Office-Town-.*\.AppImage$/,
      };
      const version = release.tag_name?.replace(/^v/, "");
      const date = release.published_at
        ? new Date(release.published_at).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : undefined;
      for (const key of Object.keys(tests) as Os[]) {
        const asset = release.assets.find((a) => tests[key].test(a.name));
        if (!asset) continue;
        const url = asset.browser_download_url;
        for (const a of $$<HTMLAnchorElement>(`a[data-dl=${key}]`)) a.href = url;
        if (key === os && main instanceof HTMLAnchorElement) main.href = url;
        const meta = $(`[data-meta=${key}]`);
        const size = `${Math.round(asset.size / 1024 / 1024)} MB`;
        if (meta) meta.textContent = [version, date, size].filter(Boolean).join(" · ");
      }
      const notes = $<HTMLAnchorElement>("[data-notes]");
      if (notes && version && release.html_url) {
        notes.href = release.html_url;
        notes.textContent = `What's new in ${version}`;
      }
    })
    .catch(() => {});
}

// Always in view: the Feed / Agent switch, and Feed's posts arriving. The switch never changes on
// its own. While Feed is open and on screen, the next post slides in at the top, the first one
// soon after the switch, then one every few seconds; the oldest leaves once it is out of sight.
// With reduced motion the first two posts just stay.
function watch(still: boolean) {
  const tabs = $$<HTMLButtonElement>(".wsw [role=tab]");
  const panels = tabs.map((t) => document.getElementById(t.getAttribute("aria-controls") ?? ""));
  const stream = $(".fstream");
  const list = stream && $(".flist", stream);
  if (!stream || !list || panels.some((p) => !p)) return;

  const FIRST_MS = 1200;
  const EVERY_MS = 3800;
  const KEEP = 2;
  // Each post kept in a template, where its pictures stay unloaded: the two on show, then the
  // ones waiting in the page's own template.
  const pool = $<HTMLTemplateElement>("template.fpool", stream);
  const posts = [...$$(".slot", list), ...(pool ? $$(".slot", pool.content) : [])].map((s) => {
    const tpl = document.createElement("template");
    tpl.innerHTML = s.outerHTML;
    tpl.content.firstElementChild?.classList.remove("in");
    return tpl;
  });
  // A lazy picture off the page never loads, so a copy's pictures load straight away.
  const copy = (i: number) => {
    const post = document.importNode(
      posts[i % posts.length]?.content ?? new DocumentFragment(),
      true,
    ).firstElementChild as HTMLElement | null;
    if (post) for (const img of $$<HTMLImageElement>("img", post)) img.loading = "eager";
    return post;
  };
  // The posts' pictures load only once someone opens Feed.
  let fetched = false;
  const fetchPosts = () => {
    if (fetched) return;
    fetched = true;
    for (let i = 0; i < posts.length; i += 1) copy(i);
  };
  let next = KEEP;
  let timer: number | undefined;
  let feedOn = false;
  let inView = false;

  const arrive = async () => {
    const post = copy(next);
    next += 1;
    if (!post) return;
    // Wait for the pictures, so a post never slides in empty, but never longer than a moment.
    await Promise.race([
      Promise.all($$<HTMLImageElement>("img", post).map((i) => i.decode().catch(() => {}))),
      new Promise((done) => setTimeout(done, 1500)),
    ]);
    list.prepend(post);
    void post.offsetHeight;
    post.classList.add("in");
    setTimeout(() => {
      for (const old of $$(".slot", list).slice(KEEP)) old.remove();
    }, 900);
  };

  const sync = () => {
    const run = feedOn && inView && !still && !document.hidden;
    if (run && timer === undefined) {
      timer = window.setTimeout(() => {
        void arrive();
        timer = window.setInterval(() => void arrive(), EVERY_MS);
      }, FIRST_MS);
    } else if (!run && timer !== undefined) {
      // The id is a timeout or an interval; each clear ignores the other kind.
      clearTimeout(timer);
      clearInterval(timer);
      timer = undefined;
    }
  };

  const show = (at: number) => {
    tabs.forEach((t, i) => {
      const on = i === at;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = panels[i];
      if (!panel) return;
      panel.toggleAttribute("data-off", !on);
      panel.inert = !on;
    });
    feedOn = panels[at]?.id === "wp-feed";
    if (feedOn) fetchPosts();
    sync();
  };
  show(0);
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => show(i));
    t.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const at = (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      show(at);
      tabs[at]?.focus();
    });
  });
  new IntersectionObserver((entries) => {
    inView = entries.at(-1)?.isIntersecting === true;
    sync();
  }).observe(stream);
  document.addEventListener("visibilitychange", sync);
}

// Parts below the screen rise in a little as they come near. Anything already on screen or
// scrolled past, after a load or a jump to a section, shows at once, so no section ever sits
// blank. Nothing is hidden under reduced motion or before this runs.
function reveals(still: boolean) {
  if (still) return;
  let waiting = $$(".rv").filter((el) => el.getBoundingClientRect().top > innerHeight);
  for (const el of waiting) el.classList.add("wait");
  let frame = 0;
  const check = () => {
    frame = 0;
    // A part starts rising a little before it reaches the screen.
    const near = innerHeight * 1.08;
    waiting = waiting.filter((el) => {
      if (el.getBoundingClientRect().top > near) return true;
      el.classList.add("in");
      return false;
    });
  };
  const onScroll = () => {
    if (waiting.length && !frame) frame = requestAnimationFrame(check);
  };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll, { passive: true });
  check();
}

// Each diagram lists its steps in data-ph. Parts show (data-on), lines flow (data-fl) and text
// changes (data-tx) by step. With reduced motion, each holds one telling step, still.
function diagrams(still: boolean) {
  for (const svg of $$<SVGSVGElement>("svg.dgm")) {
    const steps = (svg.dataset.ph ?? "0").split(" ").map(Number);
    const show = (p: number) => {
      for (const el of $$<SVGElement>("[data-on],[data-fl]", svg)) {
        const list = (el.dataset.on ?? el.dataset.fl ?? "").split(" ");
        el.classList.toggle("on", list.includes(String(p)));
      }
      for (const el of $$<SVGElement>("[data-tx]", svg)) {
        const texts = (el.dataset.tx ?? "").split("|");
        el.textContent = texts[Math.min(p, texts.length - 1)] ?? "";
      }
    };
    if (still) {
      show(steps[steps.length - 1] ?? 0);
      continue;
    }
    let at = 0;
    let timer: number | undefined;
    show(steps[0] ?? 0);
    new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && timer === undefined) {
        timer = window.setInterval(() => {
          at = (at + 1) % steps.length;
          show(steps[at] ?? 0);
        }, 1700);
      } else if (!entry?.isIntersecting && timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    }).observe(svg);
  }
}
