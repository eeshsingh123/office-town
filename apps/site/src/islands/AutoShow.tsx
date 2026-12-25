import type { CSSProperties, ReactNode } from "react";
import { AGENTS, type ProviderId } from "../data.ts";
import { Ic, Logo, Use } from "../parts/icons.tsx";
import { type Chapter, ReplayButton, useStory } from "./story.tsx";

// One automation as a picture: what starts it, who does it and what comes back. Each tab is one of
// the app's own ways to start a run, with an example. Nothing here runs a model.

const BASE = import.meta.env.BASE_URL;
const BEAT_MS = 850;
const HOLD_MS = 2800;

// The beats of every example: at rest, it starts, two steps of work, the result.
const STARTED = 1;
const FIRST_STEP = 2;
const RESULT = 4;
const BEATS = RESULT + 1;

interface Person {
  name: string;
  colour: string;
}
interface Example {
  tab: string;
  icon: ReactNode;
  // "When this happens", then what the agents do about it.
  when: string;
  does: string;
  scene: (started: boolean) => ReactNode;
  team: { name: string; lead: Person; crew: Person[]; provider: ProviderId; model: string };
  steps: [string, string];
  result: { title: string; lines: string[]; to: ReactNode };
}

const TICK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

const person = (id: string): Person => {
  const agent = AGENTS[id];
  return { name: agent?.name ?? "", colour: agent?.colour ?? "" };
};

const JULIA: Person = { name: "Julia Weber", colour: "#b5602b" };

function SentTo({ app, name }: { app: string; name: string }) {
  return (
    <>
      <img src={`${BASE}logos/${app}.svg`} alt="" width="16" height="16" />
      Sent to {name}
    </>
  );
}

// The thing that arrives and starts the run: a file, an email, an issue or a post.
function Arrival({
  mark,
  title,
  line,
  started,
}: {
  mark: ReactNode;
  title: string;
  line: string;
  started: boolean;
}) {
  return (
    <div className={`au-new${started ? " in" : ""}`}>
      <span className="au-mark">{mark}</span>
      <b>{title}</b>
      <small>{line}</small>
    </div>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const EXAMPLES: Example[] = [
  {
    tab: "Schedule",
    icon: <Ic name="clock" />,
    when: "Every weekday at 8:00 AM",
    does: "an assistant writes your morning brief.",
    scene: (started) => (
      <div className={`au-week${started ? " in" : ""}`}>
        {DAYS.map((day, i) => (
          <span key={day} className={i > 4 ? "off" : i === 1 ? "today" : undefined}>
            {day[0]}
          </span>
        ))}
        <b>8:00 AM</b>
      </div>
    ),
    team: {
      name: "Assistant",
      lead: JULIA,
      crew: [],
      provider: "opencode",
      model: "DeepSeek V4.1 Flash Free",
    },
    steps: ["Read today's news", "Pick the five that matter"],
    result: {
      title: "Morning brief",
      lines: ["Five stories on your topics", "Two lines on each, with a link"],
      to: <SentTo app="telegram" name="Telegram" />,
    },
  },
  {
    tab: "New file",
    icon: <Ic name="folder" />,
    when: "When a file is added to Reports",
    does: "an assistant summarises it.",
    scene: (started) => (
      <Arrival
        mark={<Ic name="doc" />}
        title="q4-sales.pdf"
        line="Added to Reports"
        started={started}
      />
    ),
    team: {
      name: "Assistant",
      lead: JULIA,
      crew: [],
      provider: "claude",
      model: "Haiku 5.5",
    },
    steps: ["Read the file", "Write the summary"],
    result: {
      title: "Summary of q4-sales.pdf",
      lines: ["What it is, in one line", "Key points, dates and numbers"],
      to: (
        <>
          <Ic name="books" />
          Saved to the Library
        </>
      ),
    },
  },
  {
    tab: "App",
    icon: <Ic name="plug" />,
    when: "When Gmail has a new invoice",
    does: "Finance checks it.",
    scene: (started) => (
      <Arrival
        mark={<img src={`${BASE}logos/gmail.svg`} alt="Gmail" width="24" height="20" />}
        title="Invoice for November"
        line="From Miller's Flour"
        started={started}
      />
    ),
    team: {
      name: "Finance",
      lead: person("f1"),
      crew: [person("f2")],
      provider: "claude",
      model: "Haiku 5.5",
    },
    steps: ["Read the invoice", "Compare it with the order"],
    result: {
      title: "Invoice check",
      lines: ["The total is $40 over the order", "Due on Friday"],
      to: <SentTo app="slack" name="Slack" />,
    },
  },
  {
    tab: "GitHub",
    icon: <Use id="gh" className="au-gh" />,
    when: "When an issue opens on GitHub",
    does: "the bug-fix team fixes the bug.",
    scene: (started) => (
      <Arrival
        mark={<Ic name="issue" />}
        title="Checkout button does nothing"
        line="Issue 128, just opened"
        started={started}
      />
    ),
    team: {
      name: "Bug-fix team",
      lead: { name: "Noah Evans", colour: "#a2456e" },
      crew: [
        { name: "Emma Clarke", colour: "#3a6ea5" },
        { name: "Ryan Foster", colour: "#2f7565" },
      ],
      provider: "codex",
      model: "Codex default model",
    },
    steps: ["Repeat the bug", "Fix it and test the fix"],
    result: {
      title: "Issue 128 is fixed",
      lines: ["The button lost its click action", "Now it works, with a test for it"],
      to: <SentTo app="discord" name="Discord" />,
    },
  },
  {
    tab: "News feed",
    icon: <Ic name="updates" />,
    when: "When a news feed has a new post",
    does: "Research tells you what it means for you.",
    scene: (started) => (
      <Arrival
        mark={<Ic name="updates" />}
        title="City changes delivery rules"
        line="New post, just now"
        started={started}
      />
    ),
    team: {
      name: "Research",
      lead: person("r1"),
      crew: [person("r2"), person("r3")],
      provider: "claude",
      model: "Sonnet 5.5",
    },
    steps: ["Read the post", "Check it against your plans"],
    result: {
      title: "New delivery rules",
      lines: ["Vans need a permit from March", "Your two routes are affected"],
      to: <SentTo app="telegram" name="Telegram" />,
    },
  },
  {
    tab: "Another automation",
    icon: <Ic name="chain" />,
    when: "After the weekly numbers are done",
    does: "Marketing drafts next week's posts.",
    scene: (started) => (
      <Arrival
        mark={<Ic name="check" />}
        title="Weekly numbers"
        line="Finished by Finance"
        started={started}
      />
    ),
    team: {
      name: "Marketing",
      lead: person("m1"),
      crew: [person("m2"), person("m3")],
      provider: "claude",
      model: "Sonnet 5.5",
    },
    steps: ["Read the weekly numbers", "Draft the posts"],
    result: {
      title: "Three posts for next week",
      lines: ["Each about a best seller", "Text and picture ready"],
      to: <span className="tag rev">To review</span>,
    },
  },
];

const CHAPTERS: Chapter[] = EXAMPLES.map(({ tab }) => ({
  icon: "",
  title: tab,
  text: "",
  beats: BEATS,
}));

function Face({ person: { name, colour }, small }: { person: Person; small?: boolean }) {
  return (
    <span
      className={`av2${small ? " sm" : ""}`}
      style={{ "--c": colour } as CSSProperties}
      title={name}
    >
      {name[0]}
    </span>
  );
}

export function AutoShow() {
  const story = useStory(CHAPTERS, BEAT_MS, true, HOLD_MS);
  const { ch } = story;
  // Under reduced motion no beat follows the first, so an example shows how it ended.
  const beat = story.still ? RESULT : story.beat;
  const example = EXAMPLES[ch];
  if (!example) return null;
  const { team, result, steps } = example;
  const done = beat >= RESULT;

  return (
    <div className="isl">
      <fieldset className="au-tabs">
        <legend>What can start it</legend>
        {EXAMPLES.map((one, i) => (
          <button
            type="button"
            key={one.tab}
            className={i === ch ? "on" : undefined}
            aria-pressed={i === ch}
            onClick={() => story.jump(i)}
            style={
              {
                "--len": `${(BEATS - 1) * BEAT_MS + HOLD_MS}ms`,
                "--run": story.paused || story.still ? "paused" : "running",
              } as CSSProperties
            }
          >
            {one.icon}
            {one.tab}
            {i === ch && !story.still ? (
              <i className="chbar" key={`${ch}-${story.round}`} aria-hidden="true" />
            ) : null}
          </button>
        ))}
      </fieldset>
      <div className="au-stage" ref={story.root} {...story.hover}>
        <p className="au-say">
          <mark>{example.when},</mark> <span>{example.does}</span>
        </p>
        <div className="au-flow" key={ch}>
          <section className={`au-col${beat === STARTED ? " lit" : ""}`}>
            <h3>What starts it</h3>
            <div className="au-card au-when">{example.scene(beat >= STARTED)}</div>
          </section>
          <span className={`au-link${beat >= STARTED ? " on" : ""}`} aria-hidden="true" />
          <section className={`au-col${beat >= FIRST_STEP && !done ? " lit" : ""}`}>
            <h3>Who does it</h3>
            <div className="au-card">
              <div className="au-who">
                <Face person={team.lead} />
                <b>{team.crew.length > 0 ? team.name : team.lead.name}</b>
                <small>{team.crew.length > 0 ? `Led by ${team.lead.name}` : team.name}</small>
                <span className="au-crew">
                  {team.crew.map((one) => (
                    <Face key={one.name} person={one} small />
                  ))}
                </span>
              </div>
              <span className="au-model">
                <Logo id={team.provider} />
                {team.model}
              </span>
              <ul className="au-steps">
                {steps.map((step, i) => {
                  const at = FIRST_STEP + i;
                  const state = beat > at ? "ok" : beat === at ? "now" : "";
                  return (
                    <li key={step} className={state}>
                      {state === "ok" ? TICK : <i className={state === "now" ? "spin" : "later"} />}
                      {step}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
          <span className={`au-link${done ? " on" : ""}`} aria-hidden="true" />
          <section className={`au-col${done ? " lit" : ""}`}>
            <h3>What you get</h3>
            <div className={`au-card au-res${done ? " in" : ""}`}>
              <b>{result.title}</b>
              {result.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
              <span className="au-to">{result.to}</span>
            </div>
          </section>
        </div>
        <ReplayButton onClick={() => story.jump(ch)} />
      </div>
    </div>
  );
}
