import { LoaderCircle, Sparkles, Undo2 } from "lucide-react";
import type { CSSProperties } from "react";
import type { ProviderId } from "../data.ts";
import { Logo } from "../parts/icons.tsx";
import { type Chapter, Chapters, ReplayButton, useStory } from "./story.tsx";

// The department builder, as the app draws it: a team described in plain words and improved,
// drafted step by step, looked over, then seated in the Office. Steps, labels and buttons are the
// app's own; nothing here runs a model.

const BEAT_MS = 420;
const HOLD_MS = 2200;

const CHAPTERS: Chapter[] = [
  {
    icon: "note",
    title: "Describe the team",
    text: "Plain words are enough. Improve adds what's missing.",
    beats: 11,
  },
  {
    icon: "steps",
    title: "Watch it draft",
    text: "Each step shows as it's done. Stop keeps the last finished version.",
    beats: 11,
  },
  {
    icon: "check",
    title: "Check who is on it",
    text: "Everyone gets a name, a role and a model. Change any of them before you save.",
    beats: 7,
  },
  {
    icon: "rooms",
    title: "It joins the Office",
    text: "The lead sits above the team. People who share a role sit together.",
    beats: 7,
  },
];

const ASK =
  "A support team for my online shop. Two people answer customer emails, one checks refunds";
const WORDS = ASK.split(" ");
const IMPROVED =
  "A support team for my online shop. The lead plans the work. Two people answer customer emails within a day, one checks refund requests against the policy, and one writes help articles from common questions.";
const ADDED = ["who leads", "a reply time", "a help writer"];
// Beats of the first chapter: the words arrive, Improve is pressed, its suggestion is used.
const TYPED_AT = Math.ceil(WORDS.length / 3);
const IMPROVE_AT = TYPED_AT + 1;
const SUGGEST_AT = IMPROVE_AT + 2;
const USE_AT = SUGGEST_AT + 3;

const STEPS = [
  "Understand the goal",
  "Group the team",
  "Choose roles",
  "Set models",
  "Write instructions",
];
const PAST = [
  "Understood the goal",
  "Grouped the team",
  "Chose roles",
  "Set models",
  "Wrote instructions",
];
const NOW = [
  "Understanding the goal",
  "Grouping the team",
  "Choosing roles",
  "Setting models",
  "Writing instructions",
];

interface Person {
  name: string;
  role: string;
  colour: string;
  provider: ProviderId;
  model: string;
  effort: string;
  free?: true;
  does: string;
}

const PEOPLE: Person[] = [
  {
    name: "Emma Wilson",
    role: "Lead",
    colour: "#3a6ea5",
    provider: "claude",
    model: "Sonnet 5.5",
    effort: "High",
    does: "Plans the work and checks replies",
  },
  {
    name: "James Rivera",
    role: "Email replier",
    colour: "#b5602b",
    provider: "opencode",
    model: "DeepSeek V4.1 Flash Free",
    effort: "Low",
    free: true,
    does: "Answers customer emails",
  },
  {
    name: "Lucy Bennett",
    role: "Email replier",
    colour: "#2f7565",
    provider: "opencode",
    model: "DeepSeek V4.1 Flash Free",
    effort: "Low",
    free: true,
    does: "Answers customer emails",
  },
  {
    name: "Noah Hughes",
    role: "Refund checker",
    colour: "#6553ae",
    provider: "claude",
    model: "Haiku 5.5",
    effort: "Medium",
    does: "Checks refunds against the policy",
  },
  {
    name: "Chloe Mitchell",
    role: "Help writer",
    colour: "#a2456e",
    provider: "codex",
    model: "Default",
    effort: "Default",
    does: "Writes help articles",
  },
];

const RAIL = ["Describe", "Team", "Workspaces", "Rules and permissions", "Review"];

function Rail({ at }: { at: number }) {
  return (
    <ol className="bd-rail" aria-hidden="true">
      {RAIL.map((step, i) => (
        <li key={step} className={i === at ? "on" : i < at ? "past" : undefined}>
          <b>{i + 1}</b>
          {step}
        </li>
      ))}
    </ol>
  );
}

function Describe({ beat }: { beat: number }) {
  const used = beat >= USE_AT;
  const typed = used ? IMPROVED : WORDS.slice(0, Math.min(WORDS.length, (beat + 1) * 3)).join(" ");
  const suggesting = beat >= SUGGEST_AT && !used;
  return (
    <>
      <header className="bd-head">
        <h4>Describe the team you need</h4>
        <p>Say who leads, who else is on the team and what each person does.</p>
      </header>
      <div className={`cmp bd-cmp${used ? "" : " focus"}`}>
        <p className="cmp-text">
          {typed}
          {beat < TYPED_AT ? <i className="caret" /> : null}
        </p>
        <div className="cmp-bar">
          <span className="cmp-chips">
            <span className="cmp-chip">
              <Logo id="claude" />
              Sonnet 5.5
            </span>
          </span>
          <span className="bd-ends">
            {used ? (
              <span className="sbtn ghost">
                <Undo2 size={14} aria-hidden />
                Undo
              </span>
            ) : null}
            <span
              className={`sbtn ghost${beat >= IMPROVE_AT && beat < SUGGEST_AT ? " press" : ""}`}
            >
              {beat >= IMPROVE_AT && beat < SUGGEST_AT ? (
                <LoaderCircle size={14} className="spin-i" aria-hidden />
              ) : (
                <Sparkles size={14} aria-hidden />
              )}
              Improve
            </span>
            <span className="sbtn pri">
              <Sparkles size={14} aria-hidden />
              Draft team
            </span>
          </span>
        </div>
      </div>
      {suggesting ? (
        <section className="bd-sug" aria-label="Suggested text">
          <header>
            <b>Suggestion</b>
            <small>Improved in 6s</small>
          </header>
          <p className="bd-added">Added: {ADDED.join(", ")}.</p>
          <p>{IMPROVED}</p>
          <footer>
            <span className={`sbtn pri${beat >= USE_AT - 1 ? " press" : ""}`}>Use it</span>
            <span className="sbtn">Keep mine</span>
          </footer>
        </section>
      ) : null}
    </>
  );
}

function Drafting({ beat }: { beat: number }) {
  // Two beats a step; the last beat holds with every step done.
  const at = Math.min(STEPS.length, Math.floor(beat / 2));
  const done = at >= STEPS.length;
  return (
    <>
      <header className="bd-head">
        <h4>Describe the team you need</h4>
        <p>Say who leads, who else is on the team and what each person does.</p>
      </header>
      <div className="cmp bd-cmp">
        <p className="cmp-text bd-short">{IMPROVED}</p>
      </div>
      <section className="bd-prog" aria-label="Drafting your team">
        <div className="bd-ph">
          <span>
            {done ? null : <LoaderCircle size={15} className="spin-i" aria-hidden />}
            {done ? "Drafted your team" : "Drafting your team"}
            <small>{Math.min(14, 2 + beat)}s</small>
          </span>
          {done ? null : <span className="sbtn">Stop</span>}
        </div>
        <ol className="bd-steps">
          {STEPS.map((step, i) => (
            <li key={step} data-state={i < at ? "done" : i === at ? "now" : "todo"}>
              <span className="bd-ic">
                {i < at ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12l5 5 9-10" />
                  </svg>
                ) : i === at ? (
                  <LoaderCircle size={14} className="spin-i" aria-hidden />
                ) : null}
              </span>
              <span className={i === at ? "shimmer" : undefined}>
                {i < at ? PAST[i] : i === at ? NOW[i] : step}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function Team({ beat }: { beat: number }) {
  const shown = Math.min(PEOPLE.length, beat + 1);
  return (
    <>
      <header className="bd-head">
        <h4>Who is on the team</h4>
        <p>The lead splits each task among the people below.</p>
      </header>
      <div className="bd-list">
        <div className="bd-cols" aria-hidden="true">
          <span>Person</span>
          <span>Model</span>
          <span>Effort</span>
        </div>
        {PEOPLE.slice(0, shown).map((p) => (
          <div className="bd-row" key={p.name}>
            <span className="bd-who">
              <span className="av2" style={{ "--c": p.colour } as CSSProperties}>
                {p.name[0]}
              </span>
              <span>
                <b>{p.name}</b>
                <span className="bd-rl">
                  <span className="rchip" style={{ "--c": p.colour } as CSSProperties}>
                    {p.role}
                  </span>
                  <small>{p.does}</small>
                </span>
              </span>
            </span>
            <span className="bd-model">
              <Logo id={p.provider} />
              <span>{p.model}</span>
              {p.free ? <span className="tag ok">Free</span> : null}
            </span>
            <span className="bd-eff">{p.effort}</span>
          </div>
        ))}
      </div>
    </>
  );
}

// The new room on the floor: the lead on top, the two email repliers on one rug, then the rest.
function Seated({ beat }: { beat: number }) {
  const shown = Math.min(PEOPLE.length, beat + 1);
  const desk = (p: Person | undefined, i: number) =>
    p === undefined ? null : (
      <span className={`pod${i < shown ? "" : " gone"}`} key={p.name}>
        <span className="av2" style={{ "--c": p.colour } as CSSProperties}>
          {p.name[0]}
          <i className="bd" />
        </span>
        <span className="plate">
          <b>{p.name}</b>
          <span className="rchip" style={{ "--c": p.colour } as CSSProperties}>
            {p.role}
          </span>
          <span className="pst">
            Idle
            <span className="zz" aria-hidden="true">
              <span>z</span>
              <span>z</span>
            </span>
          </span>
        </span>
      </span>
    );
  return (
    <div className="bd-floor">
      <div className="room bd-room">
        <div className="sign">
          <b>Support</b>
        </div>
        <p className="sub">No task yet</p>
        <div className="pods">{desk(PEOPLE[0], 0)}</div>
        <div className="bd-team">
          <div className="bd-rug">
            <span className="bd-rugl">Email replier (2)</span>
            <div className="pods">
              {desk(PEOPLE[1], 1)}
              {desk(PEOPLE[2], 2)}
            </div>
          </div>
          <div className="pods">
            {desk(PEOPLE[3], 3)}
            {desk(PEOPLE[4], 4)}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BuilderShow() {
  const story = useStory(CHAPTERS, BEAT_MS, true, HOLD_MS);
  const { ch, beat } = story;
  const office = ch === 3;
  return (
    <div className="isl">
      <div className="art show" ref={story.root} {...story.hover}>
        <section
          className={`bld${office ? " office" : ""}`}
          aria-label="A replay of the department builder"
        >
          {office ? (
            <div className="bd-obar" aria-hidden="true">
              <b>Office</b>
              <span>Support joined, 5 people</span>
            </div>
          ) : (
            <Rail at={ch === 2 ? 1 : 0} />
          )}
          <div className="bd-body" key={ch}>
            {ch === 0 ? <Describe beat={beat} /> : null}
            {ch === 1 ? <Drafting beat={beat} /> : null}
            {ch === 2 ? <Team beat={beat} /> : null}
            {office ? <Seated beat={beat} /> : null}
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
