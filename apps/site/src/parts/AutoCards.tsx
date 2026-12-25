import type { CSSProperties, ReactNode } from "react";
import { Spin, Tick } from "./SizeDiagrams.tsx";
import { Switch } from "./Switch.tsx";

// Three things to know about automations, each with its own small picture: how much a run asks,
// what a quiet run sends, and what happens to a run missed while the app was closed.

const BASE = import.meta.env.BASE_URL;

function Card({
  delay,
  title,
  text,
  children,
}: {
  delay: number;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div className="card scard rv" style={{ "--d": delay } as CSSProperties}>
      <div className="dg ac-pic">{children}</div>
      <div className="txt">
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
    </div>
  );
}

const DECISIONS = ["Approve the plan?", "Which price list should I use?"];

function AskOrAuto() {
  return (
    <div className="ac-ask">
      <Switch name="ac-mode" label="How much a run asks" options={["Ask me", "Auto"]} />
      {DECISIONS.map((decision) => (
        <div className="ac-row" key={decision}>
          <span>{decision}</span>
          <span className="tag att if-0">Waits for you</span>
          <span className="tag ok if-1">Decided</span>
        </div>
      ))}
    </div>
  );
}

const NIGHTS = [
  ["Mon", "All tests pass"],
  ["Tue", "All tests pass"],
  ["Wed", "2 tests failed"],
  ["Thu", "All tests pass"],
] as const;

function QuietRuns() {
  return (
    <div className="ac-runs">
      <b>Nightly test check</b>
      {NIGHTS.map(([day, found]) => (
        <div className={`ac-row${day === "Wed" ? " hit" : ""}`} key={day}>
          <small>{day}</small>
          <span>{found}</span>
          {day === "Wed" ? (
            <span className="ac-sent">
              <img src={`${BASE}logos/slack.svg`} alt="" width="14" height="14" />
              Sent to Slack
            </span>
          ) : (
            <small>Nothing sent</small>
          )}
        </div>
      ))}
    </div>
  );
}

function CatchUp() {
  return (
    <svg
      className="dgm"
      data-ph="0 1 2 3 3"
      viewBox="0 0 320 178"
      role="img"
      aria-label="A run is due at 8:00 while the app is closed. You open the app at 9:20 and the run starts."
    >
      <rect className="nd off" x="14" y="66" width="168" height="44" rx="12" />
      <text className="t2" x="98" y="92" textAnchor="middle">
        App closed
      </text>
      <rect className="hl" x="182" y="66" width="124" height="44" rx="12" />
      <text className="t1" x="244" y="92" textAnchor="middle">
        App open
      </text>

      <path className="ar" d="M70 50v16" />
      <circle className="pend" cx="70" cy="40" r="6" />
      <text className="t1" x="84" y="37">
        8:00 AM
      </text>
      <text className="t2" x="84" y="50">
        Run is due
      </text>

      <path className="ar" d="M182 50v16" />
      <text className="t1" x="182" y="30" textAnchor="middle">
        9:20 AM
      </text>
      <text className="t2" x="182" y="43" textAnchor="middle">
        You open it
      </text>

      <path className="fl" data-fl="1 2" d="M70 110v36h72" />
      <g data-on="2 3">
        <rect className="nd" x="144" y="128" width="162" height="36" rx="10" />
        <Spin x={162} y={146} on="2" r={5} />
        <Tick x={162} y={146} on="3" />
        <text
          className="t1"
          x="176"
          y="150"
          data-tx="||Morning brief starts|Morning brief is ready"
        >
          Morning brief is ready
        </text>
      </g>
    </svg>
  );
}

export function AutoCards() {
  return (
    <div className="sizes ac">
      <Card
        delay={1}
        title="Choose how much it asks"
        text="Get plans and questions in Needs you, or let each run decide. Permissions apply either way."
      >
        <AskOrAuto />
      </Card>
      <Card
        delay={2}
        title="No message when nothing is new"
        text="You hear about the runs that found something, failed or need your answer."
      >
        <QuietRuns />
      </Card>
      <Card
        delay={3}
        title="Missed runs start later"
        text="Automations run while Office Town is open. Open it within 12 hours and a missed run still starts."
      >
        <CatchUp />
      </Card>
    </div>
  );
}
