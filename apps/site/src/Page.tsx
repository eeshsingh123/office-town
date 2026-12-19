import type { CSSProperties, ReactNode } from "react";
import { APPS, FAQ, PROVIDER_NAME, PROVIDERS, RELEASES, REPO, TEMPLATES } from "./data.ts";
import { Floor } from "./islands/Floor.tsx";
import { TeamTabs } from "./islands/TeamTabs.tsx";
import { Ic, Logo, Sprite, Use } from "./parts/icons.tsx";
import { ReadyTeams, SizeDiagrams } from "./parts/SizeDiagrams.tsx";

// The whole landing page. It renders to plain HTML at build time; only the Office floor and the
// team tabs come alive in the browser (client.tsx), and enhance.ts adds the small touches.

const BASE = import.meta.env.BASE_URL;
const d = (n: number) => ({ "--d": n }) as CSSProperties;

// An island: rendered here, then brought to life on its own by client.tsx.
function Island({
  name,
  className,
  children,
}: {
  name: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-island={name} className={className}>
      {children}
    </div>
  );
}

function Head({
  n,
  kicker,
  title,
  lede,
}: {
  n: string;
  kicker: string;
  title: string;
  lede: ReactNode;
}) {
  return (
    <div className="head rv">
      <span className="kick">
        <b>{n}</b>
        {kicker}
      </span>
      <h2>{title}</h2>
      <p className="lede">{lede}</p>
    </div>
  );
}

// A capture from the app, in both themes; only the one on screen is fetched.
function Shot({
  name,
  width,
  height,
  alt,
}: {
  name: string;
  width: number;
  height: number;
  alt: string;
}) {
  return (
    <>
      <img
        className="lt"
        src={`${BASE}img/${name}-light.webp`}
        width={width}
        height={height}
        alt={alt}
        loading="lazy"
      />
      <img
        className="dk"
        src={`${BASE}img/${name}-dark.webp`}
        width={width}
        height={height}
        alt=""
        loading="lazy"
      />
    </>
  );
}

function Point({
  icon,
  amber,
  title,
  text,
}: {
  icon: string;
  amber?: boolean;
  title: string;
  text: string;
}) {
  return (
    <div className="pt">
      <Ic name={icon} amber={amber === true} />
      <b>{title}</b>
      <span>{text}</span>
    </div>
  );
}

// The arrow at the end of the hero's download button.
const ARROW = (
  <svg
    className="dla"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 5v12m-5-5 5 5 5-5" />
  </svg>
);

// Real Feed posts recorded in the app. The first two show at load; enhance.ts brings in the next
// one at the top every few seconds while the Feed tab is open.
const FEED_POSTS = [
  { name: "solar", height: 575, alt: "a finished solar system page, with its preview" },
  { name: "sales", height: 570, alt: "a sales dashboard, with its preview" },
  { name: "coffee", height: 686, alt: "a coffee roaster landing page, with its preview" },
  { name: "snake", height: 686, alt: "a two-player snake game, with its preview" },
];

function FeedPost({ post, shown }: { post: (typeof FEED_POSTS)[number]; shown?: boolean }) {
  return (
    <div className={`slot${shown ? " in" : ""}`} data-post={post.name}>
      <div>
        <Shot
          name={`post-${post.name}`}
          width={728}
          height={post.height}
          alt={`Feed post: ${post.alt}`}
        />
      </div>
    </div>
  );
}

export function Header() {
  return (
    <header className="top" id="top">
      <div className="wrap">
        <a className="brand" href={BASE}>
          <Use id="mark" />
          Office Town
        </a>
        <nav className="nav" aria-label="Sections">
          <a href="#teams">Teams</a>
          <a href="#connectors">Connectors</a>
          <a href="#features">Features</a>
          <a href="#local">Your data</a>
          <a href="#faq">FAQ</a>
        </nav>
        <button className="tgl" id="theme" type="button" aria-label="Switch theme">
          <svg className="moon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />
          </svg>
          <svg className="sun" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
          </svg>
        </button>
        <a className="btn ghost sm gh-b" href={REPO}>
          <Use id="gh" />
          GitHub
        </a>
        <a className="btn pri sm" href={`${BASE}#download`}>
          Download
        </a>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <a className="brand" href={BASE}>
          <Use id="mark" />
          Office Town
        </a>
        <span>
          Made by <a href="https://github.com/eeshsingh123">Eesh Singh</a>. Product names and logos
          belong to their owners.
        </span>
        <nav aria-label="Project">
          <a href={REPO}>GitHub</a>
          <a href={RELEASES}>Releases</a>
          <a href={`${REPO}/discussions`}>Discussions</a>
          <a href={`${REPO}/blob/main/LICENSE`}>MIT licence</a>
        </nav>
      </div>
    </footer>
  );
}

export function Page() {
  return (
    <>
      <Sprite />
      <Header />
      <main>
        <section className="hero">
          <div className="wrap">
            <div className="hhead">
              <div>
                <span className="early">
                  <mark>Early access</mark> · Free and open source
                </span>
                <h1>Describe a task. A team of AI agents gets it done.</h1>
              </div>
              <div className="hside">
                <p className="lede">
                  On the AI plans you already pay for, or free models. A chief plans the work,
                  departments do it, and you make the calls that matter.
                </p>
                <div className="ctas">
                  <a className="btn pri dl" data-dl="auto" href={RELEASES}>
                    <Use id="os-win" className="osl" />
                    <span>Download for Windows</span>
                    {ARROW}
                  </a>
                  <a className="btn ghost" href={REPO}>
                    <Use id="gh" />
                    View on GitHub
                  </a>
                </div>
                {/* Names the systems other than the visitor's; enhance.ts swaps them per system. */}
                <p className="also">
                  Also on{" "}
                  <a href="#download" data-also="mac">
                    <Use id="os-mac" className="osl" />
                    macOS
                  </a>{" "}
                  and{" "}
                  <a href="#download" data-also="linux">
                    <Use id="os-linux" className="osl" />
                    Linux
                  </a>
                </p>
              </div>
            </div>
            <Island name="floor">
              <Floor />
            </Island>
          </div>
        </section>

        <section className="sec tight" id="providers">
          <div className="wrap">
            <Head
              n="01"
              kicker="Works with"
              title="Runs on the AI plans you already have."
              lede="Each agent drives a provider's own tool, signed in with your plan. OpenCode has free models, so you can start without paying."
            />
            <div className="provs body">
              {PROVIDERS.map((p, i) => (
                <a className="card pv rv" style={d((i % 3) + 1)} href={p.url} key={p.id}>
                  <span className="lt2">
                    <Logo id={p.id} />
                  </span>
                  <span>
                    <b>{PROVIDER_NAME[p.id]}</b>
                    <small>{p.by}</small>
                  </span>
                  {p.free ? <span className="tag ok">Free</span> : null}
                </a>
              ))}
            </div>
          </div>
        </section>

        <section className="sec tight" id="size">
          <div className="wrap">
            <Head
              n="02"
              kicker="Your team"
              title="As big a team as the job needs."
              lede="Start with one assistant. Add departments, or a chief to run them, when the work grows."
            />
            <SizeDiagrams />
            <ReadyTeams />
          </div>
        </section>

        <section className="sec band" id="teams">
          <div className="wrap">
            <Island name="teams" className="rv">
              <TeamTabs />
            </Island>
          </div>
        </section>

        <section className="sec" id="watch">
          <div className="wrap">
            <Head
              n="04"
              kicker="Always in view"
              title="Always know who is doing what."
              lede="Follow one agent up close, or read along as the whole team posts to Feed."
            />
            {/* Both panels sit in the same cells, so the card keeps its size when the tab changes. */}
            <div className="card bento body rv wcard">
              <div className="wsw" role="tablist" aria-label="What to show">
                <button
                  role="tab"
                  type="button"
                  id="wt-agent"
                  aria-selected="true"
                  aria-controls="wp-agent"
                >
                  Agent
                </button>
                <button
                  role="tab"
                  type="button"
                  id="wt-feed"
                  aria-selected="false"
                  aria-controls="wp-feed"
                  tabIndex={-1}
                >
                  Feed
                </button>
              </div>
              <div className="wpanel" role="tabpanel" id="wp-agent" aria-labelledby="wt-agent">
                <div className="art" style={{ "--mw": "420px" } as CSSProperties}>
                  <Shot
                    name="agent"
                    width={550}
                    height={650}
                    alt="An agent's side panel: working on the paper-boat game, its last steps and what it runs on"
                  />
                  <span className="rec">Recorded in the app</span>
                </div>
                <div className="pts">
                  <Point
                    icon="target"
                    title="What it's on"
                    text="The task, and the part of it this agent is doing now."
                  />
                  <Point icon="steps" title="Which step" text="Its last steps, as they happen." />
                  <Point
                    icon="clock"
                    title="What it waits for"
                    text="You, another agent, or a usage limit."
                  />
                  <Point icon="chipi" title="What it runs on" text="Provider, model and effort." />
                </div>
              </div>
              <div
                className="wpanel"
                role="tabpanel"
                id="wp-feed"
                aria-labelledby="wt-feed"
                data-off=""
              >
                <div className="art" style={{ "--mw": "440px" } as CSSProperties}>
                  <div className="fstream">
                    <Shot
                      name="feed-head"
                      width={754}
                      height={254}
                      alt="The Feed page, with its All, Needs you, Results, Automations and Suggested tabs"
                    />
                    <div className="flist">
                      {FEED_POSTS.slice(0, 2).map((p) => (
                        <FeedPost key={p.name} post={p} shown />
                      ))}
                    </div>
                    {/* The other posts wait here, their pictures unloaded, until their turn. */}
                    <template className="fpool">
                      {FEED_POSTS.slice(2).map((p) => (
                        <FeedPost key={p.name} post={p} />
                      ))}
                    </template>
                  </div>
                  <span className="rec">Recorded in the app</span>
                </div>
                <div className="pts">
                  <Point
                    icon="picture"
                    title="Results you can see"
                    text="Pages, charts and pictures show right in the post."
                  />
                  <Point
                    icon="updates"
                    title="Updates as work lands"
                    text="A short post as each part of a task finishes."
                  />
                  <Point
                    icon="reply"
                    title="Review or reply"
                    text="Open what they made, or answer the agent in place."
                  />
                  <Point
                    icon="filter"
                    title="Only what you need"
                    text="Needs you, Results, Automations, or one department."
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="sec tight" id="charge">
          <div className="wrap">
            <Head
              n="05"
              kicker="Needs you"
              title="Nothing big happens without you."
              lede="Plans, new departments and risky steps wait in Needs you until you answer."
            />
            <div className="card bento flip body rv">
              <div className="art" style={{ "--mw": "600px" } as CSSProperties}>
                <Shot
                  name="plan"
                  width={1150}
                  height={780}
                  alt="Needs you with the chief's three-part bakery plan waiting for approval, and a warning about another team's folder"
                />
                <span className="rec">Recorded in the app</span>
              </div>
              <div className="pts">
                <Point
                  icon="check"
                  amber
                  title="Approve the plan"
                  text="Work starts only after you say yes."
                />
                <Point
                  icon="note"
                  amber
                  title="Send it back with a note"
                  text="The team plans again from what you wrote."
                />
                <Point
                  icon="shield"
                  amber
                  title="Set what each department may do"
                  text="Ask first, or carry on. Anything beyond that waits for you."
                />
                <Point
                  icon="stop"
                  amber
                  title="Stopping an agent asks you"
                  text="No agent cuts off another without your yes."
                />
              </div>
            </div>
          </div>
        </section>

        <section className="sec navy" id="connectors">
          <div className="wrap">
            <Head
              n="06"
              kicker="Connectors"
              title="Your agents use the apps you already use."
              lede="Turn an app on for a department and its agents can work in it. Every app on the list is checked again before each release."
            />
            <div className="card bento body rv">
              <div className="art">
                <div className="wall">
                  {APPS.slice(0, 8).map(([file, name], i) => (
                    <span
                      className="app-t"
                      style={{ "--i": i } as CSSProperties}
                      title={name}
                      key={file}
                    >
                      <img src={`${BASE}logos/${file}.svg`} alt={name} loading="lazy" />
                    </span>
                  ))}
                  <span className="app-t hub">
                    <Use id="mark" />
                    Office Town
                  </span>
                  {APPS.slice(8).map(([file, name], i) => (
                    <span
                      className="app-t"
                      style={{ "--i": i + 8 } as CSSProperties}
                      title={name}
                      key={file}
                    >
                      <img src={`${BASE}logos/${file}.svg`} alt={name} loading="lazy" />
                    </span>
                  ))}
                </div>
              </div>
              <div className="pts">
                <Point
                  icon="key"
                  title="Signed in where you already are"
                  text="Claude connectors and ChatGPT apps stay with Claude and ChatGPT. Office Town never holds the sign-in."
                />
                <Point
                  icon="plug"
                  title="Set up once, any provider"
                  text="Apps like Linear, Stripe and Supabase work for every agent, whatever it runs on."
                />
                <Point
                  icon="rooms"
                  title="Only what each department needs"
                  text="Marketing gets Canva. Engineering gets GitHub."
                />
                <Point
                  icon="bell"
                  title="Updates where you read them"
                  text="Results and alerts go to Slack, Discord, Telegram, email or a webhook."
                />
              </div>
            </div>
            <p className="more rv">
              Also monday.com, ClickUp, Granola, Square, Attio, Webflow, Wix, Hugging Face,
              Playwright and more.
            </p>
          </div>
        </section>

        <section className="sec" id="features">
          <div className="wrap">
            <Head
              n="07"
              kicker="Everything a team needs"
              title="Set it up once. Every task after uses it."
              lede="Folders to work in, files to share, agents to hire again and work that repeats on its own."
            />
            <div className="rows">
              <Row
                icon="folder"
                label="Workspaces"
                title="Give each team its own folders"
                text="A workspace is a list of folders. Agents work in the first one; you mark the others Can edit or Read only."
                caption="Removing a workspace never touches your files"
                head={["Workspace · Sunrise Bakery", "3 folders"]}
              >
                <div className="li">
                  <Ic name="folder" />
                  <span className="mono">~/bakery/site</span>
                  <span className="tag">Works here</span>
                </div>
                <div className="li">
                  <Ic name="folder" />
                  <span className="mono">~/bakery/brand</span>
                  <span className="tag ok">Can edit</span>
                </div>
                <div className="li">
                  <Ic name="folder" />
                  <span className="mono">~/bakery/accounts</span>
                  <span className="tag mute">Read only</span>
                </div>
                <div className="who">
                  Used by <i style={{ "--t": "var(--t-res)" } as CSSProperties}>Research</i>
                  <i style={{ "--t": "var(--t-fin)" } as CSSProperties}>Finance</i>
                  <i style={{ "--t": "var(--t-mkt)" } as CSSProperties}>Marketing</i>
                </div>
              </Row>

              <Row
                flip
                icon="books"
                label="Library"
                title="Hand everyone the same files"
                text="Put a brand guide, a price list or a brief in the Library. Everyone, one department or one agent can read it. Nobody can change it."
                caption="Read only for agents · no size limit"
                head={["Library", "3 files"]}
              >
                <div className="li">
                  <Ic name="doc" />
                  <span className="mono">brand-guide.pdf</span>
                  <span className="tag mute">Everyone</span>
                </div>
                <div className="li hl">
                  <Ic name="doc" />
                  <span className="mono">price-list.csv</span>
                  <span className="read">Read by the analyst · 9:04</span>
                </div>
                <div className="li">
                  <Ic name="doc" />
                  <span className="mono">menu-photos</span>
                  <span className="tag mute">Marketing</span>
                </div>
              </Row>

              <Row
                icon="stamp"
                label="Templates"
                title="Hire the same agent again"
                text="Save an agent's role, provider, model and instructions as a template. Add it to any team in one click."
                caption="One set of fields for every agent you edit"
                head={["Templates", "3 saved"]}
              >
                {TEMPLATES.map((t) => (
                  <div className="tpl" key={t.name}>
                    <span className="av2" style={{ "--c": t.colour } as CSSProperties}>
                      {t.name[0]}
                    </span>
                    <b>{t.name}</b>
                    <button className="btn ghost hire" type="button">
                      Hire
                    </button>
                    <small>
                      <Logo id={t.provider} />
                      <span className="mono">{t.model}</span>
                    </small>
                  </div>
                ))}
              </Row>

              <Row
                flip
                icon="repeat"
                label="Automations"
                title="Work that repeats runs on its own"
                text="Give a task a when: a schedule, a new file in a folder, a new GitHub issue or a feed. In Auto mode it answers the plan itself; permission asks still come to you."
                caption="Missed while the app was closed? One catch-up run"
                head={["Automations", "3 on"]}
              >
                <div className="auto">
                  <Ic name="sun" />
                  <b>Morning brief</b>
                  <span className="tag">Auto</span>
                  <small>Every weekday at 8:00 · free model</small>
                </div>
                <div className="auto">
                  <Ic name="folder" />
                  <b>Summarise new notes</b>
                  <span className="tag ok">Ran 2h ago</span>
                  <small>When a file lands in Study</small>
                </div>
                <div className="auto">
                  <Ic name="issue" />
                  <b>Triage new issues</b>
                  <span className="tag att">Needs you</span>
                  <small>When an issue opens on GitHub</small>
                  <span className="sent">
                    <img src={`${BASE}logos/slack.svg`} alt="" width="14" height="14" />
                    Result sent to #support on Slack
                  </span>
                </div>
              </Row>

              <Row
                icon="window"
                label="Results"
                title="Open what they made, right there"
                text="Pages, charts and documents open in the app. Read them, copy them, fix a line, or switch a page to its code."
                caption="An edit saves only if the file hasn't changed since"
                head={[
                  "launch-page.html",
                  <span className="seg" key="seg">
                    <b>Preview</b>
                    <i>Code</i>
                  </span>,
                ]}
                bodyClass="page"
              >
                <div className="pg-hero">
                  <span>Sunrise Bakery</span>
                  <b>Fresh bread, at your door by 9.</b>
                  <em>Order now · $4 delivery</em>
                </div>
                <div className="pg-row">
                  <span>
                    Sourdough<small>$7</small>
                  </span>
                  <span>
                    Croissants<small>$3.50</small>
                  </span>
                  <span>
                    Rye loaf<small>$6</small>
                  </span>
                </div>
              </Row>

              <Row
                flip
                icon="feed"
                label="Feed"
                title="Read along without asking"
                text="Each department posts a short update when its part is done, with the numbers, charts and pictures that matter."
                caption="Recorded in the app"
                head={["Feed · Research", "43 min ago"]}
                bodyClass="flush"
              >
                <Shot
                  name="feed"
                  width={1040}
                  height={580}
                  alt="A Feed post from Research: a $40 order leaves about $10 to $14, with a bar chart of order value, delivery cost and contribution"
                />
              </Row>
            </div>
          </div>
        </section>

        <section className="sec tight" id="local">
          <div className="wrap">
            <Head
              n="08"
              kicker="Your computer"
              title="It all stays on your computer."
              lede="Your tasks, teams and files live in a folder on your machine. Your agents talk only to the providers and apps you connect."
            />
            <div className="grid3 body">
              {(
                [
                  ["noacct", "No account", "Install it and start. Nothing to sign up for."],
                  ["nosend", "Nothing sent to us", "No analytics, no tracking, no server of ours."],
                  [
                    "window",
                    "No terminal windows",
                    "The app drives each provider's own tool and shows the work as it happens.",
                  ],
                  [
                    "gauge",
                    "Minds your limits",
                    "See each plan's usage. Work pauses before it runs out.",
                  ],
                  [
                    "queue",
                    "Runs while you're away",
                    "Tasks wait their turn and run on their own. Questions wait in Needs you.",
                  ],
                  [
                    "code",
                    "Open source",
                    "MIT licence. Read the code, change it, build it yourself.",
                  ],
                ] as const
              ).map(([icon, title, text], i) => (
                <div className="card fcard rv" style={d((i % 3) + 1)} key={title}>
                  <Ic name={icon} />
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="sec flat" id="faq">
          <div className="wrap faqg">
            <Head
              n="09"
              kicker="Questions"
              title="Short answers."
              lede={
                <>
                  Something else? <a href={`${REPO}/discussions`}>Ask in Discussions</a>.
                </>
              }
            />
            <div className="rv">
              {FAQ.map(([q, a], i) => (
                <details key={q} open={i === 0}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="sec get" id="download">
          <div className="wrap">
            <Head
              n="10"
              kicker="Download"
              title="Give your first task to a team."
              lede="Free and open source. Early access, so expect frequent updates."
            />
            <div className="oses body">
              <Os
                os="win"
                name="Windows"
                file="Office-Town-Setup.exe"
                first='First time: on "Windows protected your PC", click More info, then Run anyway.'
                delay={1}
              />
              <Os
                os="mac"
                name="macOS"
                file="Apple silicon · .dmg"
                first="First time: open it once, then within the hour System Settings, Privacy & Security, Open Anyway."
                delay={2}
              />
              <Os
                os="linux"
                name="Linux"
                file=".AppImage"
                first="First time: make it executable with chmod +x, then run it."
                delay={3}
              />
            </div>
            <p className="rel">
              Every build and its checksums are on the <a href={RELEASES}>Releases page</a>.
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

function Row({
  flip,
  icon,
  label,
  title,
  text,
  caption,
  head,
  bodyClass,
  children,
}: {
  flip?: boolean;
  icon: string;
  label: string;
  title: string;
  text: string;
  caption: string;
  head: [string, ReactNode];
  bodyClass?: string;
  children: ReactNode;
}) {
  return (
    <div className={`frow${flip ? " flip" : ""}`}>
      <div className="ftext rv">
        <span className="flabel">
          <Ic name={icon} />
          {label}
        </span>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
      <div className="rv" style={d(1)}>
        <div className="card mock">
          <div className="mh">
            <span>{head[0]}</span>
            {typeof head[1] === "string" ? <span>{head[1]}</span> : head[1]}
          </div>
          <div className={`mb${bodyClass ? ` ${bodyClass}` : ""}`}>{children}</div>
        </div>
        <p className="cap">{caption}</p>
      </div>
    </div>
  );
}

function Os({
  os,
  name,
  file,
  first,
  delay,
}: {
  os: string;
  name: string;
  file: string;
  first: string;
  delay: number;
}) {
  return (
    <div className="card os rv" data-os={os} style={d(delay)}>
      <div className="oh">
        <Use id={`os-${os}`} />
        <div>
          <h3>{name}</h3>
          <span className="f">{file}</span>
        </div>
      </div>
      <p>{first}</p>
      <a className="btn pri" data-dl={os} href={RELEASES}>
        Download for {name}
      </a>
    </div>
  );
}
