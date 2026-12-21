import { RotateCcw } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { Ic } from "../parts/icons.tsx";

// A short replay in chapters, each a few beats long, with the points beside it as its chapters.
// It plays only while it is on screen, in the open tab, with the page visible and the pointer
// away; a click on a point jumps there. Under reduced motion it holds still and only the points
// move it. Nothing here runs a model: every beat is a fixed line taken from the app.

export interface Chapter {
  icon: string;
  title: string;
  text: string;
  beats: number;
}

// How long a chapter plays: each beat but the last for beatMs, the last held for holdMs so it
// can be read before the next chapter starts.
export const chapterMs = (c: Chapter, beatMs: number, holdMs: number) =>
  (c.beats - 1) * beatMs + holdMs;

// A replay that does not loop holds on its last beat; a click on a point plays it again.
export function useStory(
  chapters: readonly Chapter[],
  beatMs: number,
  loop = true,
  holdMs = beatMs,
) {
  const root = useRef<HTMLDivElement>(null);
  const [{ ch, beat }, setState] = useState({ ch: 0, beat: 0 });
  // The timer reads the place from here, so a jump is seen at once.
  const place = useRef({ ch: 0, beat: 0 });
  const setAt = (to: { ch: number; beat: number }) => {
    place.current = to;
    setState(to);
  };
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(false);
  const [restart, setRestart] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: restart makes a jump start a full beat
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStill(true);
      return;
    }
    let inView = false;
    const io = new IntersectionObserver(([entry]) => {
      inView = entry?.isIntersecting === true;
    });
    io.observe(el);
    // One beat at a time, so the last beat of a chapter can stay up longer than the others.
    let timer = 0;
    const next = () => {
      const { ch: c, beat: b } = place.current;
      const length = chapters[c]?.beats ?? 1;
      timer = window.setTimeout(tick, b + 1 < length ? beatMs : holdMs);
    };
    const tick = () => {
      // A closed tab keeps its place, as does a page in the background.
      if (inView && !paused && !document.hidden && !el.closest("[data-off]")) {
        const { ch: c, beat: b } = place.current;
        const length = chapters[c]?.beats ?? 1;
        if (b + 1 < length) setAt({ ch: c, beat: b + 1 });
        else if (loop || c < chapters.length - 1) setAt({ ch: (c + 1) % chapters.length, beat: 0 });
        next();
      } else {
        timer = window.setTimeout(tick, 250);
      }
    };
    next();
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [chapters, beatMs, holdMs, paused, restart, loop]);

  // A jump plays at once, even with the pointer still over the replay.
  const jump = (to: number) => {
    setAt({ ch: to, beat: 0 });
    setPaused(false);
    setRestart((n) => n + 1);
  };
  const hover = {
    onPointerEnter: (e: { pointerType: string }) => {
      if (e.pointerType === "mouse") setPaused(true);
    },
    onPointerLeave: () => setPaused(false),
  };
  // The beats before this one, across chapters: what a replay derives its lines from.
  const at = chapters.slice(0, ch).reduce((n, c) => n + c.beats, 0) + beat;
  return { root, ch, beat, at, jump, paused, still, hover, round: restart };
}

// Plays a replay again from its first beat. Its tooltip says it is a replay, not a recording.
export function ReplayButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="rpl"
      aria-label="Play this replay again"
      title="Replay from the start"
      onClick={onClick}
    >
      <RotateCcw size={15} strokeWidth={2.2} aria-hidden />
    </button>
  );
}

// The points beside a replay. The open one fills a thin line for as long as its chapter lasts.
export function Chapters({
  chapters,
  ch,
  beatMs,
  holdMs = beatMs,
  paused,
  still,
  amber,
  jump,
  round,
}: {
  chapters: readonly Chapter[];
  ch: number;
  beatMs: number;
  holdMs?: number;
  paused: boolean;
  still: boolean;
  amber?: boolean;
  jump: (to: number) => void;
  // Changes on every jump, so the line starts again even on the same point.
  round: number;
}) {
  return (
    <div className="pts chs">
      {chapters.map((c, i) => (
        <button
          type="button"
          className={`pt ch${i === ch ? " on" : ""}`}
          aria-pressed={i === ch}
          key={c.title}
          onClick={() => jump(i)}
          style={
            {
              "--len": `${chapterMs(c, beatMs, holdMs)}ms`,
              "--run": paused || still ? "paused" : "running",
            } as CSSProperties
          }
        >
          <Ic name={c.icon} amber={amber === true} />
          <b>{c.title}</b>
          <span>{c.text}</span>
          {i === ch && !still ? (
            <i className="chbar" key={`${ch}-${round}`} aria-hidden="true" />
          ) : null}
        </button>
      ))}
    </div>
  );
}
