import type { CSSProperties, ReactNode } from "react";
import { APPS, FAQ, INTRO_VIDEO, RELEASES, REPO } from "./data.ts";
import { AgentShow } from "./islands/AgentShow.tsx";
import { AutoShow } from "./islands/AutoShow.tsx";
import { BuilderShow } from "./islands/BuilderShow.tsx";
import { FeedShow } from "./islands/FeedShow.tsx";
import { HeroShow } from "./islands/HeroShow.tsx";
import { NeedsYouShow } from "./islands/NeedsYouShow.tsx";
import { OneJob } from "./islands/OneJob.tsx";
import { TeamTabs } from "./islands/TeamTabs.tsx";
import { AutoCards } from "./parts/AutoCards.tsx";
import { Ic, Sprite, Use } from "./parts/icons.tsx";
import { LocalDiagram } from "./parts/LocalDiagram.tsx";
import { ProviderRow } from "./parts/Providers.tsx";
import { ReadyTeams, SizeDiagrams } from "./parts/SizeDiagrams.tsx";
import { Tools } from "./parts/Tools.tsx";

// The whole landing page, told as a story: what it is, what it runs on, watching the work, staying
// in charge, the team, automations, the apps, everyday tools, your data, then the download. It renders to plain HTML
// at build time; only the islands come alive in the browser (client.tsx), and enhance.ts adds the
// small touches.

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
  lede?: ReactNode;
}) {
  return (
    <div className="head rv">
      <span className="kick">
        <b>{n}</b>
        {kicker}
      </span>
      <h2>{title}</h2>
      {lede ? <p className="lede">{lede}</p> : null}
    </div>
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

// What staying on your computer means, beside the drawing of it.
const FACTS = [
  ["noacct", "No account", "Install it and start. Nothing to sign up for."],
  ["nosend", "Nothing sent to us", "No analytics, no tracking, no server of ours."],
  ["window", "No terminal windows", "You see all the work in the app."],
  ["gauge", "Watches your plan limits", "Work pauses before your usage runs out."],
  ["queue", "Works while you're away", "Tasks wait their turn, and questions wait in Needs you."],
  ["code", "Open source", "MIT licence. Read the code and change it."],
] as const;

export function Header() {
  return (
    <header className="top" id="top">
      <div className="wrap">
        <a className="brand" href={BASE}>
          <Use id="mark" />
          Office Town
        </a>
        <nav className="nav" aria-label="Sections">
          <a href="#watch">How it works</a>
          <a href="#size">Teams</a>
          <a href="#automations">Automations</a>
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
                  <mark>Early access</mark> Free and open source
                </span>
                <h1>
                  <span>Describe a task.</span> A team of AI agents gets it done.
                </h1>
              </div>
              <div className="hside">
                <p className="lede">
                  Use the AI plans you already pay for, or free models. A chief plans the work,
                  departments do it, and you approve the big steps.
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
            <Island name="hero">
              <HeroShow />
            </Island>
            {INTRO_VIDEO ? (
              <figure className="intro">
                <video
                  controls
                  preload="none"
                  poster={`${BASE}${INTRO_VIDEO.poster}`}
                  src={`${BASE}${INTRO_VIDEO.src}`}
                >
                  <track kind="captions" src={`${BASE}${INTRO_VIDEO.captions}`} default />
                </video>
              </figure>
            ) : null}
          </div>
        </section>

        <section className="sec tight" id="providers">
          <div className="wrap">
            <Head
              n="01"
              kicker="Works with"
              title="Use the AI plans you already have."
              lede="Your agents work through these tools, signed in with your own plan. OpenCode has free models, so you can start without paying."
            />
            <div className="body rv">
              <ProviderRow />
            </div>
            <Island name="job" className="card bento flip rv isl-c2 oj-card">
              <OneJob />
            </Island>
          </div>
        </section>

        <section className="sec" id="watch">
          <div className="wrap">
            <Head
              n="02"
              kicker="Always in view"
              title="See what every agent is doing."
              lede="Feed shows updates from everyone. Click an agent to see the step it is on."
            />
            {/* Both panels sit in the same cells, so the card keeps its size when the tab changes. */}
            <div className="card bento body rv wcard">
              <div className="wsw" role="tablist" aria-label="What to show">
                <button
                  role="tab"
                  type="button"
                  id="wt-feed"
                  aria-selected="true"
                  aria-controls="wp-feed"
                >
                  Feed
                </button>
                <button
                  role="tab"
                  type="button"
                  id="wt-agent"
                  aria-selected="false"
                  aria-controls="wp-agent"
                  tabIndex={-1}
                >
                  Agent
                </button>
              </div>
              {/* A replay of the Feed page; its points are its chapters. */}
              <div className="wpanel" role="tabpanel" id="wp-feed" aria-labelledby="wt-feed">
                <Island name="feed" className="isl-c">
                  <FeedShow />
                </Island>
              </div>
              {/* A replay of one agent's side panel; its points are its chapters. */}
              <div
                className="wpanel"
                role="tabpanel"
                id="wp-agent"
                aria-labelledby="wt-agent"
                data-off=""
              >
                <Island name="agent" className="isl-c">
                  <AgentShow />
                </Island>
              </div>
            </div>
          </div>
        </section>

        <section className="sec tight" id="charge">
          <div className="wrap">
            <Head
              n="03"
              kicker="Needs you"
              title="You approve the big steps."
              lede="Plans, new departments and risky actions wait in Needs you until you answer."
            />
            <Island name="needs" className="card bento flip body rv isl-c2">
              <NeedsYouShow />
            </Island>
          </div>
        </section>

        <section className="sec tight" id="size">
          <div className="wrap">
            <Head
              n="04"
              kicker="Your team"
              title="Use one agent or a whole team."
              lede="Pick the size that fits each task."
            />
            <SizeDiagrams />
            <ReadyTeams />
          </div>
        </section>

        <section className="sec tight" id="builder">
          <div className="wrap">
            <Head
              n="05"
              kicker="Department builder"
              title="Describe a team. Get a department."
              lede="Say what the team should do. The app drafts its people, models and instructions, and you check them before you save."
            />
            <Island name="builder" className="card bento body rv isl-c2">
              <BuilderShow />
            </Island>
          </div>
        </section>

        <section className="sec" id="teams">
          <div className="wrap">
            <Island name="teams" className="rv">
              <TeamTabs />
            </Island>
          </div>
        </section>

        <section className="sec" id="automations">
          <div className="wrap">
            <Head
              n="07"
              kicker="Automations"
              title="Let repeat work run by itself."
              lede="Save a task and choose what starts it. Each time it starts, your agents do the work and send you the result."
            />
            <Island name="auto" className="card body rv au">
              <AutoShow />
            </Island>
            <AutoCards />
          </div>
        </section>

        <section className="sec conn" id="connectors">
          <div className="wrap">
            <Head
              n="08"
              kicker="Connectors"
              title="Connect the apps you use."
              lede="Connect an app once, then choose which departments can use it."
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
                  title="Use apps from Claude and ChatGPT"
                  text="Apps you connected there work for the agents that run on them. Office Town never holds the sign-in."
                />
                <Point
                  icon="plug"
                  title="Works with every provider"
                  text="Any agent can use Linear, Stripe, Supabase and others, whichever model it runs on."
                />
                <Point
                  icon="rooms"
                  title="Choose who can use what"
                  text="Give Canva to Marketing and GitHub to Engineering."
                />
                <Point
                  icon="bell"
                  title="Get results in your chat apps"
                  text="Send results and alerts to Slack, Discord, Telegram, email or a webhook."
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
            <Head n="09" kicker="Everyday tools" title="Share files, reuse agents, open results." />
            <Tools />
          </div>
        </section>

        <section className="sec tight" id="local">
          <div className="wrap">
            <Head
              n="10"
              kicker="Your computer"
              title="Your files stay on your computer."
              lede="Tasks, teams and files are saved in a folder on your machine. Your agents talk only to the AI providers and apps you connect."
            />
            <div className="card local body rv">
              <LocalDiagram />
              <ul className="facts">
                {FACTS.map(([icon, title, text]) => (
                  <li key={title}>
                    <Ic name={icon} />
                    <b>{title}</b>
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="sec flat" id="faq">
          <div className="wrap faqg">
            <Head
              n="11"
              kicker="Questions"
              title="Frequently asked questions"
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
              n="12"
              kicker="Download"
              title="Download Office Town."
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
                file=".dmg for Apple silicon"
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
              Every build and its checksums are on the <a href={RELEASES}>Releases page</a>.{" "}
              {/* The build names the release and links its notes. */}
              <a className="notes" data-notes="" href={RELEASES}>
                What's new
              </a>
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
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
      {/* Version, date and size, filled in by the build from the latest release. */}
      <small className="meta" data-meta={os} />
      <p>{first}</p>
      <a className="btn pri" data-dl={os} href={RELEASES}>
        Download for {name}
      </a>
    </div>
  );
}
