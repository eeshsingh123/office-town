import {
  AGENTS,
  type FloorAgent,
  PLAN_NAME,
  type Plan,
  PROVIDER_NAME,
  PROVIDERS,
} from "../data.ts";
import { Logo } from "./icons.tsx";
import { Avatar, Chip, Spin, Tick } from "./SizeDiagrams.tsx";

// Works with: every provider as one compact row of logos, then the Research team from the bakery
// run as a small picture of a mixed team: a lead on Claude Code handing parts to two workers on
// OpenCode, one of them on a free model. Drawn and stepped like the team-size pictures.

export function ProviderRow() {
  return (
    <ul className="plogos" aria-label="Providers">
      {PROVIDERS.map((p) => (
        <li key={p.id}>
          <a href={p.url} title={`${PROVIDER_NAME[p.id]} by ${p.by}`}>
            <Logo id={p.id} />
            <b>{PROVIDER_NAME[p.id]}</b>
            {p.free ? <span className="tag ok">Free</span> : null}
          </a>
        </li>
      ))}
    </ul>
  );
}

const LEAD = AGENTS.r1;
const WORKERS = [
  {
    agent: AGENTS.r2,
    plan: "go" as Plan,
    x: 20,
    status: "Idle|Working|Working|Found 6 sources on delivery",
  },
  {
    agent: AGENTS.r3,
    plan: "free" as Plan,
    x: 185,
    status: "Idle|Working|Listed 5 bakeries nearby",
  },
];

function Worker({
  x,
  plan,
  status,
  spin,
  done,
  agent,
}: {
  x: number;
  plan: Plan;
  status: string;
  spin: string;
  done: string;
  agent: FloorAgent | undefined;
}) {
  if (!agent) return null;
  return (
    <g transform={`translate(${x} 128)`}>
      <rect className="nd" width="155" height="110" rx="10" />
      <Avatar
        x={18}
        y={20}
        r={9}
        letter={agent.handle[0]?.toUpperCase() ?? ""}
        colour={agent.colour}
      />
      <text className="t1" x="33" y="18" style={{ fontSize: "10.5px" }}>
        {agent.role}
      </text>
      <text className="t2" x="33" y="30" style={{ fontSize: "9px" }}>
        @{agent.handle}
      </text>
      <Spin x={16} y={51} on={spin} r={4} />
      <Tick x={16} y={51} on={done} />
      <text className="t3" x="26" y="54" style={{ fontSize: "9px" }} data-tx={status}>
        {status.split("|").at(-1)}
      </text>
      <rect className="ch" x="8" y="64" width="139" height="36" rx="8" />
      <use href="#opencode" className="logo-mono" x="15" y="71" width="8" height="8" />
      <text className="tc" x="27" y="78">
        {PROVIDER_NAME[agent.provider]} ·{" "}
        <tspan className={plan === "free" ? "free" : undefined}>{PLAN_NAME[plan]}</tspan>
      </text>
      <text className="tc" x="15" y="92">
        <tspan>{agent.model}</tspan>
      </text>
    </g>
  );
}

export function CrewDiagram() {
  if (!LEAD) return null;
  const [market, scout] = WORKERS;
  return (
    <svg
      className="dgm"
      data-ph="0 1 2 3 3"
      viewBox="0 0 360 250"
      role="img"
      aria-label="A lead on Claude Code, on your Claude plan, splits the research between two workers on OpenCode: one on OpenCode Go, one on a free model. Each sends its part back."
    >
      <rect className="fr" x="8" y="20" width="344" height="226" rx="14" />
      <rect className="nd" x="20" y="10" width="74" height="20" rx="7" />
      <rect x="28" y="16" width="8" height="8" rx="2.5" fill="var(--t-res)" />
      <text className="t1" x="41" y="24" style={{ fontSize: "10.5px" }}>
        Research
      </text>
      <rect className="nd" x="20" y="40" width="320" height="52" rx="10" />
      <Avatar x={40} y={66} r={10} letter="I" colour={LEAD.colour} />
      <text className="t1" x="57" y="62">
        @{LEAD.handle}{" "}
        <tspan className="t2" style={{ fontWeight: 400 }}>
          Lead
        </tspan>
      </text>
      <text
        className="t2"
        x="57"
        y="77"
        data-tx="Splitting the work|Waiting · 0 of 2 back|Waiting · 1 of 2 back|Wrote research-findings.md"
      >
        Wrote research-findings.md
      </text>
      <Chip right={330} y={47} logo="claude" text="Claude Code" model={LEAD.model} />
      <text className="t2 end" x="330" y="83" style={{ fontSize: "9px" }}>
        {PLAN_NAME.claude}
      </text>
      <path className="fl" data-fl="0" d="M180 92v18H98v18" />
      <path className="fl" data-fl="0" d="M180 92v18h82v18" />
      <path className="fl bk" data-fl="3" d="M98 128v-18h82V92" />
      <path className="fl bk" data-fl="2" d="M262 128v-18h-82V92" />
      {market ? <Worker {...market} spin="1 2" done="3" /> : null}
      {scout ? <Worker {...scout} spin="1" done="2 3" /> : null}
    </svg>
  );
}
