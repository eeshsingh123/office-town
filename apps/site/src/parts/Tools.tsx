import type { CSSProperties, ReactNode } from "react";
import { AGENTS } from "../data.ts";
import { Avatar, Tick } from "./SizeDiagrams.tsx";
import { Switch } from "./Switch.tsx";

// The everyday tools, one picture each: results that open in the app, @ tags, folders, shared
// files and templates. The drawn ones step through like the team-size pictures (enhance.ts).

function Tool({
  className,
  delay,
  title,
  text,
  children,
}: {
  className: string;
  delay: number;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div className={`card scard rv ${className}`} style={{ "--d": delay } as CSSProperties}>
      <div className="dg">{children}</div>
      <div className="txt">
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
    </div>
  );
}

const PRICES = [
  ["Sourdough", "$7"],
  ["Croissants", "$3.50"],
  ["Rye loaf", "$6"],
] as const;

// A page an agent made, with the viewer's own Preview and Code switch.
function ResultPage() {
  return (
    <div className="tl-page">
      <div className="tl-bar">
        <b>Launch page</b>
        <Switch name="tl-view" label="Show" options={["Preview", "Code"]} />
      </div>
      <div className="tl-views">
        <div className="tl-prev">
          <div className="pg-hero">
            <span>Sunrise Bakery</span>
            <b>Fresh bread, at your door by 9.</b>
            <em>Order now, $4 delivery</em>
          </div>
          <div className="pg-row">
            {PRICES.map(([name, price]) => (
              <span key={name}>
                {name}
                <small>{price}</small>
              </span>
            ))}
          </div>
        </div>
        <pre className="tl-code">
          {"<header>\n  <span>Sunrise Bakery</span>\n  <h1>Fresh bread, at your door by 9.</h1>\n"}
          <mark>{"  <a>Order now, $4 delivery</a>"}</mark>
          {"\n</header>\n<ul>\n"}
          {PRICES.map(([name, price]) => `  <li>${name} <b>${price}</b></li>\n`).join("")}
          {"</ul>"}
        </pre>
      </div>
    </div>
  );
}

// The @ list in a lead's message box: the people on that lead's team.
const TAGGED = ["r2", "r3"] as const;

function TagBox() {
  return (
    <div className="tl-tag">
      <p className="tl-msg">
        <span
          className="av2"
          style={{ "--c": AGENTS.r1?.colour } as CSSProperties}
          title={AGENTS.r1?.name}
        >
          M
        </span>
        <span>We compared five bakeries. Two of them deliver.</span>
      </p>
      <div className="tg-list">
        {TAGGED.map((id) => {
          const agent = AGENTS[id];
          return agent ? (
            <span className={id === "r3" ? "on" : undefined} key={id}>
              <span className="av2" style={{ "--c": agent.colour } as CSSProperties}>
                {agent.name[0]}
              </span>
              <b>{agent.name}</b>
            </span>
          ) : null;
        })}
      </div>
      <div className="tg-box">
        <p>
          Ask <mark>@Priya Shah</mark> to check two more bakeries.
        </p>
        <span className="sbtn pri">Send</span>
      </div>
    </div>
  );
}

const FOLDERS = [
  { x: 14, name: "Website", access: "Can edit", edit: true },
  { x: 116, name: "Photos", access: "Can edit", edit: true },
  { x: 218, name: "Accounts", access: "Read only", edit: false },
];

function Folders() {
  return (
    <svg
      className="dgm"
      data-ph="0 1 2 3 3"
      viewBox="0 0 320 190"
      role="img"
      aria-label="The Marketing team can edit the Website and Photos folders and only read Accounts"
    >
      <rect className="nd" x="96" y="6" width="128" height="36" rx="10" />
      <Avatar x={116} y={24} r={9} letter="G" colour={AGENTS.m1?.colour ?? ""} />
      <text className="t1" x="132" y="28">
        Marketing
      </text>
      {FOLDERS.map(({ x, name, access, edit }, i) => {
        const steps = [0, 1, 2, 3].filter((p) => p > i).join(" ");
        return (
          <g key={name}>
            <path
              className={`fl${edit ? "" : " bk"}`}
              data-fl={steps}
              d={`M160 42v14${x === 116 ? "" : `H${x + 44}`}v18`}
            />
            <path
              className={`tl-fold${edit ? "" : " ro"}`}
              d={`M${x} 84a8 8 0 0 1 8-8h22l8 9h42a8 8 0 0 1 8 8v34a8 8 0 0 1-8 8h-72a8 8 0 0 1-8-8z`}
            />
            <text className="t1" x={x + 44} y="115" textAnchor="middle">
              {name}
            </text>
            <g data-on={steps}>
              <rect
                className={edit ? "wk" : "ch"}
                x={x + 8}
                y="148"
                width="72"
                height="22"
                rx="11"
              />
              <text className={edit ? "wkt" : "t2"} x={x + 44} y="162.5" textAnchor="middle">
                {access}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

const READERS = ["f2", "m2", "r2"] as const;

function SharedFile() {
  return (
    <svg
      className="dgm"
      data-ph="0 1 2 3 3"
      viewBox="0 0 320 190"
      role="img"
      aria-label="One price list in the Library, read by an agent in Finance, one in Marketing and one in Research"
    >
      <path className="nd" d="M14 47a8 8 0 0 1 8-8h54l24 24v80a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8z" />
      <path className="ar" d="M76 39v24h24" />
      <text className="t1" x="26" y="86">
        Price list
      </text>
      <path className="ar" d="M26 102h60M26 114h60M26 126h38" />
      {READERS.map((id, i) => {
        const agent = AGENTS[id];
        const y = 12 + i * 60;
        const steps = [0, 1, 2, 3].filter((p) => p > i).join(" ");
        return agent ? (
          <g key={id}>
            <path
              className="fl"
              data-fl={steps}
              d={i === 1 ? "M100 95h42" : `M100 95h20V${y + 23}h22`}
            />
            <rect className="nd" x="142" y={y} width="166" height="46" rx="10" />
            <Avatar x={162} y={y + 23} r={10} letter={agent.name[0] ?? ""} colour={agent.colour} />
            <text className="t1" x="179" y={y + 20}>
              {agent.name}
            </text>
            <text className="t2" x="179" y={y + 34}>
              {agent.dept}
            </text>
            <g data-on={steps}>
              <Tick x={292} y={y + 23} on={steps} />
            </g>
          </g>
        ) : null;
      })}
    </svg>
  );
}

const SAVED = ["Role", "Model", "Instructions"];
const ROOMS = [
  { x: 14, name: "Research", crew: ["r1", "r2"] },
  { x: 168, name: "Marketing", crew: ["m1", "m2"] },
];

function Template() {
  return (
    <svg
      className="dgm"
      data-ph="0 1 2 3 3"
      viewBox="0 0 320 190"
      role="img"
      aria-label="A Fact checker template, with its role, model and instructions, added to Research and to Marketing"
    >
      <rect className="nd" x="50" y="6" width="220" height="64" rx="12" />
      <Avatar x={72} y={26} r={10} letter="F" colour="#3a6ea5" />
      <text className="t1" x="89" y="30">
        Fact checker
      </text>
      {SAVED.map((field, i) => (
        <g key={field}>
          <rect className="ch" x={62 + i * 66} y="44" width="62" height="18" rx="9" />
          <text className="tc" x={93 + i * 66} y="56" textAnchor="middle">
            {field}
          </text>
        </g>
      ))}
      {ROOMS.map(({ x, name, crew }, i) => {
        const steps = [0, 1, 2, 3].filter((p) => p > i).join(" ");
        return (
          <g key={name}>
            <path className="fl" data-fl={steps} d={`M160 70v14H${x + 69}v20`} />
            <rect className="fr" x={x} y="104" width="138" height="78" rx="12" />
            <text className="t1" x={x + 14} y="124">
              {name}
            </text>
            {crew.map((id, seat) => {
              const agent = AGENTS[id];
              return agent ? (
                <Avatar
                  key={id}
                  x={x + 28 + seat * 41}
                  y={152}
                  r={13}
                  letter={agent.name[0] ?? ""}
                  colour={agent.colour}
                />
              ) : null;
            })}
            <circle className="pend" cx={x + 110} cy="152" r="13" strokeDasharray="3 4" />
            <g data-on={steps}>
              <Avatar x={x + 110} y={152} r={13} letter="F" colour="#3a6ea5" />
            </g>
          </g>
        );
      })}
    </svg>
  );
}

export function Tools() {
  return (
    <div className="tools body">
      <Tool
        className="tl-4"
        delay={1}
        title="Open results in the app"
        text="Read a page, try it out, or switch to its code and change a line."
      >
        <ResultPage />
      </Tool>
      <Tool
        className="tl-2"
        delay={2}
        title="Ask one person"
        text="Type @ in a message to give someone on the team a part of the work."
      >
        <TagBox />
      </Tool>
      <Tool
        className="tl-2"
        delay={1}
        title="Choose a team's folders"
        text="Pick the folders it works in. Mark each one Can edit or Read only."
      >
        <Folders />
      </Tool>
      <Tool
        className="tl-2"
        delay={2}
        title="Share a file with your agents"
        text="Add a price list or brand guide once. The agents you pick can read it but not change it."
      >
        <SharedFile />
      </Tool>
      <Tool
        className="tl-2"
        delay={3}
        title="Reuse an agent"
        text="Save an agent as a template, then add it to any other team."
      >
        <Template />
      </Tool>
    </div>
  );
}
