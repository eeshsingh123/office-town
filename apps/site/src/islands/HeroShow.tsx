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

function Describe({ beat }: { beat: number }) {
  const words = Math.max(0, Math.min(WORDS.length, beat - LEAD + 1));
  const typed = WORDS.slice(0, words).join(" ");
  const pressed = beat >= PRESS_AT;
  return (
    <div className="hs-home">
      <p className="hs-title">Good morning</p>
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
      <p className="cmp-below">You approve the plan before any work starts.</p>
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
