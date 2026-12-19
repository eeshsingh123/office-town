import { ChevronDown, CornerDownLeft, Network, Paperclip, SlidersHorizontal } from "lucide-react";
import { type CSSProperties, memo, useState } from "react";
import { TEAMS } from "../data.ts";
import { Floor } from "./Floor.tsx";
import { Answered, NeedsYouPage, Plan } from "./NeedsYouShow.tsx";
import { type Chapter, ReplayButton, useStory } from "./story.tsx";

// The whole loop in about fifteen seconds: a task typed into Home's Describe box for the chief,
// the chief's plan waiting in Needs you and approved, then the Office floor at work. It plays once
// and holds on the floor; the steps above it play any part again. Under reduced motion it shows
// the floor, still. The box, chips and cards are the app's own; nothing here runs a model.

const BEAT_MS = 160;
const BAKERY = TEAMS[0];
const PROMPT = BAKERY ? `${BAKERY.task}. ${BAKERY.ask}` : "";
const WORDS = PROMPT.split(" ");
// Beats before the first word, and after the last before Start is pressed.
const LEAD = 3;
const PRESS_AT = LEAD + WORDS.length + 2;
const APPROVE_AT = 12;
const APPROVED_AT = 15;

const CHAPTERS: Chapter[] = [
  { icon: "", title: "Describe the task", text: "", beats: PRESS_AT + 4 },
  { icon: "", title: "Approve the plan", text: "", beats: 26 },
  { icon: "", title: "Watch them work", text: "", beats: 34 },
];

const FLOOR = 2;
// The floor redraws only when it starts or stops, not on every beat of the steps before it.
const StillFloor = memo(Floor);

// Home as the app draws it (D-150): the greeting and who is at work, the Describe box, the four
// tiles, then Tasks beside Latest in Feed. Two showcase teams are already working;
// when Start is pressed the bakery task joins them.
function Describe({ beat }: { beat: number }) {
  const words = Math.max(0, Math.min(WORDS.length, beat - LEAD + 1));
  const typed = WORDS.slice(0, words).join(" ");
  const pressed = beat >= PRESS_AT;
  const working = [
    ...(pressed
      ? [
          {
            name: "Sunrise Bakery goes online",
            team: "Chief",
            tint: "chf",
            line: "Planning",
            done: 0,
            since: "now",
          },
        ]
      : []),
    {
      name: "Paper Boat River Dodge Game",
      team: "Game studio",
      tint: "fin",
      line: "Step 3 of 4 · Playtest",
      done: 0.6,
      since: "18 min",
    },
    {
      name: "Backend System Design Interview Study Kit",
      team: "Interview prep",
      tint: "res",
      line: "Step 2 of 5 · Flashcards",
      done: 0.35,
      since: "24 min",
    },
  ];
  return (
    <div className="hs-home">
      <header className="hm-head">
        <p className="hs-title">Good morning</p>
        <p className="hm-sum">
          <span>
            <b>{pressed ? "Chief" : "Game studio"}</b>
            {pressed ? ", " : " and "}
            <b>{pressed ? "Game studio" : "Interview prep"}</b>
            {pressed ? " and " : null}
            {pressed ? <b>1 more</b> : null} are working
          </span>
          <span className="hm-fact">
            <i>2</i> new posts in Feed
          </span>
        </p>
      </header>
      <div className={`cmp${pressed ? "" : " focus"}`}>
        <p className={`cmp-text${typed ? "" : " empty"}`}>
          {typed || "Describe the task. Type @ to choose who does it or tag an app."}
          {pressed ? null : <i className="caret" />}
        </p>
        <div className="cmp-bar">
          <span className="cmp-chips">
            <span className="cmp-chip">
              <Paperclip size={15} aria-hidden />
            </span>
            <span className="cmp-chip">
              <Network size={14} aria-hidden />
              Chief
              <ChevronDown size={13} aria-hidden />
            </span>
            <span className="cmp-chip off">
              <SlidersHorizontal size={14} aria-hidden />
              Options off
              <ChevronDown size={13} aria-hidden />
            </span>
          </span>
          <span className={`sbtn pri cmp-start${pressed ? " press" : ""}`}>
            Start
            <CornerDownLeft size={14} aria-hidden />
          </span>
        </div>
      </div>
      <div className="hm-tiles">
        <span className="hm-tile">
          <small>
            <i className="att" />
            Needs you
          </small>
          <b>0</b>
          <em>Nothing waiting</em>
        </span>
        <span className="hm-tile">
          <small>
            <i />
            Working
          </small>
          <b>{working.length}</b>
          <em>{working.map((w) => w.team).join(", ")}</em>
        </span>
        <span className="hm-tile">
          <small>
            <i className="rev" />
            To review
          </small>
          <b>1</b>
          <em>Newest 20 min ago</em>
        </span>
        <span className="hm-tile">
          <small>Tokens, last 7 days</small>
          <b>1.4M</b>
          <em>Claude Code 910K, OpenCode 480K</em>
        </span>
      </div>
      <div className="hm-grid">
        <section className="hm-card">
          <div className="hm-ch">
            <b>Tasks</b>
            <span className="hm-tabs">
              <span className="on">
                Working <i>{working.length}</i>
              </span>
              <span>
                To review <i>1</i>
              </span>
              <span>Recent</span>
            </span>
            <span className="hm-link">All in Tasks</span>
          </div>
          <ul className="hm-rows">
            {working.map((w) => (
              <li key={w.name} className={w.since === "now" ? "new" : undefined}>
                <span>
                  <b>{w.name}</b>
                  <small>
                    <em style={{ color: `var(--t-${w.tint})` }}>{w.team}</em> · {w.line}
                  </small>
                </span>
                <span className="hm-prog">
                  <i style={{ width: `${w.done * 100}%` }} />
                </span>
                <small className="hm-since">{w.since}</small>
              </li>
            ))}
          </ul>
        </section>
        <div className="hm-side">
          <section className="hm-card">
            <div className="hm-ch">
              <b>Latest in Feed</b>
              <span className="hm-link">Open Feed</span>
            </div>
            <ul className="hm-rows">
              <li>
                <span>
                  <small>
                    <span className="fd-kind ok">Result</span> Trip planning · 20 min ago
                  </small>
                  <b>4-day autumn Kyoto trip plan page</b>
                </span>
              </li>
              <li>
                <span>
                  <small>
                    <span className="fd-kind ok">Milestone</span> Interview prep · 31 min ago
                  </small>
                  <b>Explanations and questions are written</b>
                </span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function Approve({ beat }: { beat: number }) {
  const approved = beat >= APPROVED_AT;
  return (
    <NeedsYouPage
      className="hs-ny"
      waiting={approved ? 0 : 1}
      kind="PLAN"
      row="Plan with 3 parts"
      from="@chief"
      turn={0}
    >
      {approved ? (
        <Answered text="Plan with 3 parts" result="Approved" />
      ) : (
        <Plan press={beat >= APPROVE_AT ? "approve" : undefined} />
      )}
    </NeedsYouPage>
  );
}

export function HeroShow() {
  const story = useStory(CHAPTERS, BEAT_MS, false);
  // Under reduced motion it holds on the floor until a step is picked.
  const [picked, setPicked] = useState(false);
  const stage = story.still && !picked ? FLOOR : story.ch;
  const jump = (to: number) => {
    setPicked(true);
    story.jump(to);
  };
  return (
    <div className="hshow" ref={story.root} data-picked={picked ? "" : undefined}>
      <div className="hsteps">
        {CHAPTERS.map((c, i) => (
          <button
            type="button"
            key={c.title}
            className={`hstep${i === stage ? " on" : ""}${i < stage ? " past" : ""}`}
            aria-pressed={i === stage}
            onClick={() => jump(i)}
            style={
              {
                "--len": `${c.beats * BEAT_MS}ms`,
                "--run": story.still ? "paused" : "running",
              } as CSSProperties
            }
          >
            <b>{i + 1}</b>
            {c.title}
            {i === stage && !story.still ? (
              <i className="chbar" key={`${stage}-${story.round}`} aria-hidden="true" />
            ) : null}
          </button>
        ))}
        <ReplayButton onClick={() => jump(0)} />
      </div>
      <div className="hstage">
        <StillFloor paused={stage !== FLOOR} key={story.round} />
        <div className={`hov${stage === FLOOR ? " gone" : ""}`} aria-hidden={stage === FLOOR}>
          {stage === 0 ? <Describe beat={story.beat} /> : null}
          {/* Kept while it fades, so the floor shows through the answered plan. */}
          {stage === 0 ? null : <Approve beat={stage === 1 ? story.beat : APPROVED_AT} />}
        </div>
      </div>
    </div>
  );
}
