import { Bug, PenLine, ScanSearch, Telescope } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { READY_TEAMS } from "../data.ts";
import { Ic } from "./icons.tsx";

// The three team sizes, drawn like the README's How it works pictures and replayed a step at a
// time (enhance.ts). All three share one grid so they line up side by side: the "You" row sits
// centred at x 85 to 235, y 8 to 60, the team starts at y 88 and everything ends at y 282. The
// task goes down at x 130 and the result comes back up at x 190.
// data-on lists the steps a part shows in, data-fl the steps a line flows in, data-tx swaps text.
// The HTML holds the last step, so the picture is whole with JavaScript off.

const GREY = "#736d64";

export function Avatar({
  x,
  y,
  r,
  letter,
  colour,
  square,
}: {
  x: number;
  y: number;
  r: number;
  letter: string;
  colour: string;
  square?: boolean;
}) {
  return (
    <g style={{ "--c": colour } as CSSProperties}>
      {square ? (
        <rect className="avc" x={x - r} y={y - r} width={r * 2} height={r * 2} rx={r / 2} />
      ) : (
        <circle className="avc" cx={x} cy={y} r={r} />
      )}
      <text className="avt" x={x} y={y + 3.5} style={r < 8 ? { fontSize: "8.5px" } : undefined}>
        {letter}
      </text>
    </g>
  );
}

function You({ text, swap }: { text: string; swap?: string }) {
  return (
    <>
      <rect className="nd" x="85" y="8" width="150" height="52" rx="10" />
      <Avatar x={103} y={25} r={9} letter="Y" colour={GREY} />
      <text className="t1" x="118" y="29">
        You
      </text>
      <text className="t3" x="95" y="49" data-tx={swap}>
        {text}
      </text>
    </>
  );
}

// A provider chip, from `left` or ending at `right`.
export function Chip({
  left,
  right,
  y,
  logo,
  mono,
  text,
  model,
}: {
  left?: number;
  right?: number;
  y: number;
  logo: string;
  mono?: boolean;
  text: string;
  model: string;
}) {
  // Sized to its text, at the chip's 9px type.
  const w = Math.round(34 + (text.length + 3 + model.length) * 4.5);
  const x = left ?? (right ?? 0) - w;
  return (
    <>
      <rect className="ch" x={x} y={y} width={w} height="20" rx="10" />
      <use
        href={`#${logo}`}
        className={mono ? "logo-mono" : undefined}
        x={x + 8}
        y={y + 5}
        width="10"
        height="10"
      />
      <text className="tc" x={x + 22} y={y + 13.5}>
        {text} · <tspan>{model}</tspan>
      </text>
    </>
  );
}

export const Spin = ({ x, y, on, r = 4.5 }: { x: number; y: number; on: string; r?: number }) => (
  <circle className="sp" data-on={on} cx={x} cy={y} r={r} />
);
export const Tick = ({ x, y, on }: { x: number; y: number; on: string }) => (
  <path className="ok" data-on={on} d={`M${x - 4} ${y}l2.5 2.5 4.5-5`} />
);

function Assistant() {
  const rows = [
    { y: 176, text: "Read the three reports" },
    { y: 206, text: "Pull out the key figures" },
    { y: 236, text: "Write the summary" },
  ];
  return (
    <svg
      className="dgm"
      data-ph="0 1 2 3 3"
      viewBox="0 0 320 290"
      role="img"
      aria-label="You give a task to one assistant; it works through its steps and shows each one"
    >
      <You text="Summarise three reports" />
      <path className="fl" data-fl="0" d="M130 60v28" />
      <path className="fl bk" data-fl="3" d="M190 88V60" />
      <g data-on="3">
        <rect className="dn" x="200" y="65" width="80" height="18" rx="9" />
        <text className="dnt" x="210" y="77.5">
          Summary ready
        </text>
      </g>
      <rect className="nd" x="8" y="88" width="304" height="194" rx="12" />
      <Avatar x={30} y={112} r={10} letter="A" colour="#a8664e" />
      <text className="t1" x="47" y="110">
        Ava
      </text>
      <text className="t2" x="47" y="123">
        Assistant
      </text>
      <g data-on="0 1 2">
        <rect className="wk" x="236" y="102" width="64" height="20" rx="10" />
        <circle className="sp" cx="249" cy="112" r="4.5" />
        <text className="wkt" x="258" y="115.5">
          Working
        </text>
      </g>
      <g data-on="3">
        <rect className="dn" x="248" y="102" width="52" height="20" rx="10" />
        <path className="ok" d="M257 112l2.5 2.5 4.5-5" />
        <text className="dnt" x="268" y="115.5">
          Done
        </text>
      </g>
      <Chip left={20} y={134} logo="claude" text="Claude Code" model="Sonnet 5.5" />
      <path className="ar" d="M20 164h280" />
      {rows.map((row, i) => {
        const cy = row.y + 13;
        const after = [0, 1, 2, 3].filter((p) => p > i).join(" ");
        const before = [0, 1, 2, 3].filter((p) => p < i).join(" ");
        return (
          <g key={row.text}>
            <rect
              className="hl"
              data-on={String(i)}
              x="16"
              y={row.y}
              width="288"
              height="26"
              rx="8"
            />
            {before === "" ? null : (
              <circle className="pend" data-on={before} cx="32" cy={cy} r="5" />
            )}
            <Spin x={32} y={cy} on={String(i)} r={5} />
            <path className="ok" data-on={after} d={`M27 ${cy}l3 3 6-6`} />
            <text className="t3" x="46" y={cy + 3.5}>
              {row.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Worker({
  x,
  name,
  job,
  colour,
  logo,
  mono,
  provider,
  model,
  status,
  spin,
  done,
}: {
  x: number;
  name: string;
  job: string;
  colour: string;
  logo: string;
  mono?: boolean;
  provider: string;
  model: string;
  status: string;
  spin: string;
  done: string;
}) {
  return (
    <g transform={`translate(${x} 172)`}>
      <rect className="nd" width="88" height="98" rx="10" />
      <Avatar x={16} y={18} r={9} letter={name[0] ?? ""} colour={colour} />
      <text className="t1" x="30" y="17" style={{ fontSize: "10.5px" }}>
        {name}
      </text>
      <text className="t2" x="30" y="28" style={{ fontSize: "9px" }}>
        {job}
      </text>
      <Spin x={76} y={17} on={spin} />
      <Tick x={76} y={17} on={done} />
      <text className="t2" x="10" y="50" style={{ fontSize: "9.5px" }} data-tx={status}>
        {status.split("|").at(-1)}
      </text>
      <rect className="ch" x="6" y="60" width="76" height="30" rx="8" />
      <use
        href={`#${logo}`}
        className={mono ? "logo-mono" : undefined}
        x="12"
        y="65"
        width="8"
        height="8"
      />
      <text className="tc" x="23" y="72">
        {provider}
      </text>
      <text className="tc" x="12" y="84">
        <tspan>{model}</tspan>
      </text>
    </g>
  );
}

function Department() {
  return (
    <svg
      className="dgm"
      data-ph="0 1 2 3 4 4"
      viewBox="0 0 320 290"
      role="img"
      aria-label="You give a task to a department; its lead splits it among workers on different providers and checks what comes back"
    >
      <You text="Write the launch page" />
      <path className="fl" data-fl="0" d="M130 60v28" />
      <path className="fl bk" data-fl="4" d="M190 88V60" />
      <g data-on="4">
        <rect className="dn" x="200" y="65" width="96" height="18" rx="9" />
        <text className="dnt" x="210" y="77.5">
          Launch page ready
        </text>
      </g>
      <rect className="fr" x="8" y="88" width="304" height="194" rx="14" />
      <rect className="nd" x="20" y="78" width="80" height="20" rx="7" />
      <rect x="28" y="84" width="8" height="8" rx="2.5" fill="var(--t-mkt)" />
      <text className="t1" x="41" y="92" style={{ fontSize: "10.5px" }}>
        Marketing
      </text>
      <rect className="nd" x="20" y="108" width="280" height="44" rx="10" />
      <Avatar x={40} y={130} r={10} letter="N" colour="#76649c" />
      <text className="t1" x="57" y="126">
        Nia{" "}
        <tspan className="t2" style={{ fontWeight: 400 }}>
          Lead
        </tspan>
      </text>
      <text
        className="t2"
        x="57"
        y="140"
        data-tx="Splitting the work|Waiting · 0 of 3 back|1 of 3 back|Checking the work|Done · sent to you"
      >
        Done · sent to you
      </text>
      <Chip right={292} y={120} logo="claude" text="Claude Code" model="Opus 5.5" />
      <path className="fl" data-fl="1" d="M160 152v10H64v10" />
      <path className="fl" data-fl="1" d="M160 152v20" />
      <path className="fl" data-fl="1" d="M160 152v10h96v10" />
      <path className="fl bk" data-fl="3" d="M64 172v-10h96v-10" />
      <path className="fl bk" data-fl="3" d="M160 172v-20" />
      <path className="fl bk" data-fl="2" d="M256 172v-10h-96v-10" />
      <Worker
        x={20}
        name="Kai"
        job="Writer"
        colour="#4b6488"
        logo="claude"
        provider="Claude Code"
        model="Haiku 5.5"
        status="Idle|Writing copy|Writing copy|Done|Done"
        spin="1 2"
        done="3 4"
      />
      <Worker
        x={116}
        name="Wren"
        job="Builder"
        colour="#5f8159"
        logo="codex"
        mono
        provider="Codex"
        model="GPT-6-Luna"
        status="Idle|Coding the page|Coding the page|Done|Done"
        spin="1 2"
        done="3 4"
      />
      <Worker
        x={212}
        name="Otis"
        job="Researcher"
        colour="#a8664e"
        logo="opencode"
        mono
        provider="OpenCode"
        model="GLM-5.3-Flash"
        status="Idle|Finding prices|Done|Done|Done"
        spin="1"
        done="2 3 4"
      />
    </svg>
  );
}

function Dept({
  x,
  name,
  tint,
  tagWidth,
  lead,
  people,
  status,
  spin,
  done,
}: {
  x: number;
  name: string;
  tint: string;
  tagWidth: number;
  lead: [string, string, string];
  people: [string, string, string][];
  status: string;
  spin: string;
  done: string;
}) {
  const logo = (id: string, lx: number, ly: number) => (
    <use
      href={`#${id}`}
      className={id === "claude" ? undefined : "logo-mono"}
      x={lx}
      y={ly}
      width="10"
      height="10"
    />
  );
  return (
    <g transform={`translate(${x} 160)`}>
      <rect className="fr" width="96" height="122" rx="12" />
      <rect className="nd" x="8" y="-9" width={tagWidth} height="18" rx="6" />
      <rect x="14" y="-3.5" width="7" height="7" rx="2" fill={`var(--t-${tint})`} />
      <text className="t1" x="25" y="3.5" style={{ fontSize: "9.5px" }}>
        {name}
      </text>
      <Avatar x={20} y={30} r={9} letter={lead[0][0] ?? ""} colour={lead[1]} />
      <text className="t1" x="34" y="29" style={{ fontSize: "10.5px" }}>
        {lead[0]}
      </text>
      <text className="t2" x="34" y="40" style={{ fontSize: "9px" }}>
        Lead
      </text>
      {logo(lead[2], 76, 24)}
      {people.map(([who, colour, provider], i) => {
        const cy = 58 + i * 22;
        return (
          <g key={who}>
            <Avatar x={20} y={cy} r={7.5} letter={who[0] ?? ""} colour={colour} />
            <text className="t3" x="33" y={cy + 3.5} style={{ fontSize: "10px" }}>
              {who}
            </text>
            {logo(provider, 76, cy - 5)}
          </g>
        );
      })}
      <path className="ar" d="M10 94h76" />
      <text className="t2" x="10" y="111" style={{ fontSize: "9.5px" }} data-tx={status}>
        {status.split("|").at(-1)}
      </text>
      <Spin x={81} y={108} on={spin} />
      <Tick x={81} y={108} on={done} />
    </g>
  );
}

function Chief() {
  return (
    <svg
      className="dgm"
      data-ph="0 1 2 3 4 5 5"
      viewBox="0 0 320 290"
      role="img"
      aria-label="A chief plans a big task; the plan waits in Needs you until you approve it; then each part goes to a department"
    >
      <You
        text="Put our bakery online"
        swap="Put our bakery online|Put our bakery online|Put our bakery online|Put our bakery online|Put our bakery online|Results are in Feed"
      />
      {/* The plan lands with you: Needs you covers the You box while it waits. */}
      <g data-on="1 2" transform="translate(-83 0)">
        <rect className="nd" x="168" y="8" width="150" height="52" rx="10" />
        <rect className="ny" x="168" y="8" width="150" height="52" rx="10" />
        <path
          d="M178 21l1.5-4h7l1.5 4v4h-10z M178 21h3l.6 1.2h2.8l.6-1.2h3"
          fill="none"
          stroke="var(--att)"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <text className="nyt" x="193" y="24.5">
          Needs you
        </text>
        <text className="t1" x="178" y="47" style={{ fontSize: "10.5px" }}>
          Ada's plan
        </text>
        <g data-on="1">
          <rect className="nyb" x="266" y="36" width="44" height="16" rx="8" />
          <text className="nybt" x="288" y="47">
            Approve
          </text>
        </g>
        <g data-on="2">
          <rect className="dn" x="258" y="36" width="52" height="16" rx="8" />
          <text className="dnt" x="284" y="47" style={{ textAnchor: "middle" }}>
            Approved
          </text>
        </g>
      </g>
      <path className="fl" data-fl="0" d="M130 60v28" />
      {/* Drawn only while the plan goes up, so no loose line stays behind. */}
      <path className="fl am" data-on="1" d="M160 88V60" />
      <path className="fl bk" data-fl="5" d="M190 88V60" />
      <rect className="nd" x="8" y="88" width="304" height="44" rx="10" />
      <Avatar x={30} y={110} r={10} letter="A" colour="#4b6488" square />
      <text className="t1" x="47" y="106">
        Ada{" "}
        <tspan className="t2" style={{ fontWeight: 400 }}>
          Chief
        </tspan>
      </text>
      <text
        className="t2"
        x="47"
        y="121"
        data-tx="Planning the parts|Proposes a plan|Sharing it out · 3 parts|1 of 3 departments done|2 of 3 departments done|3 of 3 departments done"
      >
        3 of 3 departments done
      </text>
      <Chip right={300} y={100} logo="claude" text="Claude Code" model="Opus 5.5" />
      <path className="fl" data-fl="2" d="M160 132v14H56v14" />
      <path className="fl" data-fl="2" d="M160 132v28" />
      <path className="fl" data-fl="2" d="M160 132v14h104v14" />
      <Dept
        x={8}
        name="Research"
        tint="res"
        tagWidth={66}
        lead={["Milo", "#5f8159", "opencode"]}
        people={[
          ["Fay", "#a8664e", "claude"],
          ["Gus", "#76649c", "opencode"],
        ]}
        status="No task yet|No task yet|Working|Done|Done|Done"
        spin="2"
        done="3 4 5"
      />
      <Dept
        x={112}
        name="Finance"
        tint="fin"
        tagWidth={60}
        lead={["Cleo", "#a8664e", "codex"]}
        people={[
          ["Hana", "#4b6488", "opencode"],
          ["Ivo", "#5f8159", "claude"],
        ]}
        status="No task yet|No task yet|Working|Working|Done|Done"
        spin="2 3"
        done="4 5"
      />
      <Dept
        x={216}
        name="Marketing"
        tint="mkt"
        tagWidth={72}
        lead={["Nia", "#76649c", "claude"]}
        people={[
          ["Kai", "#4b6488", "claude"],
          ["Wren", "#5f8159", "codex"],
        ]}
        status="No task yet|No task yet|Working|Working|Working|Done"
        spin="2 3 4"
        done="5"
      />
    </svg>
  );
}

function SizeCard({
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
      <div className="dg">{children}</div>
      <div className="txt">
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
    </div>
  );
}

export function SizeDiagrams() {
  return (
    <div className="sizes body">
      <SizeCard
        delay={1}
        title="Just an assistant"
        text="One agent does a quick job while you watch each step."
      >
        <Assistant />
      </SizeCard>
      <SizeCard
        delay={2}
        title="A department"
        text="A lead shares out the work, checks what comes back and hands you the result."
      >
        <Department />
      </SizeCard>
      <SizeCard
        delay={3}
        title="A chief with departments"
        text="For big jobs, a chief plans the task. Once you approve, each part goes to the right department."
      >
        <Chief />
      </SizeCard>
    </div>
  );
}

// The app's ready-made teams as cards: who is on each, which roles get your best model, and
// what you get back.
const READY_ICONS: Record<string, ReactNode> = {
  telescope: <Telescope size={18} strokeWidth={1.8} />,
  pen: <PenLine size={18} strokeWidth={1.8} />,
  scan: <ScanSearch size={18} strokeWidth={1.8} />,
  bug: <Bug size={18} strokeWidth={1.8} />,
};

export function ReadyTeams() {
  return (
    <div className="ready rv">
      <div className="ready-h">
        <h3>Or start from a ready-made team</h3>
        <p>One click sets up the roles, models and instructions. Change anything after.</p>
      </div>
      <div className="rts">
        {READY_TEAMS.map((team) => (
          <div
            className="card rt"
            key={team.name}
            style={{ "--team": team.colour } as CSSProperties}
          >
            <div className="rt-top">
              <span className="rt-tile">{READY_ICONS[team.icon]}</span>
              <b>{team.name}</b>
            </div>
            <p className="rt-does">{team.does}</p>
            <ul className="crew" aria-label="Who is on it">
              {team.crew.map(([role, count, power]) => (
                <li key={role}>
                  <span className="cv">{role[0]}</span>
                  <span className="cr">
                    {role}
                    {count > 1 ? <em> ×{count}</em> : null}
                  </span>
                  <span className={`pw ${power}`}>
                    {power === "strong" ? "Best model" : "Light model"}
                  </span>
                </li>
              ))}
            </ul>
            <div className="rt-get">
              <span>You get</span>
              {team.youGet}
            </div>
            {/* Always there, so every card's parts line up across the row. */}
            {"project" in team ? (
              <span className="rt-needs">
                <Ic name="folder" />
                Asks for your project folder
              </span>
            ) : (
              <span aria-hidden="true" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
