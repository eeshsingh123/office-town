import { type CSSProperties, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { PLAN_LOGO, PLAN_NAME, type Plan, TEAMS, type TeamTint } from "../data.ts";
import { Logo } from "../parts/icons.tsx";

// The four showcase teams: who was on each, what they ran on and who paid, with what they made
// beside it. A result opens as the team left it, in a sandboxed frame with no access to this page.

const TINT: Record<TeamTint, string> = {
  res: "#5f8159",
  fin: "#76649c",
  mkt: "#a8664e",
  chf: "#4b6488",
};
const BASE = import.meta.env.BASE_URL;

export function TeamTabs() {
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState<{ src: string; name: string } | null>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const team = TEAMS[at] ?? TEAMS[0];
  if (!team) return null;

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = (at + (e.key === "ArrowRight" ? 1 : -1) + TEAMS.length) % TEAMS.length;
    setAt(next);
    tabs.current[next]?.focus();
  };

  const plans = new Map<Plan, number>();
  for (const group of team.groups)
    for (const m of group.members) plans.set(m.plan, (plans.get(m.plan) ?? 0) + 1);
  const people = team.groups.reduce((n, g) => n + g.members.length, 0);
  const { result } = team;

  return (
    <>
      <div className="bhead">
        <div className="head">
          <span className="kick">
            <b>03</b>Mixed teams
          </span>
          <h2>The right model for each job.</h2>
          <p className="lede">
            Each agent gets its own provider, model and effort. These four teams ran our showcase,
            and this is what they made.
          </p>
        </div>
        <div className="tabs" role="tablist" aria-label="Showcase teams" onKeyDown={onKey}>
          {TEAMS.map((t, i) => (
            <button
              key={t.tab}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              role="tab"
              type="button"
              id={`team-tab-${i}`}
              aria-selected={i === at}
              aria-controls="team-panel"
              tabIndex={i === at ? 0 : -1}
              onClick={() => setAt(i)}
            >
              {t.tab}
            </button>
          ))}
        </div>
      </div>
      <p className="ask2">
        <b>{team.task}.</b> {team.ask}
      </p>
      <div
        className="tpanel"
        id="team-panel"
        role="tabpanel"
        aria-labelledby={`team-tab-${at}`}
        key={at}
      >
        <div className="card tcard swap">
          {team.groups.map((group) => (
            <div key={group.name}>
              <div className="gh" style={{ "--t": `var(--t-${group.tint})` } as CSSProperties}>
                <i />
                {group.name}
              </div>
              {group.members.map((m) => (
                <div className="mem" key={m.role + m.model}>
                  <span className="av2" style={{ "--c": TINT[m.tint] } as CSSProperties}>
                    {m.role[0]}
                  </span>
                  <span>
                    <span className="r">{m.role}</span>
                    <span className="m">
                      <Logo id={PLAN_LOGO[m.plan]} />
                      <span className="mono">{m.model}</span>
                    </span>
                    {people <= 5 && m.job ? <span className="j">{m.job}</span> : null}
                  </span>
                  <span className="tag mute">{m.effort}</span>
                </div>
              ))}
            </div>
          ))}
          <div className="pays">
            {[...plans].map(([plan, n]) => (
              <span key={plan}>
                <Logo id={PLAN_LOGO[plan]} />
                {PLAN_NAME[plan]}{" "}
                <em>
                  · {n} agent{n > 1 ? "s" : ""}
                </em>
              </span>
            ))}
          </div>
        </div>
        <div className="card rcard swap">
          <div className={`shot${result.narrow ? " narrow" : ""}`}>
            <img
              className="lt"
              src={`${BASE}img/${result.img}-light.webp`}
              width={result.width}
              height={result.height}
              alt={`${result.name}, as the team made it`}
              loading="lazy"
            />
            <img
              className="dk"
              src={`${BASE}img/${result.img}-dark.webp`}
              width={result.width}
              height={result.height}
              alt=""
              loading="lazy"
            />
          </div>
          <div className="rfoot">
            <span>
              <b>{result.name}</b>
              <small>{result.by}</small>
            </span>
            {result.open ? (
              <button
                className="btn ghost sm"
                type="button"
                onClick={() => result.open && setOpen({ src: result.open.src, name: result.name })}
              >
                {result.open.label}
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {open ? <ResultDialog src={open.src} name={open.name} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function ResultDialog({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={dialog} className="result" aria-label={name} onClose={onClose}>
      <div className="result-h">
        <span>
          <b>{name}</b>
          <small>Made by the agents in our showcase, unedited</small>
        </span>
        <button className="ap-x" type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <iframe title={name} src={`${BASE}${src}`} sandbox="allow-scripts" />
    </dialog>
  );
}
