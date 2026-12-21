import {
  Check,
  ChevronDown,
  CornerDownLeft,
  Eye,
  FileText,
  LayoutTemplate,
  Network,
  Paperclip,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { type CSSProperties, memo, useState } from "react";
import { ROOMS, type RoomKey, TEAMS } from "../data.ts";
import { Logo } from "../parts/icons.tsx";
import { type AppPage, AppSidebar } from "./AppSidebar.tsx";
import { Floor } from "./Floor.tsx";
import { Answered, NeedsYouPage, Plan } from "./NeedsYouShow.tsx";
import { type Chapter, ReplayButton, useStory } from "./story.tsx";
import { BreakEven } from "./TeamResults.tsx";

// The whole loop in about twenty seconds, in one app window whose sidebar follows along: a task
// typed into Home's Describe box for the chief, the chief's plan waiting in Needs you and approved,
// the Office floor at work, then the task's outputs with the analyst's calculator open. It loops;
// the steps above it play any part again, and pointing at the floor or the result holds it. Under
// reduced motion it shows the floor, still. Every page is the app's own; nothing here runs a model.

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
  { icon: "", title: "Open the result", text: "", beats: 40 },
];

const FLOOR = 2;
const RESULT = 3;
const PAGES: AppPage[] = ["Home", "Needs you", "Office", "Tasks"];
// Two other showcase teams are busy all along.
const BUSY = ["Game studio", "Interview prep"];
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
      ? [{ name: "Sunrise Bakery goes online", team: "Chief", tint: "chf", since: "just now" }]
      : []),
    {
      name: "Paper Boat River Dodge Game",
      team: "Game studio",
      tint: "fin",
      since: "18 min ago",
    },
    {
      name: "Backend System Design Interview Study Kit",
      team: "Interview prep",
      tint: "res",
      since: "24 min ago",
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
          <span className="cmp-end">
            <span className={`cmp-chip${typed ? "" : " off"}`}>
              <Sparkles size={14} aria-hidden />
              Improve
            </span>
            <span className="cmp-chip cmp-model">
              <Logo id="claude" />
              <ChevronDown size={13} aria-hidden />
            </span>
            <span className={`sbtn pri cmp-start${pressed ? " press" : ""}`}>
              Start
              <CornerDownLeft size={14} aria-hidden />
            </span>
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
          <em>Claude Code 910k, OpenCode 480k</em>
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
              <li key={w.name} className={w.team === "Chief" ? "new" : undefined}>
                <span>
                  <b>{w.name}</b>
                  <small>
                    <em style={{ color: `var(--t-${w.tint})` }}>{w.team}</em>
                  </small>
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
                    <span className="fd-kind rev">Result</span> Emma Weber, 20 min ago
                  </small>
                  <b>4-day autumn Kyoto trip plan page</b>
                </span>
              </li>
              <li>
                <span>
                  <small>
                    <span className="fd-kind rev">Milestone</span> Clara Moreau, 31 min ago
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
      from="Chief"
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

// What the bakery team handed back, in the task's Outputs tab: each department's files arrive,
// then the analyst's break-even calculator opens, working. Titles are the run's own.
const OUTPUTS = [
  { title: "Research findings", by: "Research", kind: "doc" },
  { title: "Delivery pricing options", by: "Finance", kind: "doc" },
  { title: "Break-even calculator", by: "Finance", kind: "page" },
  { title: "Launch page", by: "Marketing", kind: "page" },
  { title: "Launch email", by: "Marketing", kind: "doc" },
  { title: "Three launch posts", by: "Marketing", kind: "doc" },
] as const;
const OPEN = 2;
const OPEN_AT = OUTPUTS.length + 3;

function Result({ beat }: { beat: number }) {
  const shown = Math.min(OUTPUTS.length, beat + 1);
  const open = beat >= OPEN_AT;
  return (
    <section className="rsv" aria-label="A replay of a finished task's outputs">
      <header className="rs-top">
        <span className="rs-t">
          <b>Sunrise Bakery goes online</b>
          <small>Chief, 3 departments, 8 people</small>
        </span>
        <span className="tag rev">To review</span>
        <span className="seg2" aria-hidden="true">
          <span>Work</span>
          <span className="on">
            Outputs <i>{shown}</i>
          </span>
        </span>
      </header>
      <div className="rs-body">
        <ul className="rs-files">
          {OUTPUTS.slice(0, shown).map((o, i) => (
            <li key={o.title} className={open && i === OPEN ? "on" : undefined}>
              {o.kind === "page" ? (
                <LayoutTemplate size={15} aria-hidden />
              ) : (
                <FileText size={15} aria-hidden />
              )}
              <span>
                <b>{o.title}</b>
                <small>
                  {o.by}, {o.kind === "page" ? "page" : "document"}
                </small>
              </span>
            </li>
          ))}
        </ul>
        <div className={`rs-view${open ? " on" : ""}`}>
          <div className="rs-vh">
            <span className="mono">break-even-calculator.html</span>
            <span className="seg">
              <b>Preview</b>
              <i>Code</i>
            </span>
          </div>
          {open ? <BreakEven /> : <div className="rs-wait" />}
        </div>
      </div>
      <footer className="rs-bar">
        <span>{shown} outputs from 3 departments</span>
        <span className="sbtn">
          <Eye size={14} aria-hidden />
          Send for review
        </span>
        <span className="sbtn pri">
          <Check size={14} aria-hidden />
          Mark done
        </span>
      </footer>
    </section>
  );
}

export function HeroShow() {
  const story = useStory(CHAPTERS, BEAT_MS);
  // Under reduced motion it holds on the floor until a step is picked.
  const [picked, setPicked] = useState(false);
  // The rooms at work on the floor, for the sidebar beside it.
  const [rooms, setRooms] = useState<RoomKey[]>(["fin"]);
  const stage = story.still && !picked ? FLOOR : story.ch;
  const jump = (to: number) => {
    setPicked(true);
    story.jump(to);
  };
  const waiting = stage === 1 && story.beat < APPROVED_AT ? 1 : 0;
  const chiefAt = stage === 0 ? story.beat >= PRESS_AT : stage === FLOOR || waiting === 0;
  const working = [
    ...BUSY,
    ...(chiefAt && stage !== RESULT ? ["Chief"] : []),
    ...(stage === FLOOR
      ? ROOMS.filter((room) => rooms.includes(room.key)).map((room) => room.name)
      : stage === 1 && waiting === 0
        ? ["Research"]
        : []),
  ];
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
      <div className="hwin">
        <AppSidebar page={PAGES[stage] ?? "Home"} waiting={waiting} working={working} />
        {/* Pointing at the floor or the result holds the step, so it can be tried. */}
        <div className="hstage" {...(stage >= FLOOR ? story.hover : {})}>
          <StillFloor paused={stage !== FLOOR} onWork={setRooms} key={story.round} />
          <div className={`hov${stage === FLOOR ? " gone" : ""}`} aria-hidden={stage === FLOOR}>
            {stage === 0 ? <Describe beat={story.beat} /> : null}
            {/* Kept while it fades, so the floor shows through the answered plan. */}
            {stage === 1 || stage === FLOOR ? (
              <Approve beat={stage === 1 ? story.beat : APPROVED_AT} />
            ) : null}
            {stage === RESULT ? <Result beat={story.beat} /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
