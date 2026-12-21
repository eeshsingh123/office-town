import type { CSSProperties, ReactNode } from "react";
import { Logo } from "../parts/icons.tsx";
import { type Chapter, Chapters, ReplayButton, useStory } from "./story.tsx";

// One agent's side panel, as the app draws it, through a stretch of the paper-boat game run: it
// works through its steps, stops to ask you something, carries on, and hands in the game. The
// lines are the ones OpenCode reports (a file write shows as "write"); nothing here runs a model.

const BASE = import.meta.env.BASE_URL;
// Each line comes in quickly; the finished step stays up long enough to read.
const BEAT_MS = 700;
const HOLD_MS = 2000;

const CHAPTERS: Chapter[] = [
  {
    icon: "target",
    title: "What it's on",
    text: "The task, and what this agent is doing right now.",
    beats: 3,
  },
  { icon: "steps", title: "Which step", text: "Its plan's steps, and what it just did.", beats: 4 },
  {
    icon: "clock",
    title: "What it waits for",
    text: "You, another agent, or a usage limit. Answer right in the panel.",
    beats: 4,
  },
  {
    icon: "chipi",
    title: "What it runs on",
    text: "Provider, model, effort, permissions, time and tokens. Then its result.",
    beats: 4,
  },
];

// What the agent is doing at each beat; undefined while it waits for you, "" once it is done.
const NOW: (string | undefined)[] = [
  "Thinking",
  "Read styles.css",
  "write",
  "write",
  "write",
  "Thinking",
  "Check the game runs",
  undefined,
  undefined,
  undefined,
  "Thinking",
  "write",
  "Check the game runs",
  "",
  "",
];
const EARLIER = ["Read the plan", "write"];
const STEPS = [
  { from: 0, n: 2, title: "Draw the river and the boat" },
  { from: 4, n: 3, title: "Add rocks and a score" },
  { from: 12, n: 4, title: "Check it plays" },
];
const DONE_AT = 13;
const ASK = { from: 7, pressed: 9, to: 10 };
const STEP_COUNT = 4;

const TICK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

const clock = (minutes: number) => {
  const h = 12 + Math.floor((39 + minutes) / 60);
  const m = (39 + minutes) % 60;
  return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")} PM`;
};

function Part({ on, children }: { on: boolean; children: ReactNode }) {
  return <div className={`sp-part${on ? " hl" : ""}`}>{children}</div>;
}

export function AgentShow() {
  const story = useStory(CHAPTERS, BEAT_MS, true, HOLD_MS);
  const { at, ch } = story;
  const done = at >= DONE_AT;
  const asking = at >= ASK.from && at < ASK.to;
  const busy = !done && !asking;
  const now = NOW[at];
  const step = [...STEPS].reverse().find((s) => at >= s.from);
  // Every finished action, newest first: the earlier ones, then each beat's line once it is over.
  const finished = [
    ...EARLIER,
    ...NOW.slice(0, at).filter((line): line is string => !!line && line !== "Thinking"),
  ];
  const last = finished
    .map((line, i) => ({ line, time: clock(i * 2) }))
    .reverse()
    // Fewer while a question or a result takes the room, so what it runs on stays in view.
    .slice(0, asking ? 1 : done ? 2 : 3);
  const seconds = 576 + at * 23;
  const spent = `${Math.floor(seconds / 60)}m ${seconds % 60}s`;

  return (
    <div className="isl">
      <div className="art show" ref={story.root} {...story.hover}>
        <section className="spanel" aria-label="A replay of an agent's side panel">
          <div className="ap-h">
            <span className="av2" style={{ "--c": "#6553ae" } as CSSProperties}>
              H
            </span>
            <b>Hannah Lee</b>
            <Part on={ch === 2}>
              {asking ? (
                <span className="tag att">Needs you</span>
              ) : busy ? (
                <span className="tag">Working</span>
              ) : (
                <span className="tag ok">Idle</span>
              )}
            </Part>
            <small>Game builder in Game studio</small>
          </div>
          <div className="ap-tabs" aria-hidden="true">
            <span>Overview</span>
            <span>Activity</span>
            <span>Chat</span>
            <span>Profile</span>
          </div>
          <div className="ap-b">
            {asking ? (
              <Part on={ch === 2}>
                <div className="sp-ask">
                  <span className="sp-askh">Has a question</span>
                  <p>Should the river speed up as the score climbs?</p>
                  <span className="sp-btns">
                    <span className={`sbtn pri${at >= ASK.pressed ? " press" : ""}`}>
                      Yes, slowly
                    </span>
                    <span className="sbtn">Keep it steady</span>
                  </span>
                </div>
              </Part>
            ) : null}
            <Part on={ch === 0}>
              <h4>{busy ? "Working on" : "Last task"}</h4>
              <span className="ap-task">Paper Boat River Dodge Game ↗</span>
              {busy && now ? (
                <span className="ap-now" key={at}>
                  <i className="pulse" />
                  <span className="sp-in">{now}</span>
                </span>
              ) : null}
            </Part>
            {busy && step ? (
              <Part on={ch === 1}>
                <span className="sp-step">
                  Step {step.n} of {STEP_COUNT}: {step.title}
                </span>
                <span className="sp-bar">
                  <i style={{ width: `${((step.n - 1) / STEP_COUNT) * 100}%` }} />
                </span>
              </Part>
            ) : null}
            {done ? (
              <Part on={ch === 3}>
                <h4>Latest result</h4>
                <span className="sp-res">
                  <img
                    className="lt"
                    src={`${BASE}img/game-light.webp`}
                    alt="The paper-boat game it made"
                    width={710}
                    height={860}
                  />
                  <img
                    className="dk"
                    src={`${BASE}img/game-dark.webp`}
                    alt=""
                    width={710}
                    height={860}
                  />
                  <span>
                    <b>index.html</b>
                    <small>A page that opens in the app</small>
                  </span>
                </span>
              </Part>
            ) : null}
            <Part on={ch === 1}>
              <h4>Last done</h4>
              {last.map(({ line, time }, i) => (
                <span className={`ap-row${i === 0 && at > 0 ? " sp-new" : ""}`} key={time}>
                  {TICK}
                  {line}
                  <time>{time}</time>
                </span>
              ))}
            </Part>
            <Part on={ch === 3}>
              <h4>Runs on</h4>
              <dl className="ap-runs">
                <dt>App</dt>
                <dd>
                  <Logo id="opencode" />
                  OpenCode
                </dd>
                <dt>Model</dt>
                <dd>DeepSeek V4.1 Flash</dd>
                <dt>Effort</dt>
                <dd>Max</dd>
                <dt>Permissions</dt>
                <dd>Auto</dd>
              </dl>
              <dl className="ap-stats">
                <div>
                  <dt>Time</dt>
                  <dd>{spent}</dd>
                </div>
                <div>
                  <dt>Tokens</dt>
                  <dd>{done ? "61k" : <small>Counting</small>}</dd>
                </div>
              </dl>
            </Part>
          </div>
          <div className="sp-foot" aria-hidden="true">
            <span className="sbtn pri">Open task</span>
            <span className="sbtn">Send for review</span>
            <span className="sbtn">Pin</span>
            {done ? null : <span className="sbtn">Stop</span>}
          </div>
        </section>
        <ReplayButton onClick={() => story.jump(0)} />
      </div>
      <Chapters
        chapters={CHAPTERS}
        ch={ch}
        beatMs={BEAT_MS}
        holdMs={HOLD_MS}
        paused={story.paused}
        still={story.still}
        jump={story.jump}
        round={story.round}
      />
    </div>
  );
}
