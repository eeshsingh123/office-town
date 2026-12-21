import { type CSSProperties, useState } from "react";
import { AGENTS, PROVIDER_NAME } from "../data.ts";
import { Logo } from "../parts/icons.tsx";
import { type Chapter, Chapters, ReplayButton, useStory } from "./story.tsx";

// The bakery run seen by provider: the one job in the middle, each provider's agents on a side.
// Every step lights up whoever worked on it, the lead first and then its workers. The minutes are
// the run's own (6 December 2026).

const BEAT_MS = 900;
const HOLD_MS = 2400;

const CHAPTERS: Chapter[] = [
  {
    icon: "steps",
    title: "Plan",
    text: "The chief splits it in three. You approve.",
    beats: 2,
  },
  {
    icon: "doc",
    title: "Research",
    text: "One lead shares it between two workers.",
    beats: 3,
  },
  {
    icon: "gauge",
    title: "Price",
    text: "Two options come back. You pick one.",
    beats: 3,
  },
  {
    icon: "window",
    title: "Launch",
    text: "One writes, one builds the page.",
    beats: 3,
  },
];

const PARTS = [
  { lead: "chief", crew: [], done: "Plan approved", minute: 10 },
  { lead: "r1", crew: ["r2", "r3"], done: "Costs researched", minute: 20 },
  { lead: "f1", crew: ["f2"], done: "Delivery priced", minute: 26 },
  { lead: "m1", crew: ["m2", "m3"], done: "Launch page built", minute: 59 },
];
const LEADS = PARTS.map((part) => part.lead);
const CREW = PARTS.flatMap((part) => part.crew);

// The lines are drawn in rows of ten, five rows high, and stretched to the space between.
const ROWS = Math.max(LEADS.length, CREW.length);
const rowAt = (i: number, count: number) => (i + 0.5 + (ROWS - count) / 2) * 10;

const TICK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

function Crew({
  ids,
  on,
  look,
  right,
}: {
  ids: string[];
  on: Set<string>;
  look: (id: string | undefined) => void;
  right?: boolean;
}) {
  const lines = (
    <svg
      className="oj-lines"
      viewBox={`0 0 100 ${ROWS * 10}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {ids.map((id, i) => {
        const y = rowAt(i, ids.length);
        const mid = ROWS * 5;
        return (
          <path
            key={id}
            className={on.has(id) ? "on" : undefined}
            d={
              right
                ? `M100 ${y}C45 ${y} 55 ${mid} 0 ${mid}`
                : `M0 ${y}C55 ${y} 45 ${mid} 100 ${mid}`
            }
          />
        );
      })}
    </svg>
  );
  return (
    <>
      {right ? lines : null}
      <ul className={`oj-crew${right ? " right" : ""}`}>
        {ids.map((id) => {
          const agent = AGENTS[id];
          if (!agent) return null;
          const role = agent.chief ? "" : `${agent.role}, `;
          return (
            <li key={id} className={on.has(id) ? "on" : undefined}>
              <button
                type="button"
                aria-label={`${agent.name}, ${role}${agent.model}`}
                onPointerEnter={() => look(id)}
                onPointerLeave={() => look(undefined)}
                onFocus={() => look(id)}
                onBlur={() => look(undefined)}
              >
                <span
                  className={`av2${agent.chief ? " sqr" : ""}`}
                  style={{ "--c": agent.colour } as CSSProperties}
                >
                  {agent.name[0]}
                </span>
              </button>
              <span className="oj-name">{agent.name}</span>
            </li>
          );
        })}
      </ul>
      {right ? null : lines}
    </>
  );
}

export function OneJob() {
  const story = useStory(CHAPTERS, BEAT_MS, true, HOLD_MS);
  const { ch } = story;
  const last = (CHAPTERS[ch]?.beats ?? 1) - 1;
  // Under reduced motion no beat follows the first, so a step shows how it ended.
  const beat = story.still ? last : story.beat;
  // Whoever the visitor points at, or else the lead of the step that is playing.
  const [looking, setLooking] = useState<string>();
  const part = PARTS[ch];
  // The lead starts, its workers join it, and the last beat ticks the part off.
  const ticked = beat === last;
  const on = new Set(part ? [part.lead, ...(beat > 0 ? part.crew : [])] : []);
  const minute = (ticked ? part : PARTS[ch - 1])?.minute;
  const shown = AGENTS[looking ?? part?.lead ?? "chief"];
  const finished = ticked && ch === PARTS.length - 1;

  return (
    <div className="isl">
      <div className="art show oj" ref={story.root} {...story.hover}>
        <h3>One job, nine agents, two providers.</h3>
        <div className="oj-ps">
          <span>
            <Logo id="claude" />
            {PROVIDER_NAME.claude}
          </span>
          <span>
            <Logo id="opencode" />
            {PROVIDER_NAME.opencode}
          </span>
        </div>
        <div className="oj-row">
          <Crew ids={LEADS} on={on} look={setLooking} />
          <div className="oj-job">
            <b>Put a bakery online</b>
            <ul>
              {PARTS.map(({ done }, i) => {
                const state = i < ch || (i === ch && ticked) ? "ok" : i === ch ? "now" : "";
                return (
                  <li key={done} className={state}>
                    {state === "ok" ? TICK : <i className={state === "now" ? "spin" : "later"} />}
                    {done}
                  </li>
                );
              })}
            </ul>
            <span className={`tag${finished ? " ok" : ""}`}>
              {finished ? `Done in ${minute} min` : minute ? `${minute} min in` : "Just started"}
            </span>
          </div>
          <Crew ids={CREW} on={on} look={setLooking} right />
        </div>
        {shown ? (
          <p className="oj-who">
            <b>{shown.name}</b>
            {shown.chief ? null : <span>{shown.role}</span>}
            <span className="oj-model">
              <Logo id={shown.provider} />
              {shown.model}
            </span>
          </p>
        ) : null}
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
