import { MONO_LOGOS, PROVIDER_NAME, PROVIDERS } from "../data.ts";

// Where everything lives: a box for the visitor's computer, holding the app, its data folder and
// the providers' own tools. Lines leave the box only to the AI providers, the apps the visitor
// connects and GitHub Releases for update checks; the line towards us stops at a cross, as there
// is no server of ours. Drawn and stepped like the team-size pictures: one wide drawing and one
// tall one for phones, so the words stay readable.

// Inside the box, in its own coordinates (340 by 280).
function Inside() {
  return (
    <>
      <rect className="bound" width="340" height="280" rx="18" />
      <rect className="nd" x="14" y="-11" width="112" height="22" rx="7" />
      <path className="gl" d="M23-5h14v9H23zM27 7h6M30 4v3" />
      <text className="t1" x="43" y="4" style={{ fontSize: "10.5px" }}>
        Your computer
      </text>

      <rect className="nd" x="16" y="24" width="136" height="60" rx="10" />
      <path className="gl" d="M24 39h6l2 2h8v10H24z" />
      <text className="t1" x="47" y="50">
        Data folder
      </text>
      <text className="t2" x="24" y="72">
        Tasks, teams and files
      </text>

      <rect className="nd" x="188" y="24" width="136" height="60" rx="10" />
      <use href="#mark" x="196" y="36" width="18" height="18" />
      <text className="t1" x="221" y="50">
        Office Town
      </text>
      <text className="t2" x="196" y="72">
        The app
      </text>

      <path className="fl" data-fl="0 3" d="M188 50H152" />
      <path className="fl bk" data-fl="0 3" d="M152 58H188" />
      <path className="fl" data-fl="1 3" d="M256 84v32" />

      <rect className="fr" x="16" y="116" width="308" height="148" rx="12" />
      <text className="t1" x="28" y="138">
        Provider tools
      </text>
      <text className="t2" x="28" y="152">
        Each provider's own, run by the app
      </text>
      {PROVIDERS.map((p, i) => {
        const x = 23 + (i % 3) * 100;
        const y = 166 + Math.floor(i / 3) * 44;
        return (
          <g key={p.id}>
            <rect className="ch" x={x} y={y} width="94" height="36" rx="8" />
            <use
              href={`#${p.id}`}
              className={MONO_LOGOS.includes(p.id) ? "logo-mono" : undefined}
              x={x + 9}
              y={y + 11}
              width="14"
              height="14"
            />
            <text className="t3" x={x + 28} y={y + 21.5} style={{ fontSize: "9px" }}>
              {PROVIDER_NAME[p.id]}
            </text>
          </g>
        );
      })}
    </>
  );
}

function Out({
  x,
  y,
  w,
  title,
  text,
  off,
}: {
  x: number;
  y: number;
  w: number;
  title: string;
  text: string;
  off?: boolean;
}) {
  return (
    <>
      <rect className={`nd${off ? " off" : ""}`} x={x} y={y} width={w} height="46" rx="10" />
      <text className={off ? "t2 strong" : "t1"} x={x + 14} y={y + 20}>
        {title}
      </text>
      <text className="t2" x={x + 14} y={y + 34}>
        {text}
      </text>
    </>
  );
}

const Cross = ({ x, y }: { x: number; y: number }) => (
  <path className="cross" d={`M${x - 4} ${y - 4}l8 8m0-8-8 8`} />
);

const LABEL =
  "Your computer holds Office Town, its data folder and each provider's own tool. Lines leave it only to the AI providers on your plans, the apps you connect, and GitHub Releases for update checks. The line to our servers is crossed out: there are none.";

const US = { title: "Our servers", text: "There are none" };
const UPDATES = { title: "GitHub Releases", text: "Checks for app updates" };
const AI = { title: "AI providers", text: "Signed in with your plans" };
const APPS = { title: "Apps you connect", text: "Only the ones you turn on" };

function Wide() {
  return (
    <svg
      className="dgm dg-wide"
      data-ph="0 1 2 3 3"
      viewBox="0 0 560 330"
      role="img"
      aria-label={LABEL}
    >
      <g transform="translate(10 36)">
        <Inside />
      </g>
      <Out x={390} y={46} w={160} off {...US} />
      <path className="no" d="M334 70H372" />
      <Cross x={380} y={70} />
      <Out x={390} y={106} w={160} {...UPDATES} />
      <path className="fl" data-fl="3" d="M334 110C362 110 362 129 390 129" />
      <Out x={390} y={170} w={160} {...AI} />
      <path className="fl" data-fl="2 3" d="M334 189H390" />
      <path className="fl bk" data-fl="2 3" d="M390 197H334" />
      <Out x={390} y={248} w={160} {...APPS} />
      <path className="fl" data-fl="3" d="M334 267H390" />
      <path className="fl bk" data-fl="3" d="M390 275H334" />
    </svg>
  );
}

function Tall() {
  return (
    <svg
      className="dgm dg-tall"
      data-ph="0 1 2 3 3"
      viewBox="0 0 360 516"
      role="img"
      aria-label={LABEL}
    >
      <Out x={20} y={8} w={320} off {...US} />
      <path className="no" d="M266 108V68" />
      <Cross x={266} y={62} />
      <g transform="translate(10 84)">
        <Inside />
      </g>
      <path className="fl" data-fl="2 3" d="M94 348V400" />
      <path className="fl bk" data-fl="2 3" d="M102 400V348" />
      <Out x={20} y={400} w={155} {...AI} />
      <path className="fl" data-fl="3" d="M258 348V400" />
      <path className="fl bk" data-fl="3" d="M266 400V348" />
      <Out x={185} y={400} w={155} {...APPS} />
      <path className="fl" data-fl="3" d="M334 138H352V486H340" />
      <Out x={20} y={463} w={320} {...UPDATES} />
    </svg>
  );
}

export function LocalDiagram() {
  return (
    <div className="dg local-dg">
      <Wide />
      <Tall />
    </div>
  );
}
