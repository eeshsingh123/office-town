import type { CSSProperties, ReactNode } from "react";
import { type Chapter, Chapters, ReplayButton, useStory } from "./story.tsx";

// Needs you, as the app draws it, during the Sunrise Bakery run: the chief's plan waits for a yes,
// goes back with a note, warns about folders, and a lead asks before stopping one of its agents.
// Cards, labels and buttons are the app's own; nothing here runs a model.

// Each line comes in quickly; the finished step stays up long enough to read.
const BEAT_MS = 750;
const HOLD_MS = 2200;

const CHAPTERS: Chapter[] = [
  {
    icon: "check",
    title: "Approve the plan",
    text: "Work starts only after you say yes.",
    beats: 4,
  },
  {
    icon: "note",
    title: "Send it back with a note",
    text: "The team plans again from what you wrote.",
    beats: 5,
  },
  {
    icon: "shield",
    title: "Set what each department may do",
    text: "Ask first, or carry on. Anything beyond that waits for you.",
    beats: 4,
  },
  {
    icon: "stop",
    title: "Stopping an agent asks you",
    text: "No agent cuts off another without your yes.",
    beats: 4,
  },
];

const TEAM = { res: "var(--t-res)", fin: "var(--t-fin)", mkt: "var(--t-mkt)" } as const;
type Team = keyof typeof TEAM;
const NAME: Record<Team, string> = { res: "Research", fin: "Finance", mkt: "Marketing" };
const LEVEL: Record<Team, string> = { res: "Manual", fin: "Auto", mkt: "Auto" };

const PIECES: { team: Team; text: string; after?: string }[] = [
  { team: "res", text: "Size up demand and delivery costs nearby" },
  { team: "fin", text: "Price delivery, with two options for you", after: "Research" },
  { team: "mkt", text: "Build the launch from the option you pick", after: "Finance" },
];
const NOTE = "Two delivery zones only, not three.";

const TICK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

function Btn({
  kind,
  on,
  children,
}: {
  kind?: "pri" | undefined;
  on?: boolean;
  children: ReactNode;
}) {
  return <span className={`sbtn${kind ? ` ${kind}` : ""}${on ? " press" : ""}`}>{children}</span>;
}

function Team({ team }: { team: Team }) {
  return (
    <span className="ny-team" style={{ "--t": TEAM[team] } as CSSProperties}>
      {NAME[team]}
    </span>
  );
}

export function Plan({
  changed,
  note,
  levels,
  press,
}: {
  changed?: boolean;
  note?: string;
  levels?: boolean;
  press?: "approve" | "back" | undefined;
}) {
  return (
    <article className="ny-card ny-in">
      <div className="ny-ch">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="9" y="3" width="6" height="5" rx="1" />
          <rect x="3" y="16" width="6" height="5" rx="1" />
          <rect x="15" y="16" width="6" height="5" rx="1" />
          <path d="M12 8v4M6 16v-4h12v4" />
        </svg>
        {changed ? "Changed plan from" : "Plan from"} @chief · Sunrise Bakery online delivery launch
      </div>
      <div className="ny-cb">
        <p className="ny-q">
          "Research first, then Finance prices it with two options for you to choose, then Marketing
          builds the launch from the option you pick."
        </p>
        <ol className="ny-rows">
          {PIECES.map((p, i) => (
            <li key={p.team} className={changed && p.team === "fin" ? "chg" : ""}>
              <span className="ny-n">{i + 1}</span>
              <Team team={p.team} />
              <span className="ny-t">
                {changed && p.team === "fin" ? "Price delivery for two zones" : p.text}
              </span>
              {changed && p.team === "fin" ? (
                <span className="tag">Changed</span>
              ) : levels ? (
                <span className={`tag ${p.team === "res" ? "mute" : "ok"}`}>{LEVEL[p.team]}</span>
              ) : p.after ? (
                <small>after {p.after}</small>
              ) : null}
            </li>
          ))}
        </ol>
        {levels ? (
          <div className="ny-warn">
            <b>Could change another team's folder</b>
            <span>
              Finance doesn't ask first. It cannot edit Research's folder directly, but its commands
              could still change it.
            </span>
          </div>
        ) : null}
        {note === undefined ? null : (
          <div className="ny-note">
            <span>Note for the chief (optional)</span>
            <span className={`ny-field${note ? " typed" : ""}`}>
              {note || "For example: leave QA out, Web team tests it"}
              {note && note !== NOTE ? <i className="caret" /> : null}
            </span>
          </div>
        )}
        <span className="sp-btns">
          <Btn kind="pri" on={press === "approve"}>
            Approve
          </Btn>
          <Btn>Edit</Btn>
          <Btn on={press === "back"}>Send back</Btn>
          <Btn>Decline</Btn>
        </span>
      </div>
    </article>
  );
}

function Ask({
  who,
  title,
  detail,
  options,
  press,
}: {
  who: string;
  title: string;
  detail?: string;
  options: string[];
  press: boolean;
}) {
  return (
    <article className="ny-card ny-in">
      <div className="ny-ch ask">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" />
          <path d="M8.5 12l2.5 2.5 4.5-5" />
        </svg>
        Needs your approval · {who}
      </div>
      <div className="ny-cb">
        <b className="ny-at">{title}</b>
        {detail ? <code className="ny-code">{detail}</code> : null}
        <span className="sp-btns">
          {options.map((o, i) => (
            <Btn key={o} kind={i === 0 ? "pri" : undefined} on={press && i === 0}>
              {o}
            </Btn>
          ))}
        </span>
      </div>
    </article>
  );
}

export function Answered({
  text,
  result,
  working,
}: {
  text: string;
  result: string;
  working?: string;
}) {
  return (
    <div className="ny-done ny-in">
      <span className="ny-dl">
        {TICK}
        {text}
        <span className="tag ok">{result}</span>
      </span>
      {working ? (
        <span className="ny-go">
          <i className="spin" />
          {working}
        </span>
      ) : null}
    </div>
  );
}

export function NeedsYouShow() {
  const story = useStory(CHAPTERS, BEAT_MS, true, HOLD_MS);
  const { ch, beat } = story;
  let body: ReactNode;
  let kind: "PLAN" | "ASK" = "PLAN";
  let row = "Plan with 3 parts";
  let from = "@chief";
  let waiting = 1;
  if (ch === 0) {
    if (beat < 3) body = <Plan note="" press={beat === 2 ? "approve" : undefined} />;
    else {
      waiting = 0;
      body = (
        <Answered
          text="Plan with 3 parts"
          result="Approved"
          working="Research is working · Finance and Marketing wait their turn"
        />
      );
    }
  } else if (ch === 1) {
    const typed = beat === 0 ? "" : beat === 1 ? NOTE.slice(0, 18) : NOTE;
    if (beat < 4) body = <Plan note={typed} press={beat === 3 ? "back" : undefined} />;
    else body = <Plan changed note="" />;
    if (beat === 4) row = "Changed plan with 3 parts";
  } else if (ch === 2) {
    if (beat < 2) body = <Plan levels />;
    else {
      kind = "ASK";
      row = "Edit delivery-notes.md";
      from = "@ezra-5343 · Research";
      body = (
        <Ask
          who="@ezra-5343 · Research · Manual"
          title="Edit delivery-notes.md"
          detail="research/delivery-notes.md"
          options={["Allow once", "Always allow", "Reject"]}
          press={beat === 3}
        />
      );
    }
  } else {
    kind = "ASK";
    row = "Stop @jem-4885";
    from = "@ivo-4022 · Research";
    if (beat < 3)
      body = (
        <Ask
          who="@ivo-4022 · Lead · Research"
          title="Stop @jem-4885, asked by @ivo-4022. The competitor list is done."
          options={["Stop them", "Let them work"]}
          press={beat === 2}
        />
      );
    else {
      waiting = 0;
      body = <Answered text="Stop @jem-4885, asked by @ivo-4022" result="Allowed" />;
    }
  }
  return (
    <div className="isl">
      <div className="art show" ref={story.root} {...story.hover}>
        <NeedsYouPage waiting={waiting} kind={kind} row={row} from={from} turn={ch}>
          {body}
        </NeedsYouPage>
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
        amber
      />
    </div>
  );
}

// The page itself: its tabs, the task's group and the one request in it, then the open card.
export function NeedsYouPage({
  waiting,
  kind,
  row,
  from,
  turn,
  className,
  children,
}: {
  waiting: number;
  kind: "PLAN" | "ASK";
  row: string;
  from: string;
  // Changes when the story moves on, so the row and the card arrive again.
  turn: number;
  className?: string;
  children: ReactNode;
}) {
  const tab = kind === "PLAN" ? 1 : 3;
  return (
    <section
      className={`nyv${className ? ` ${className}` : ""}`}
      aria-label="A replay of the Needs you page"
    >
      <div className="ny-top">
        <b>Needs you</b>
        {waiting ? <span className="ny-cnt">{waiting}</span> : null}
        <span className="ny-tabs" aria-hidden="true">
          {["All", "Plans and teams", "Questions", "Approvals"].map((t, i) => (
            <span key={t} className={i === tab ? "on" : ""}>
              {t}
            </span>
          ))}
        </span>
      </div>
      <div className="ny-grp">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
        <span>
          <b>Sunrise Bakery online delivery launch</b>
          <small>No department · No workspace · Claude Code</small>
        </span>
        <small className="ny-old">{waiting ? "1 request · Oldest 7m" : "Nothing waiting"}</small>
      </div>
      {waiting ? (
        <div className="ny-row" key={`${turn}-${row}`}>
          <span className={`ny-kind${kind === "ASK" ? " ask" : ""}`}>{kind}</span>
          <span className="ny-rt">{row}</span>
          <small>{from}</small>
        </div>
      ) : null}
      <div className="ny-body" key={`${turn}-${waiting}-${row}`}>
        {children}
      </div>
    </section>
  );
}
