import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { AGENTS, PROVIDER_NAME, ROOMS, type RoomKey } from "../data.ts";
import { Logo, Use } from "../parts/icons.tsx";

// A working copy of the app's Office floor during the Sunrise Bakery run. Research is done,
// Finance is working and Marketing waits; a few steps later Finance finishes and Marketing starts.
// Clicking anyone opens their side panel, as the app does. Nothing here runs a model. It waits,
// paused, under the hero steps that lead up to it.

type State = "d" | "w" | "q";
const LINK: Record<State | "f", string> = { d: "lk-d", w: "lk-w", q: "lk-q", f: "lk-f" };
const LEGEND = [
  ["q", "Queued"],
  ["w", "Working"],
  ["d", "Done"],
  ["f", "Failed"],
] as const;
const STEP_MS = 2800;

function stateOf(room: RoomKey, phase: number): State {
  if (room === "res") return "d";
  if (room === "fin") return phase ? "d" : "w";
  return phase ? "w" : "q";
}

function roomOf(id: string) {
  return ROOMS.find((room) => (room.agents as readonly string[]).includes(id));
}

const X = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
const TICK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

export function Floor({
  paused = false,
  onWork,
}: {
  paused?: boolean;
  // Told which rooms are at work, whenever that changes.
  onWork?: (rooms: RoomKey[]) => void;
}) {
  // tick turns the speech bubbles; after four of them Finance is done and Marketing starts.
  const [{ phase, tick }, setClock] = useState({ phase: 0, tick: 0 });
  const [picked, setPicked] = useState<string | null>(null);
  const [links, setLinks] = useState<{ d: string; cls: string }[]>([]);
  const canvas = useRef<HTMLDivElement>(null);
  const lastPod = useRef<string | null>(null);

  const working = (id: string) => {
    if (id === "chief") return true;
    const room = roomOf(id);
    return room !== undefined && stateOf(room.key, phase) === "w";
  };

  // Steps forward only while the floor is on screen, and never under reduced motion.
  useEffect(() => {
    const el = canvas.current;
    if (!el || paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: number | undefined;
    const step = () =>
      setClock((c) =>
        c.tick + 1 === 4 ? { phase: 1, tick: 0 } : { phase: c.phase, tick: c.tick + 1 },
      );
    const io = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && timer === undefined) timer = window.setInterval(step, STEP_MS);
      else if (!entry?.isIntersecting && timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      clearInterval(timer);
    };
  }, [paused]);

  useEffect(() => {
    onWork?.(ROOMS.map((room) => room.key).filter((key) => stateOf(key, phase) === "w"));
  }, [phase, onWork]);

  // The plan links between rooms follow the rooms wherever they wrap.
  const drawLinks = useCallback(() => {
    const el = canvas.current;
    if (!el) return;
    const svg = el.querySelector<SVGElement>(".links");
    if (!svg || getComputedStyle(svg).display === "none") {
      setLinks([]);
      return;
    }
    const c = el.getBoundingClientRect();
    const box = (key: string) => {
      const r = el.querySelector(`[data-room="${key}"]`)?.getBoundingClientRect();
      if (!r) return { cx: 0, t: 0, b: 0 };
      return { cx: r.left - c.left + r.width / 2, t: r.top - c.top, b: r.bottom - c.top };
    };
    const chief = box("chief");
    const rooms = ROOMS.map((room) => box(room.key));
    const first = rooms[0];
    if (!first) return;
    const out = [
      {
        cls: LINK[stateOf("res", phase)],
        d: `M${chief.cx} ${chief.b} C${chief.cx} ${chief.b + 40} ${first.cx} ${first.t - 40} ${first.cx} ${first.t}`,
      },
    ];
    for (let i = 1; i < rooms.length; i++) {
      const a = rooms[i - 1];
      const b = rooms[i];
      const room = ROOMS[i];
      if (!a || !b || !room) continue;
      const cls = LINK[stateOf(room.key, phase)];
      out.push({
        cls,
        d:
          b.t > a.b
            ? `M${a.cx} ${a.b} C${a.cx} ${a.b + 34} ${b.cx} ${b.t - 34} ${b.cx} ${b.t}`
            : `M${a.cx} ${a.b} C${a.cx} ${a.b + 40} ${b.cx} ${b.b + 40} ${b.cx} ${b.b}`,
      });
    }
    setLinks(out);
  }, [phase]);

  useLayoutEffect(() => {
    drawLinks();
    const el = canvas.current;
    if (!el) return;
    const ro = new ResizeObserver(() => drawLinks());
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawLinks]);

  const close = useCallback(() => {
    setPicked(null);
    const id = lastPod.current;
    if (id)
      canvas.current
        ?.querySelector<HTMLButtonElement>(`.pod[data-id="${id}"]`)
        ?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [picked, close]);

  const pick = (id: string) => {
    lastPod.current = id;
    setPicked((now) => (now === id ? null : id));
  };

  // A desk as the app draws it (D-166): the face with its status, then a plate with the name,
  // the role in the person's colour, and Idle when there is nothing to do.
  const pod = (id: string) => {
    const a = AGENTS[id];
    if (!a) return null;
    const w = working(id);
    const bubble = w ? (a.steps[tick % a.steps.length] ?? "Working") : undefined;
    return (
      <button
        key={id}
        type="button"
        className={`pod${w ? " w" : ""}${a.chief ? " sq" : ""}`}
        data-id={id}
        aria-pressed={picked === id}
        aria-label={`${a.name}, ${a.role}, ${w ? "working" : "idle"}`}
        onClick={() => pick(id)}
      >
        {bubble ? (
          <span className="bub" key={bubble}>
            {bubble}
          </span>
        ) : null}
        <span className="av2" style={{ "--c": a.colour } as CSSProperties}>
          {a.name[0]}
          <i className="bd" />
        </span>
        <span className="plate">
          <b>{a.name}</b>
          {a.chief ? null : (
            <span className="rchip" style={{ "--c": a.colour } as CSSProperties}>
              {a.role}
            </span>
          )}
          {w ? null : (
            <span className="pst">
              Idle
              <span className="zz" aria-hidden="true">
                <span>z</span>
                <span>z</span>
              </span>
            </span>
          )}
        </span>
      </button>
    );
  };

  const done = ROOMS.filter((room) => stateOf(room.key, phase) === "d").length;
  const count =
    1 +
    ROOMS.filter((room) => stateOf(room.key, phase) === "w").reduce(
      (n, room) => n + room.agents.length,
      0,
    );
  const grip = <Use id="grip" className="grip" />;

  return (
    <section className="app" aria-label="A working copy of the app's Office floor during a task">
      <div className="obar" aria-hidden="true">
        <span className="seg2">
          <span className="on">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />
            </svg>
            Floor
          </span>
          <span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16M15 4v16" />
            </svg>
            Board
          </span>
        </span>
        <span className="cnt">{count} working</span>
        <span className="find">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="6" />
            <path d="M20 20l-4.5-4.5" />
          </svg>
          Find a team or person
        </span>
        <span className="newd">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          New department
        </span>
      </div>
      <div className="canvas" ref={canvas}>
        <svg className="links" aria-hidden="true">
          {links.map((link) => (
            <path
              key={link.cls + link.d}
              className={link.cls}
              d={link.d}
              pathLength={link.cls === LINK.w ? 1 : undefined}
            />
          ))}
        </svg>
        <div className="legend" aria-hidden="true">
          <b>Plan links</b>
          {LEGEND.map(([s, label]) => (
            <span key={s}>
              <svg aria-hidden="true">
                <path d="M0 2h22" className={LINK[s]} />
              </svg>
              {label}
            </span>
          ))}
        </div>
        <div className="ftop">
          <div className="room" data-room="chief">
            <div className="sign">
              {grip}
              <b>Chief</b>
              <span className="st">
                <i className="spin" />
                Working
              </span>
            </div>
            <div className="prog">
              {ROOMS.map((room) => {
                const s = stateOf(room.key, phase);
                return <i key={room.key} className={s === "q" ? "" : s} />;
              })}
              {done} of 3 departments
            </div>
            <div className="pods">{pod("chief")}</div>
          </div>
        </div>
        <div className="drooms">
          {ROOMS.map((room) => {
            const s = stateOf(room.key, phase);
            return (
              <div className="room" data-room={room.key} key={room.key}>
                <div className="sign">
                  {grip}
                  <b>{room.name}</b>
                  {s === "w" ? (
                    <span className="st">
                      <i className="spin" />
                      Working
                    </span>
                  ) : null}
                </div>
                <p className="sub">
                  {s === "w" ? room.task : s === "d" ? `Last task: ${room.task}` : "No task yet"}
                </p>
                {/* The lead sits above the people it splits the work among. */}
                <div className="seats">
                  <div className="pods">{pod(room.agents[0])}</div>
                  <div className="pods" style={{ "--n": room.agents.length - 1 } as CSSProperties}>
                    {room.agents.slice(1).map(pod)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {picked ? (
          <Panel id={picked} phase={phase} tick={tick} working={working(picked)} onClose={close} />
        ) : null}
      </div>
    </section>
  );
}

function Panel({
  id,
  phase,
  tick,
  working,
  onClose,
}: {
  id: string;
  phase: number;
  tick: number;
  working: boolean;
  onClose: () => void;
}) {
  const a = AGENTS[id];
  const closeButton = useRef<HTMLButtonElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: focus moves only when another agent opens
  useEffect(() => closeButton.current?.focus({ preventScroll: true }), [id]);
  if (!a) return null;
  const room = roomOf(id);
  const task = room ? room.task : "Sunrise Bakery goes online";
  const doneRooms = ROOMS.filter((r) => stateOf(r.key, phase) === "d").length;
  const now = a.chief
    ? `${doneRooms} of 3 departments done`
    : working
      ? a.steps[tick % a.steps.length]
      : "Done";
  const finished = !working && room !== undefined && stateOf(room.key, phase) === "d";
  const done = finished ? [...a.done, "Finished its part"] : a.done;
  return (
    <section className="apanel" aria-label={`${a.name}'s side panel`}>
      <div className="ap-h">
        <span
          className={`av2${a.chief ? " sqr" : ""}`}
          style={{ "--c": a.colour } as CSSProperties}
        >
          {a.name[0]}
        </span>
        <b>{a.name}</b>
        {working ? <span className="tag">Working</span> : <span className="tag mute">Idle</span>}
        <button
          ref={closeButton}
          className="ap-x"
          type="button"
          aria-label="Close"
          onClick={onClose}
        >
          {X}
        </button>
        <small>
          {a.role}
          {a.chief ? "" : `, ${a.dept}`}
        </small>
      </div>
      <div className="ap-tabs" aria-hidden="true">
        <span>Overview</span>
        <span>Activity</span>
        <span>Chat</span>
        <span>Profile</span>
      </div>
      <div className="ap-b">
        <h4>{working ? "Working on" : "Last task"}</h4>
        <span className="ap-task">{task} ↗</span>
        <span className="ap-now">
          {working ? <i className="spin" /> : TICK}
          {now}
        </span>
        <h4>Last done</h4>
        {done.map((line, i) => (
          <span className="ap-row" key={line}>
            {TICK}
            {line}
            <time>9:0{i + 1} AM</time>
          </span>
        ))}
        <h4>Runs on</h4>
        <dl className="ap-runs">
          <dt>App</dt>
          <dd>
            <Logo id={a.provider} />
            {PROVIDER_NAME[a.provider]}
          </dd>
          <dt>Model</dt>
          <dd>{a.model}</dd>
          <dt>Effort</dt>
          <dd>{a.effort}</dd>
        </dl>
      </div>
    </section>
  );
}
