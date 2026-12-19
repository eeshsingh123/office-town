import { Check, RotateCcw, X } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { KYOTO_DAYS, KYOTO_TOTAL_JPY, KYOTO_TOTAL_USD, QUIZ, QUIZ_COUNT } from "../results.ts";

// Working copies of what the showcase teams made, small enough to live in the page: the analyst's
// break-even model, the studio's boat game with its own drawings, the trip page's days and costs,
// and the first questions of the kit's quiz. Numbers, rules and text come from their output.

const BASE = import.meta.env.BASE_URL;

/* ---------- Bakery: the break-even calculator ---------- */

// The analyst's model, with its defaults. Four inputs are on sliders here; the rest keep the
// values the calculator starts with.
const FIXED = {
  gm: 61,
  pkg: 1.5,
  card: 3.3,
  ins: 0.75,
  hmin: 5,
  hrate: 20,
  admin: 3,
  soft: 0,
  cannib: 20,
};
interface Inputs {
  aov: number;
  del: number;
  vol: number;
  feeB: number;
}
const SLIDERS: { k: keyof Inputs; n: string; min: number; max: number; step: number; u: string }[] =
  [
    { k: "aov", n: "Average order", min: 25, max: 65, step: 1, u: "$" },
    { k: "del", n: "Delivery cost per drop", min: 6, max: 18, step: 0.5, u: "$" },
    { k: "feeB", n: "Delivery fee (option B)", min: 0, max: 8, step: 0.25, u: "$" },
    { k: "vol", n: "Delivered orders a week", min: 1, max: 40, step: 1, u: "" },
  ];

function perOrder(p: Inputs, fee: number) {
  const f = FIXED;
  const gp = (p.aov * f.gm) / 100;
  const card = (f.card / 100) * (p.aov + fee) + 0.3;
  const hand = (f.hmin / 60) * f.hrate;
  const delivered = gp + fee - card - p.del - f.pkg - hand - f.ins;
  const pickup = gp - ((f.card / 100) * p.aov + 0.3) - 1 - hand;
  const each = delivered - (f.cannib / 100) * pickup;
  const weekly = (f.soft * 12) / 52 + f.admin * f.hrate;
  return { each, weekly };
}
const profit = (p: Inputs, fee: number, vol: number) => {
  const { each, weekly } = perOrder(p, fee);
  return vol * each - weekly;
};
const money = (x: number) => `${x < 0 ? "−" : ""}$${Math.abs(x).toFixed(0)}`;

function BreakEven() {
  const [p, setP] = useState<Inputs>({ aov: 40, del: 11, vol: 10, feeB: 4 });
  const options = [
    { id: "A", name: "Free delivery", fee: 0, colour: "var(--t-fin)" },
    { id: "B", name: `$${p.feeB.toFixed(2)} fee`, fee: p.feeB, colour: "var(--t-res)" },
  ];
  // The chart: weekly profit for 0 to 40 orders, both options, with the chosen volume marked.
  const W = 300;
  const H = 128;
  const all = options.flatMap((o) => [profit(p, o.fee, 0), profit(p, o.fee, 40)]);
  const top = Math.max(40, ...all);
  const low = Math.min(-40, ...all);
  const x = (v: number) => (v / 40) * W;
  const y = (v: number) => 8 + ((top - v) / (top - low)) * (H - 16);
  return (
    <div className="rv-be">
      <div className="be-in">
        {SLIDERS.map((s) => (
          <label key={s.k} className="be-s">
            <span>
              {s.n}
              <b>
                {s.u}
                {s.step < 1 ? p[s.k].toFixed(2) : p[s.k]}
              </b>
            </span>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={p[s.k]}
              onChange={(e) => setP({ ...p, [s.k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <div className="be-out">
        {options.map((o) => {
          const { each, weekly } = perOrder(p, o.fee);
          const week = profit(p, o.fee, p.vol);
          const even = each > 0 ? Math.ceil(weekly / each) : null;
          return (
            <div key={o.id} className="be-o" style={{ "--c": o.colour } as CSSProperties}>
              <span className="be-oh">
                <i />
                Option {o.id} · {o.name}
              </span>
              <b className={week >= 0 ? "pos" : "neg"}>{money(week)}</b>
              <small>a week at {p.vol} orders</small>
              <small>
                {even === null ? "Never breaks even" : `Breaks even at ${even} orders a week`}
              </small>
            </div>
          );
        })}
      </div>
      <svg className="be-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weekly profit">
        <line className="zero" x1="0" x2={W} y1={y(0)} y2={y(0)} />
        <line className="vol" x1={x(p.vol)} x2={x(p.vol)} y1="4" y2={H - 4} />
        {options.map((o) => (
          <g key={o.id} style={{ "--c": o.colour } as CSSProperties}>
            <line x1={x(0)} y1={y(profit(p, o.fee, 0))} x2={x(40)} y2={y(profit(p, o.fee, 40))} />
            <circle cx={x(p.vol)} cy={y(profit(p, o.fee, p.vol))} r="4" />
          </g>
        ))}
      </svg>
      <div className="be-axis">
        <span>0 orders</span>
        <span>Weekly profit, dashed line at $0</span>
        <span>40 a week</span>
      </div>
    </div>
  );
}

/* ---------- Paper-boat game: the studio's rules and drawings ---------- */

const GW = 420;
const GH = 640;
const BOAT_Y = GH - 92;
const LEVELS = [
  { at: 0, speed: 2 },
  { at: 300, speed: 3 },
  { at: 800, speed: 4.2 },
];
interface Rock {
  x: number;
  y: number;
  size: number;
  type: number;
  passed: boolean;
}
const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface Run {
  boat: number;
  target: number;
  rocks: Rock[];
  gap: number;
  off: number;
}
function paint(el: HTMLCanvasElement | null, pics: HTMLImageElement[], g: Run) {
  const ctx = el?.getContext("2d");
  const [river, boat, ...rocks] = pics;
  if (!ctx || !river || !boat) return;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.drawImage(river, 0, g.off - GH, GW, GH);
  ctx.drawImage(river, 0, g.off, GW, GH);
  for (const r of g.rocks) {
    const img = rocks[r.type];
    if (img) ctx.drawImage(img, r.x - r.size / 2, r.y - r.size / 2, r.size, r.size);
  }
  ctx.drawImage(boat, g.boat - 33, BOAT_Y - 33, 66, 66);
}

function BoatGame() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<"ready" | "play" | "over">("ready");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const run = useRef<Run>({ boat: GW / 2, target: GW / 2, rocks: [], gap: 260, off: 0 });
  const keys = useRef({ l: false, r: false });
  const pics = useRef<HTMLImageElement[]>([]);

  useEffect(() => {
    pics.current = ["river", "boat", "rock1", "rock2", "rock3"].map((n) => {
      const img = new Image();
      img.src = `${BASE}results/paper-boat/assets/${n}.svg`;
      return img;
    });
    const draw = () => paint(canvas.current, pics.current, run.current);
    for (const img of pics.current) img.onload = draw;
  }, []);

  useEffect(() => {
    if (phase !== "play") return;
    let raf = 0;
    let last = performance.now();
    let pts = 0;
    const g = run.current;
    const tick = (now: number) => {
      const dt = Math.min(3, (now - last) / 16.67);
      last = now;
      const level = LEVELS.filter((l) => pts >= l.at).length;
      const speed = LEVELS[level - 1]?.speed ?? 2;
      const dir = (keys.current.r ? 1 : 0) - (keys.current.l ? 1 : 0);
      if (dir) g.target = g.boat + dir * 7.4 * dt * 4;
      g.boat += (g.target - g.boat) * (1 - 0.72 ** dt);
      g.boat = Math.min(GW - 62, Math.max(62, g.boat));
      g.off = (g.off + speed * dt) % GH;
      g.gap -= speed * dt;
      if (g.gap <= 0) {
        const size = rand(46, 58);
        g.rocks.push({
          x: rand(38 + size / 2, GW - 38 - size / 2),
          y: -size,
          size,
          type: Math.floor(Math.random() * 3),
          passed: false,
        });
        g.gap = rand(210, 320) + (level - 1) * 24;
      }
      for (const r of g.rocks) {
        r.y += speed * dt;
        if (!r.passed && r.y - r.size / 2 > GH) {
          r.passed = true;
          pts += 10;
          setScore(pts);
        }
        const dx = r.x - g.boat;
        const dy = r.y - (BOAT_Y + 4);
        const reach = 15 + r.size * 0.33;
        if (dx * dx + dy * dy <= reach * reach) {
          paint(canvas.current, pics.current, g);
          setBest((b) => Math.max(b, pts));
          setPhase("over");
          return;
        }
      }
      g.rocks = g.rocks.filter((r) => r.y < GH + 80);
      paint(canvas.current, pics.current, g);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const start = () => {
    run.current = { boat: GW / 2, target: GW / 2, rocks: [], gap: 260, off: 0 };
    setScore(0);
    setPhase("play");
    canvas.current?.focus();
  };
  const steer = (clientX: number) => {
    const box = canvas.current?.getBoundingClientRect();
    if (box) run.current.target = ((clientX - box.left) / box.width) * GW;
  };
  const key = (e: KeyboardEvent, down: boolean) => {
    const k = e.key;
    if (k === "ArrowLeft" || k === "a") keys.current.l = down;
    else if (k === "ArrowRight" || k === "d") keys.current.r = down;
    else return;
    e.preventDefault();
  };
  const level = LEVELS.filter((l) => score >= l.at).length;

  return (
    <div className="rv-game">
      <div className="bg-hud">
        <span>
          Score <b>{score}</b>
        </span>
        <span>
          Level <b>{level}</b> of 3
        </span>
        <span>
          Best <b>{best}</b>
        </span>
      </div>
      <div className="bg-stage">
        <canvas
          ref={canvas}
          width={GW * 2}
          height={GH * 2}
          tabIndex={0}
          aria-label="Paper boat game. Steer with the mouse, touch, or the arrow keys."
          onPointerMove={(e) => steer(e.clientX)}
          onPointerDown={(e) => steer(e.clientX)}
          onKeyDown={(e) => key(e, true)}
          onKeyUp={(e) => key(e, false)}
        />
        {phase !== "play" ? (
          <div className="bg-over">
            {phase === "over" ? (
              <p>
                Hit a rock. <b>{score} points</b>
              </p>
            ) : (
              <p>Dodge the rocks. Every rock you pass is 10 points; it speeds up at 300 and 800.</p>
            )}
            <button type="button" className="btn pri sm" onClick={start}>
              {phase === "over" ? <RotateCcw size={14} aria-hidden /> : null}
              {phase === "over" ? "Play again" : "Play"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- Kyoto: the itinerary's days, stops and costs ---------- */

const yen = (n: number) => `¥${n.toLocaleString("en-US")}`;

function Kyoto() {
  const [at, setAt] = useState(0);
  const [hot, setHot] = useState<number | null>(null);
  const day = KYOTO_DAYS[at] ?? KYOTO_DAYS[0];
  if (!day) return null;
  // Draw the day's stops from their coordinates, scaled to fit, north up.
  const W = 300;
  const H = 170;
  const lats = day.stops.map((s) => s.lat);
  const lngs = day.stops.map((s) => s.lng);
  const [la0, la1, ln0, ln1] = [
    Math.min(...lats),
    Math.max(...lats),
    Math.min(...lngs),
    Math.max(...lngs),
  ];
  const k = Math.min((W - 40) / (ln1 - ln0 || 1), (H - 40) / (la1 - la0 || 1));
  const px = (s: { lat: number; lng: number }) => ({
    x: W / 2 + (s.lng - (ln0 + ln1) / 2) * k,
    y: H / 2 - (s.lat - (la0 + la1) / 2) * k,
  });
  const pts = day.stops.map(px);
  return (
    <div className="rv-ky">
      <div className="ky-days" role="tablist" aria-label="Days">
        {KYOTO_DAYS.map((d, i) => (
          <button
            key={d.day}
            type="button"
            role="tab"
            aria-selected={i === at}
            onClick={() => {
              setAt(i);
              setHot(null);
            }}
          >
            Day {d.day}
          </button>
        ))}
      </div>
      <b className="ky-title">{day.title}</b>
      <svg className="ky-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="The day's stops">
        <polyline
          key={at}
          className="ky-route"
          points={pts.map((q) => `${q.x},${q.y}`).join(" ")}
        />
        {pts.map((q, i) => {
          const stop = day.stops[i];
          return stop ? (
            <g key={stop.name} transform={`translate(${q.x} ${q.y})`}>
              <g
                className={`ky-pin ${stop.kind}${hot === i ? " hot" : ""}`}
                style={{ "--i": i } as CSSProperties}
              >
                <circle r="8" />
                <text y="3.5">{i + 1}</text>
              </g>
            </g>
          ) : null;
        })}
      </svg>
      <ol className="ky-stops">
        {day.stops.map((s, i) => (
          <li
            key={s.name}
            className={s.kind}
            onPointerEnter={() => setHot(i)}
            onPointerLeave={() => setHot(null)}
          >
            <i>{i + 1}</i>
            <time>{s.time}</time>
            {s.name}
          </li>
        ))}
      </ol>
      <div className="ky-cost">
        <span>
          Day {day.day} for two <b>{yen(day.costs.total)}</b>
        </span>
        <span>
          Trip total <b>{yen(KYOTO_TOTAL_JPY)}</b> (about ${KYOTO_TOTAL_USD})
        </span>
      </div>
    </div>
  );
}

/* ---------- Interview kit: the quiz ---------- */

function Quiz() {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const done = at >= QUIZ.length;
  const q = QUIZ[at];
  const pick = (i: number) => {
    if (picked !== null || !q) return;
    setPicked(i);
    if (i === q.correct) setRight((n) => n + 1);
  };
  const next = () => {
    setPicked(null);
    setAt((n) => n + 1);
  };
  const again = () => {
    setPicked(null);
    setRight(0);
    setAt(0);
  };
  return (
    <div className="rv-quiz">
      <div className="qz-top">
        <span>{done ? "Done" : `Question ${at + 1} of ${QUIZ.length}`}</span>
        <span>
          {right} / {QUIZ.length} correct
        </span>
      </div>
      <div className="qz-bar">
        <i
          style={{
            width: `${(Math.min(at + (picked === null ? 0 : 1), QUIZ.length) / QUIZ.length) * 100}%`,
          }}
        />
      </div>
      {done || !q ? (
        <div className="qz-end">
          <b>
            {right} of {QUIZ.length} right
          </b>
          <small>The full quiz has {QUIZ_COUNT} questions across the kit's topics.</small>
          <button type="button" className="btn ghost sm" onClick={again}>
            <RotateCcw size={14} aria-hidden />
            Start over
          </button>
        </div>
      ) : (
        <div className="qz-q" key={at}>
          <span className="qz-topic">{q.topic.replace(/-/g, " ")}</span>
          <p>{q.question}</p>
          <div className="qz-opts">
            {q.options.map((o, i) => {
              const state =
                picked === null ? "" : i === q.correct ? " ok" : i === picked ? " no" : " dim";
              return (
                <button
                  key={o}
                  type="button"
                  className={`qz-o${state}`}
                  disabled={picked !== null}
                  onClick={() => pick(i)}
                >
                  <span className="qz-k">
                    {state === " ok" ? (
                      <Check size={13} aria-hidden />
                    ) : state === " no" ? (
                      <X size={13} aria-hidden />
                    ) : (
                      String.fromCharCode(65 + i)
                    )}
                  </span>
                  {o}
                </button>
              );
            })}
          </div>
          {picked !== null ? (
            <div className="qz-why">
              <p>
                <b>{picked === q.correct ? "Right." : "Not quite."}</b> {q.why}
              </p>
              <button type="button" className="btn pri sm" onClick={next}>
                {at + 1 < QUIZ.length ? "Next question" : "See your score"}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export const LIVE_RESULTS: Record<string, () => React.JSX.Element | null> = {
  calc: BreakEven,
  game: BoatGame,
  kyoto: Kyoto,
  quiz: Quiz,
};
