import { type CSSProperties, type KeyboardEvent, useRef, useState } from "react";
import {
  type Member,
  PLAN_LOGO,
  PLAN_NAME,
  type Plan,
  type ShowcaseTeam,
  TEAMS,
  type TeamTint,
} from "../data.ts";
import { Logo } from "../parts/icons.tsx";
import { LIVE_RESULTS } from "./TeamResults.tsx";

// The four showcase teams. Pick one by what it made; the team is drawn as the app sets it up (a
// chief over departments, or a lead over its agents), each agent with its provider, model and
// effort, then who paid for whom, and a working copy of what they made.

const TINT: Record<TeamTint, string> = {
  res: "#5f8159",
  fin: "#76649c",
  mkt: "#a8664e",
  chf: "#4b6488",
};
// Each plan's share of the team, in the site's team colours.
const PLAN_TINT: Record<Plan, string> = {
  claude: "var(--t-mkt)",
  go: "var(--t-chf)",
  free: "var(--t-res)",
  chatgpt: "var(--t-fin)",
};
const BASE = import.meta.env.BASE_URL;

function Pic({ img, alt }: { img: string; alt: string }) {
  return (
    <>
      <img className="lt" src={`${BASE}img/${img}-light.webp`} alt={alt} loading="lazy" />
      <img className="dk" src={`${BASE}img/${img}-dark.webp`} alt="" loading="lazy" />
    </>
  );
}

function plansOf(team: ShowcaseTeam): [Plan, number][] {
  const plans = new Map<Plan, number>();
  for (const group of team.groups)
    for (const m of group.members) plans.set(m.plan, (plans.get(m.plan) ?? 0) + 1);
  return [...plans];
}
const peopleOf = (team: ShowcaseTeam) => team.groups.reduce((n, g) => n + g.members.length, 0);
const providersOf = (team: ShowcaseTeam) =>
  new Set(team.groups.flatMap((g) => g.members.map((m) => PLAN_LOGO[m.plan])));

function Agent({ m, i, jobs, lead }: { m: Member; i: number; jobs: boolean; lead?: boolean }) {
  return (
    <div className={`tm${lead ? " lead" : ""}`} style={{ "--i": i } as CSSProperties}>
      <span className="av2" style={{ "--c": TINT[m.tint] } as CSSProperties}>
        {m.role[0]}
      </span>
      <span className="tm-role">
        <b>{m.role}</b>
        <span className="tm-eff">{m.effort}</span>
      </span>
      <span className="tm-model">
        <Logo id={PLAN_LOGO[m.plan]} />
        {m.model}
      </span>
      {jobs && m.job ? <small className="tm-job">{m.job}</small> : null}
    </div>
  );
}

// A chief over departments, or one department: its lead on top and its agents under it.
function Org({ team }: { team: ShowcaseTeam }) {
  const chief = team.groups.find((g) => g.name === "Chief");
  const jobs = peopleOf(team) <= 5;
  let i = 0;
  if (chief) {
    const head = chief.members[0];
    const rooms = team.groups.filter((g) => g !== chief);
    return (
      <div className="torg multi">
        {head ? (
          <div className="tchief">
            <Agent m={head} i={i++} jobs={false} lead />
          </div>
        ) : null}
        <div className="trooms" style={{ "--n": rooms.length } as CSSProperties}>
          {rooms.map((room) => (
            <div
              className="troom"
              key={room.name}
              style={{ "--t": `var(--t-${room.tint})` } as CSSProperties}
            >
              <span className="troom-h">
                <i />
                {room.name}
                <small>{room.members.length} agents</small>
              </span>
              {room.members.map((m) => (
                <Agent key={m.role + m.model} m={m} i={i++} jobs={false} />
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }
  const room = team.groups[0];
  if (!room) return null;
  const [lead, ...rest] = room.members;
  return (
    <div className="torg one">
      <div className="troom" style={{ "--t": `var(--t-${room.tint})` } as CSSProperties}>
        <span className="troom-h">
          <i />
          {room.name}
          <small>{room.members.length} agents</small>
        </span>
        {lead ? <Agent m={lead} i={i++} jobs={jobs} lead /> : null}
        <div className="tm-grid">
          {rest.map((m) => (
            <Agent key={m.role + m.model + m.effort} m={m} i={i++} jobs={jobs} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Pays({ team }: { team: ShowcaseTeam }) {
  const plans = plansOf(team);
  const people = peopleOf(team);
  return (
    <div className="tpay">
      <span className="tlabel">Who pays</span>
      <div className="tpay-bar" role="img" aria-label="Agents per plan">
        {plans.map(([plan, n], i) => (
          <i
            key={plan}
            style={
              { flex: n, "--c": PLAN_TINT[plan], "--i": i } as CSSProperties & {
                flex: number;
              }
            }
            title={`${PLAN_NAME[plan]}: ${n} of ${people}`}
          />
        ))}
      </div>
      <div className="tpay-key">
        {plans.map(([plan, n]) => (
          <span key={plan}>
            <i style={{ "--c": PLAN_TINT[plan] } as CSSProperties} />
            <Logo id={PLAN_LOGO[plan]} />
            {PLAN_NAME[plan]}
            <em>
              {n} agent{n > 1 ? "s" : ""}
            </em>
          </span>
        ))}
      </div>
    </div>
  );
}

export function TeamTabs() {
  const [at, setAt] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const team = TEAMS[at] ?? TEAMS[0];
  if (!team) return null;

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = (at + (e.key === "ArrowRight" ? 1 : -1) + TEAMS.length) % TEAMS.length;
    setAt(next);
    tabs.current[next]?.focus();
  };
  const { result } = team;
  const Live = LIVE_RESULTS[result.img];

  return (
    <>
      <div className="head">
        <span className="kick">
          <b>05</b>Mixed teams
        </span>
        <h2>The right model for each job.</h2>
        <p className="lede">
          Each agent gets its own provider, model and effort. These four teams ran our showcase.
          Pick one to see who was on it and what they made.
        </p>
      </div>

      <div className="tpick body" role="tablist" aria-label="Showcase teams" onKeyDown={onKey}>
        {TEAMS.map((t, i) => (
          <button
            key={t.tab}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            role="tab"
            type="button"
            className="tpk"
            id={`team-tab-${i}`}
            aria-selected={i === at}
            aria-controls="team-panel"
            tabIndex={i === at ? 0 : -1}
            onClick={() => setAt(i)}
          >
            <span className={`tpk-img${t.result.narrow ? " narrow" : ""}`}>
              <Pic img={t.result.img} alt="" />
            </span>
            <span className="tpk-t">
              <b>{t.tab}</b>
              <small>
                {peopleOf(t)} agents · {providersOf(t).size}{" "}
                {providersOf(t).size === 1 ? "provider" : "providers"}
              </small>
            </span>
            <span className="tpk-logos" aria-hidden="true">
              {[...providersOf(t)].map((p) => (
                <Logo key={p} id={p} />
              ))}
            </span>
          </button>
        ))}
      </div>

      <div
        className="tview"
        id="team-panel"
        role="tabpanel"
        aria-labelledby={`team-tab-${at}`}
        key={at}
      >
        <div className="card tteam">
          <div className="tbrief">
            <span className="tlabel">The task</span>
            <p>
              <b>{team.task}.</b> {team.ask}
            </p>
          </div>
          <Org team={team} />
          <Pays team={team} />
        </div>
        <div className="card tres">
          <div className="tres-bar" aria-hidden="true">
            <i />
            <i />
            <i />
            <span>{result.name}</span>
          </div>
          <div className="tres-live">{Live ? <Live /> : null}</div>
          <div className="tres-foot">
            <b>{result.name}</b>
            <small>{result.by}</small>
          </div>
        </div>
      </div>
    </>
  );
}
