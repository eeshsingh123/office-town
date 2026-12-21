import type { SessionOptions } from "@office-town/contract";
import { FileText, GripVertical, MousePointerClick, Plus } from "lucide-react";
import { Tooltip } from "radix-ui";
import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  type RefObject,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { lastCatalog } from "../../api/catalogs.ts";
import type { Agent } from "../../store/agents.ts";
import { focusAgent, navigate, useApp } from "../../store/app-store.ts";
import type { AgentState } from "../../trace/progress.ts";
import { ContextMenu, type MenuAction, type MenuContent } from "../../ui/ActionMenu.tsx";
import { Button } from "../../ui/Button.tsx";
import { compactCount } from "../../ui/format.ts";
import { chipRole, RoleChip } from "../../ui/RoleChip.tsx";
import { STATE_LABELS } from "../../ui/StatusIcon.tsx";
import { departmentMenu } from "../departments/department-menu.tsx";
import { modelName } from "../profiles/model-name.ts";
import { fraction, metCount, type ShownStatus } from "../task/goal-progress.ts";
import { Segments } from "../task/Milestones.tsx";
import { agentMenu } from "./agent-menu.tsx";
import { Character } from "./Character.tsx";
import { DoorChips } from "./DoorChips.tsx";
import type { DoorChip } from "./doors.ts";
import { FocusCard } from "./FocusCard.tsx";
import {
  AGENT_ABOVE,
  clampToFloor,
  contains,
  DESK,
  type FloorPlan,
  inRect,
  movable,
  type Point,
  REACH,
  type Rect,
  type Room,
  rectFrom,
  roomAt,
  withinReach,
} from "./floor-plan.ts";
import styles from "./Office.module.css";
import { OPEN_FLOOR, type PanelKind, setPlayer, useOffice } from "./office-state.ts";
import { TalkHint, You } from "./Player.tsx";
import { type DrawnLink, type Link, type LinkState, linkPaths } from "./plan-links.ts";
import { useFloorPan } from "./use-floor-pan.ts";
import { type RoomMove, useRoomDrag } from "./use-room-drag.ts";
import { keysOwnedAt, typingIn } from "./waiting-keys.ts";

export interface FloorAgent {
  agent: Agent;
  state: AgentState;
  position: Point;
  harness: string;
  // Shown above its head while it works or waits, or for a moment after it posts.
  bubble?: string;
  posted?: true;
  // By name, to group a selection.
  group: string;
  // "Lead" or its role, for the hover line.
  role?: string;
  // Its part's milestones, or the goal's at the lead's desk (D-95).
  part?: ShownStatus[];
  // A department member with nothing to do: it sleeps at its desk. "today" keeps the badge of
  // what it finished today; "before" shows sleep only.
  free?: "today" | "before";
}

// A department member that has never worked: a desk, a name and its AI app.
export interface FreeMember {
  id: string;
  name: string;
  colour: string;
  position: Point;
  // Its AI app, one fact per line.
  detail: string[];
  // Its department; the plate already shows its role.
  where?: string;
  // Its role in the department, shown as a chip on its plate.
  role?: string;
}

export interface RoomSign {
  title: string;
  // Only the open floor and the review desk say what they hold; a department's name is enough.
  note?: string;
  lines: string[];
  // What the room's current or last goal used, in all and per AI app.
  usage?: { apps: { name: string; tokens: number }[]; total: number };
  // One segment per milestone of its goal, filling as each is met (D-95).
  progress?: { statuses: ShownStatus[]; label: string };
}

interface Seated {
  id: string;
  name: string;
  colour: string;
  // None for a chief that has not worked yet.
  state?: AgentState;
  position: Point;
  bubble?: string;
  posted?: true;
  part?: ShownStatus[];
  // The session whose request the floor opens when it pans to this agent.
  sessionId?: string;
  // Its model and AI app, one per line, on hover (D-170).
  detail: string[];
  where?: string;
  role?: string;
  asleep?: boolean;
}

interface FloorProps {
  plan: FloorPlan;
  agents: FloorAgent[];
  free: FreeMember[];
  signs: Record<string, RoomSign>;
  // By room id, the chief's included.
  doors: Record<string, DoorChip[]>;
  links: Link[];
  linksGoal: string | undefined;
  // It keeps its desk even before its first goal.
  chief: { id: string; name: string; colour: string } | undefined;
  // The Office's width less a scrollbar, side panel included.
  paneWidth: number;
  selection: string[];
  room: string | undefined;
  onSelect: (agentIds: string[]) => void;
  onOpenRoom: (departmentId: string) => void;
  // An agent's or the chief's id, or a department's.
  onOpenChat: (id: string, kind: PanelKind) => void;
}

// Screen pixels per second, the same at any floor scale.
const SPEED = 480;
const DIRECTIONS: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
};
// A press shorter than this is a click, not a drag.
const DRAG_THRESHOLD = 6;
const FINISHED: AgentState[] = ["idle", "done", "failed", "stopped", "interrupted"];
const LINK_CLASSES: Record<LinkState, string | undefined> = {
  waiting: styles.linkWaiting,
  active: styles.linkActive,
  done: styles.linkDone,
  failed: styles.linkFailed,
};
const LEGEND: [LinkState, string][] = [
  ["waiting", "Queued"],
  ["active", "Working"],
  ["done", "Done"],
  ["failed", "Failed"],
];

// The rooms that open in the side panel: a department's and the open floor.
const opens = (room: Room | undefined) =>
  room?.kind === "department" || room?.kind === "open" ? room.id : undefined;
// The chief's room counts too when walking: stepping in opens the chief's panel.
const walksInto = (room: Room | undefined) => (room?.kind === "chief" ? room.id : opens(room));

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Walks once per frame until every key is released. The player is kept outside the floor, so
// another screen and back finds it where it was; until the user walks, it stands at the plan's
// start, which moves clear of rooms as they load.
function useWalking(plan: FloorPlan, scale: number) {
  const held = useRef(new Set<string>());
  const frame = useRef<number | undefined>(undefined);
  const last = useRef(0);

  const tick = useCallback(
    (time: number) => {
      // A frame's time can come before the key press that asked for it; never step backwards.
      const seconds = Math.min(0.05, Math.max(0, (time - last.current) / 1000));
      last.current = time;
      let x = 0;
      let y = 0;
      for (const key of held.current) {
        x += DIRECTIONS[key]?.x ?? 0;
        y += DIRECTIONS[key]?.y ?? 0;
      }
      const length = Math.hypot(x, y);
      if (length === 0) {
        frame.current = undefined;
        return;
      }
      const step = (SPEED / scale) * seconds;
      setPlayer((at = plan.start) =>
        clampToFloor({ x: at.x + (x / length) * step, y: at.y + (y / length) * step }, plan),
      );
      frame.current = requestAnimationFrame(tick);
    },
    [plan, scale],
  );

  const press = (key: string) => {
    held.current.add(key);
    if (frame.current !== undefined) return;
    last.current = performance.now();
    frame.current = requestAnimationFrame(tick);
  };
  const release = (key?: string) => {
    if (key === undefined) held.current.clear();
    else held.current.delete(key);
  };
  useEffect(
    () => () => {
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    },
    [],
  );
  return { press, release };
}

// Sends a document along a link once when it turns active; never for links seen when the app opens.
function useHandoffs(links: readonly DrawnLink[], goalId: string | undefined) {
  const seen = useRef<{ goalId: string | undefined; states: Map<string, LinkState> }>(undefined);
  const [tokens, setTokens] = useState<{ key: string; path: string }[]>([]);
  useEffect(() => {
    const before = seen.current?.goalId === goalId ? seen.current?.states : undefined;
    const states = new Map(links.map((link) => [`${link.from}>${link.to}`, link.state]));
    seen.current = { goalId, states };
    if (before === undefined || reducedMotion()) return;
    const started = links.filter(
      (link) => link.state === "active" && before.get(`${link.from}>${link.to}`) !== "active",
    );
    if (started.length === 0) return;
    const now = Date.now();
    setTokens((running) => [
      ...running,
      ...started.map((link) => ({ key: `${link.from}>${link.to}@${now}`, path: link.path })),
    ]);
  }, [links, goalId]);
  const done = (key: string) => setTokens((running) => running.filter((one) => one.key !== key));
  return { tokens, done };
}

function movedRooms(rooms: readonly Room[], move: RoomMove | undefined): Room[] {
  if (move === undefined) return [...rooms];
  const dx = move.at.x - move.from.x;
  const dy = move.at.y - move.from.y;
  const shift = <T extends Point>(point: T): T => ({ ...point, x: point.x + dx, y: point.y + dy });
  return rooms.map((room) =>
    room.id !== move.id
      ? room
      : {
          ...room,
          rect: shift(room.rect),
          seats: room.seats.map(({ desk, agent }) => ({ desk: shift(desk), agent: shift(agent) })),
          ...(room.pods === undefined
            ? {}
            : { pods: room.pods.map((pod) => ({ ...pod, rect: shift(pod.rect) })) }),
        },
  );
}

// The department's menu, then one entry per sub-team that selects its people.
function roomMenuOf(rooms: readonly Room[], seated: Seated[], onSelect: (ids: string[]) => void) {
  return (id: string): MenuContent | undefined => {
    const menu = departmentMenu(id);
    const pods = rooms.find((one) => one.id === id)?.pods ?? [];
    if (menu === undefined || pods.length === 0) return menu;
    const picks: MenuAction[] = pods.flatMap((pod) => {
      const here = inRect(pod.rect, seated).map((one) => one.id);
      if (here.length === 0) return [];
      const label = `Select ${pod.label.toLowerCase()}`;
      return [{ label, icon: MousePointerClick, run: () => onSelect(here) }];
    });
    return { ...menu, actions: [...menu.actions, ...picks] };
  };
}

// "Haiku 5.5", then "Claude Code": a model by its display name (D-66), each on its own line.
function detailOf(harness: string, options: SessionOptions): string[] {
  if (options.model === undefined) return [harness];
  const models = lastCatalog(options.harness, options.environment)?.models;
  const name = modelName(models, options.model);
  return name === undefined ? [harness] : [name, harness];
}

function seatedOf(
  agents: readonly FloorAgent[],
  free: readonly FreeMember[],
  chief: FloorProps["chief"],
  rooms: readonly Room[],
  move: RoomMove | undefined,
): Seated[] {
  const shift = (position: Point): Point =>
    move === undefined || !contains(move.from, position)
      ? position
      : { x: position.x + move.at.x - move.from.x, y: position.y + move.at.y - move.from.y };
  const seated: Seated[] = agents.map((one) => {
    const {
      agent,
      state,
      position,
      harness,
      bubble,
      posted,
      part,
      role,
      group,
      free: asleep,
    } = one;
    // The plate shows the role, so hover adds only where it sits.
    const where = group;
    return {
      id: agent.id,
      name: agent.name,
      colour: agent.colour,
      ...(asleep === "before" ? {} : { state }),
      ...(asleep === undefined ? {} : { asleep: true }),
      position: shift(position),
      sessionId: agent.latest.id,
      detail: detailOf(harness, agent.latest.options),
      ...(bubble === undefined ? {} : { bubble }),
      ...(posted === undefined ? {} : { posted }),
      ...(part === undefined ? {} : { part }),
      ...(where === "" ? {} : { where }),
      ...(role === undefined ? {} : { role }),
    };
  });
  for (const member of free) {
    seated.push({ ...member, position: shift(member.position), asleep: true });
  }
  const office = rooms.find((room) => room.kind === "chief")?.seats[0];
  if (chief === undefined || office === undefined || seated.some(({ id }) => id === chief.id)) {
    return seated;
  }
  return [...seated, { ...chief, position: office.agent, detail: ["Chief"] }];
}

// An agent's details from the last draw while they are equal in value, so its desk skips the
// redraw that new objects for the same details would cause (D-152).
function useKeptSeats(seated: Seated[]): Seated[] {
  const kept = useRef(new Map<string, Seated>());
  const next = seated.map((one) => {
    const before = kept.current.get(one.id);
    return before !== undefined && sameValue(before, one) ? before : one;
  });
  kept.current = new Map(next.map((one) => [one.id, one]));
  return next;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => key in right && sameValue(left[key], right[key]));
}

// Small enough that names still read; below it the floor scrolls.
const MIN_SCALE = 0.6;

// A classic scrollbar's width; 0 where scrollbars float over the content.
export function scrollbarWidth(): number {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:absolute;top:-200px;visibility:hidden;overflow:scroll;width:100px;height:100px";
  document.body.appendChild(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return width;
}

// The floor shrinks to fit the Office's width, never grows past full size. That width leaves room
// for a scrollbar, so one coming or going does not rescale the floor, and includes the side panel,
// so opening it does not either: rescaling lays the whole floor out again.
function fitScale(paneWidth: number, width: number): number {
  if (paneWidth === 0) return 1;
  const ratio = Math.min(1, Math.max(MIN_SCALE, paneWidth / width));
  return Math.floor(ratio * 100) / 100;
}

// The open room, or the one agent picked, comes into view, smoothly unless motion is reduced. Again
// once the side panel has finished pushing in, as it may then cover it.
function useKeepInView(floor: RefObject<HTMLDivElement | null>, id: string | undefined) {
  useEffect(() => {
    const scroller = floor.current?.parentElement;
    if (id === undefined || scroller === undefined || scroller === null) return;
    const show = () =>
      document.getElementById(id)?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: reducedMotion() ? "instant" : "smooth",
      });
    show();
    let timer: number | undefined;
    // Its first call is the size it has now, already in view.
    let first = true;
    const observer = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(show, 80);
    });
    observer.observe(scroller);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [floor, id]);
}

// Once per request to focus, smoothly unless motion is reduced.
function usePanTo(
  floor: RefObject<HTMLDivElement | null>,
  scale: number,
  at: Point | undefined,
  key = 0,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: pans once per focus, not as agents move
  useEffect(() => {
    const scroller = floor.current?.parentElement;
    if (at === undefined || scroller === undefined || scroller === null) return;
    const floorBox = floor.current?.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    const left = (floorBox?.left ?? 0) - box.left + scroller.scrollLeft + at.x * scale;
    const top = (floorBox?.top ?? 0) - box.top + scroller.scrollTop + at.y * scale;
    scroller.scrollTo({
      left: left - scroller.clientWidth / 2,
      top: top - scroller.clientHeight / 2,
      behavior: reducedMotion() ? "instant" : "smooth",
    });
  }, [key, at === undefined]);
}

// WASD walks from anywhere on the page, taking the keyboard to the floor. Arrows only when nothing
// has focus, since lists, tabs and scroll areas use them. Typing, dialogs and menus keep their keys.
function useWalkFromAnywhere(
  floor: RefObject<HTMLDivElement | null>,
  press: (key: string) => void,
) {
  const latest = useRef(press);
  latest.current = press;
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (!(key in DIRECTIONS) || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const target = event.target;
      const element = floor.current;
      if (element === null || (target instanceof Node && element.contains(target))) return;
      if (key.startsWith("Arrow") && target !== document.body) return;
      if (typingIn(target) || keysOwnedAt(target)) return;
      event.preventDefault();
      element.focus({ preventScroll: true });
      latest.current(key);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [floor]);
}

// A right-click menu, or the dialog it opens, is drawn outside the floor, yet React still passes
// its clicks and keys up to here. Those belong to the menu, so the floor leaves them alone.
const outsideFloor = (event: SyntheticEvent) =>
  !(event.target instanceof Node && event.currentTarget.contains(event.target));

export function Floor(props: FloorProps) {
  const { plan, agents, free, signs, doors, links, linksGoal, chief, selection, room } = props;
  const { paneWidth } = props;
  const { onSelect, onOpenRoom, onOpenChat } = props;
  const floor = useRef<HTMLDivElement>(null);
  const scale = fitScale(paneWidth, plan.width);
  const { press, release } = useWalking(plan, scale);
  useWalkFromAnywhere(floor, press);
  useFloorPan(floor);
  const [drag, setDrag] = useState<{ from: Point; to: Point }>();
  const { move, handlers, wasClick } = useRoomDrag(plan, scale);
  const rooms = useMemo(() => movedRooms(plan.rooms, move), [plan.rooms, move]);
  const seated = useKeptSeats(seatedOf(agents, free, chief, rooms, move));
  const roomMenu = roomMenuOf(rooms, seated, onSelect);
  const drawn = useMemo(() => linkPaths(links, rooms), [links, rooms]);
  const { tokens, done } = useHandoffs(drawn, linksGoal);
  // The floor redraws only when the agent within reach or the room stood in changes, not each step.
  const nearId = useOffice((state) => withinReach(state.player ?? plan.start, seated)?.id);
  const near = seated.find(({ id }) => id === nearId);
  const standing = useOffice((state) => roomAt(state.player ?? plan.start, plan)?.id);
  // Walking into a room opens its panel; walking out closes it if it is still the one open. Set
  // from where the player stands, so coming back reopens nothing.
  const inside = useRef(walksInto(roomAt(useOffice.getState().player ?? plan.start, plan)));

  const focus = useApp((state) => state.focus);
  // The agent's oldest waiting request, from any of its sessions, as `waitingOrder` finds it.
  const request = useApp((state) => {
    const agentId = state.focus?.agentId;
    if (agentId === undefined) return undefined;
    return Object.values(state.waiting)
      .filter(({ event }) => state.sessions[event.sessionId]?.agentId === agentId)
      .sort((a, b) => a.position - b.position)[0];
  });
  const focused = seated.find(({ id }) => id === focus?.agentId);
  usePanTo(floor, scale, focused?.position, focus?.at);
  const answered = focused !== undefined && request === undefined;
  useEffect(() => {
    if (answered) focusAgent(undefined);
  }, [answered]);

  const step = (player: Point) => {
    const at = roomAt(player, plan);
    const entered = walksInto(at);
    const chiefOpen = chief !== undefined && selection.length === 1 && selection[0] === chief.id;
    const left = inside.current;
    if (entered !== undefined && entered !== left) {
      if (at?.kind !== "chief") onOpenRoom(entered);
      else if (chief !== undefined) onSelect([chief.id]);
    } else if (entered === undefined && left !== undefined) {
      const leftChief = rooms.some((one) => one.id === left && one.kind === "chief");
      if (room === left || (leftChief && chiefOpen)) onSelect([]);
    }
    inside.current = entered;
  };
  // Each step, from the store rather than a render, so the floor keeps still while the user walks.
  const stepped = useRef(step);
  stepped.current = step;
  useEffect(
    () =>
      useOffice.subscribe(({ player }, before) => {
        if (player !== undefined && player !== before.player) stepped.current(player);
      }),
    [],
  );

  // One agent picked, on the floor or by Find, or else the open room.
  const [picked] = selection;
  useKeepInView(
    floor,
    picked !== undefined && selection.length === 1
      ? `agent-${picked}`
      : room === undefined
        ? undefined
        : `room-${room}`,
  );

  const pointOf = (event: PointerEvent): Point => {
    const bounds = floor.current?.getBoundingClientRect();
    return {
      x: (event.clientX - (bounds?.left ?? 0)) / scale,
      y: (event.clientY - (bounds?.top ?? 0)) / scale,
    };
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (outsideFloor(event)) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key in DIRECTIONS) {
      event.preventDefault();
      press(key);
    } else if (key === "e" && near !== undefined) {
      onSelect([near.id]);
    } else if (key === "Enter" && event.target === event.currentTarget && selection.length === 1) {
      const [only = ""] = selection;
      onOpenChat(only, only === chief?.id ? "chief" : "agent");
    } else if (
      key === "Enter" &&
      event.target === event.currentTarget &&
      selection.length === 0 &&
      room !== undefined &&
      room !== OPEN_FLOOR
    ) {
      // With a department open and no one picked, its chat with the lead.
      onOpenChat(room, "department");
    } else if (key === "Escape") {
      onSelect([]);
      focusAgent(undefined);
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || outsideFloor(event)) return;
    if ((event.target as HTMLElement).closest("button") !== null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    const at = pointOf(event);
    setDrag({ from: at, to: at });
  };
  const onPointerMove = (event: PointerEvent) => {
    if (drag !== undefined) setDrag({ ...drag, to: pointOf(event) });
  };
  const onPointerUp = () => {
    if (drag === undefined) return;
    const box = rectFrom(drag.from, drag.to);
    setDrag(undefined);
    const dragged = box.width > DRAG_THRESHOLD || box.height > DRAG_THRESHOLD;
    if (dragged) onSelect(inRect(box, seated).map(({ id }) => id));
    else onClickAt(drag.from);
  };

  // A click inside a room opens it, as its sign does, and leaves an open room as it is. A click
  // outside every room, or on the review desk, goes back to the room the user stands in, and
  // clears the panel only when the user stands in none.
  const onClickAt = (at: Point) => {
    const hit = rooms.find((one) => contains(one.rect, at));
    if (hit?.kind === "chief" && chief !== undefined) {
      onSelect([chief.id]);
      return;
    }
    const opened = opens(hit) ?? opens(roomAt(useOffice.getState().player ?? plan.start, plan));
    if (opened === undefined) onSelect([]);
    else if (opened !== room) onOpenRoom(opened);
  };
  const clickAround = useRef(onClickAt);
  clickAround.current = onClickAt;
  // The pane around the floor, such as the space below it, counts as outside every room. Its
  // scrollbars do not.
  useEffect(() => {
    const scroller = floor.current?.parentElement;
    if (scroller === null || scroller === undefined) return;
    const onDown = (event: globalThis.PointerEvent) => {
      if (event.button !== 0 || event.target !== scroller) return;
      if (event.offsetX >= scroller.clientWidth || event.offsetY >= scroller.clientHeight) return;
      clickAround.current({ x: -1, y: -1 });
    };
    scroller.addEventListener("pointerdown", onDown);
    return () => scroller.removeEventListener("pointerdown", onDown);
  }, []);

  const signLabel = (id: string, kind: Room["kind"]) => {
    const sign = signs[id];
    const chips = doors[id] ?? [];
    if (kind === "chief") {
      return (
        <>
          Chief
          <DoorChips chips={chips} />
        </>
      );
    }
    if (sign === undefined) return null;
    return (
      <>
        <span className={styles.signTitle} title={sign.title}>
          {sign.title}
        </span>
        {sign.note === undefined ? null : <span>{sign.note}</span>}
        {sign.usage === undefined ? null : <SignUsage usage={sign.usage} />}
        <DoorChips chips={chips} />
      </>
    );
  };

  const chiefSelected = chief !== undefined && selection.length === 1 && selection[0] === chief.id;
  // Read when used, so each agent keeps the same handlers and redraws only when it changes.
  const latest = useRef({ selection, onSelect, onOpenChat });
  latest.current = { selection, onSelect, onOpenChat };
  const seatActions = useMemo<SeatActions>(
    () => ({
      pick: (id, adding) => {
        const { selection, onSelect } = latest.current;
        if (!adding) onSelect([id]);
        else if (selection.includes(id)) onSelect(selection.filter((one) => one !== id));
        else onSelect([...selection, id]);
      },
      open: (id, kind) => latest.current.onOpenChat(id, kind),
      onlyPick: (id) => {
        const { selection } = latest.current;
        return selection.length === 1 && selection[0] === id;
      },
    }),
    [],
  );
  const box = drag === undefined ? undefined : rectFrom(drag.from, drag.to);
  return (
    <div
      ref={floor}
      className={styles.floor}
      style={{ width: plan.width, height: plan.height, zoom: scale }}
      role="application"
      aria-roledescription="office floor"
      aria-label="Office floor. Walk with the arrow keys or WASD and press E to talk to the agent beside you. Hold Space and drag, or drag with the middle button, to move around. Enter opens the chat of the agent or department picked. Tab moves between agents. Alt and an arrow key move a room whose sign has focus."
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the floor takes the walking keys
      tabIndex={0}
      onKeyDown={onKeyDown}
      onKeyUp={(event) => release(event.key.length === 1 ? event.key.toLowerCase() : event.key)}
      onBlur={() => release()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {drawn.length === 0 ? null : (
        <>
          <svg
            className={styles.links}
            width={plan.width}
            height={plan.height}
            aria-hidden
            focusable="false"
          >
            {drawn.map(({ from, to, state, path }) => (
              <path key={`${from}>${to}`} className={LINK_CLASSES[state]} d={path} />
            ))}
          </svg>
          <div className={styles.legend} aria-hidden>
            <strong>Plan links</strong>
            {LEGEND.map(([state, label]) => (
              <span key={state} className={styles.legendItem}>
                <svg viewBox="0 0 34 8" aria-hidden>
                  <path className={LINK_CLASSES[state]} d="M2 4h30" />
                </svg>
                {label}
              </span>
            ))}
          </div>
        </>
      )}
      {rooms.map(({ id, kind, rect, seats }) => {
        if (kind === "sample") return <SampleRoom key={id} rect={rect} desk={seats[0]?.desk} />;
        const sign = signs[id];
        const label = signLabel(id, kind);
        const open = kind === "chief" ? chiefSelected : room === id;
        const lifted = move?.id === id && move.lifted;
        const classes = [
          styles.room,
          kind === "guest" ? styles.guestRoom : "",
          kind === "chief" ? styles.chiefRoom : "",
          open ? styles.roomOpen : "",
          standing === id ? styles.roomHere : "",
          lifted ? styles.roomLifted : "",
        ];
        const roomBox = (
          <div
            key={id}
            id={`room-${id}`}
            className={classes.join(" ")}
            style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
          >
            {movable(kind) ? (
              <button
                type="button"
                className={`${styles.sign} ${styles.signButton}`}
                aria-pressed={open}
                {...handlers(id, rect)}
                onClick={() => {
                  if (!wasClick()) return;
                  if (kind === "chief" && chief !== undefined) onSelect([chief.id]);
                  else onOpenRoom(id);
                }}
                onDoubleClick={() => {
                  if (kind === "chief" && chief !== undefined) onOpenChat(chief.id, "chief");
                  else onOpenChat(id, "department");
                }}
              >
                <GripVertical size={13} className={styles.grip} aria-hidden />
                {label}
              </button>
            ) : (
              <span className={styles.sign}>{label}</span>
            )}
            {sign === undefined ||
            (sign.lines.length === 0 && sign.progress === undefined) ? null : (
              <div className={styles.roomLines}>
                {sign.lines.map((line) => (
                  <span key={line}>{line}</span>
                ))}
                {sign.progress === undefined ? null : (
                  <span className={styles.roomProgress}>
                    <Segments statuses={sign.progress.statuses} />
                    <span className={styles.roomCount}>{sign.progress.label}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        );
        return kind === "department" ? (
          <ContextMenu key={id} menu={() => roomMenu(id)}>
            {roomBox}
          </ContextMenu>
        ) : (
          roomBox
        );
      })}
      {rooms.flatMap((one) =>
        // One person alone in a role needs no outline: its plate names the role (D-166).
        (one.pods ?? [])
          .filter((pod) => pod.desks > 1)
          .map((pod) => {
            const { x, y, width, height } = pod.rect;
            return (
              <div
                key={`${pod.rect.x},${pod.rect.y}`}
                className={styles.pod}
                style={{ left: x, top: y, width, height }}
              >
                <span className={styles.podLabel}>{`${pod.label} (${pod.desks})`}</span>
              </div>
            );
          }),
      )}
      {rooms
        .filter((one) => one.kind !== "sample")
        .flatMap((one) => one.seats)
        .map(({ desk }) => (
          <div
            key={`${desk.x},${desk.y}`}
            className={styles.desk}
            style={{ left: desk.x, top: desk.y, width: DESK.width, height: DESK.height }}
          />
        ))}
      {tokens.map(({ key, path }) => (
        <span
          key={key}
          className={styles.token}
          style={{ offsetPath: `path("${path}")` }}
          onAnimationEnd={() => done(key)}
          aria-hidden
        >
          <FileText size={10} />
        </span>
      ))}

      {near === undefined ? null : (
        <div
          className={styles.reach}
          style={{
            left: near.position.x - REACH,
            top: near.position.y - REACH,
            width: REACH * 2,
            height: REACH * 2,
          }}
        />
      )}

      {/* Before the seats, so their bubbles (same layer, later) stay above the player. */}
      <You start={plan.start} />
      {seated.map((one) => (
        <Seat
          key={one.id}
          {...one}
          selected={selection.includes(one.id)}
          near={one.id === near?.id}
          focused={one.id === focused?.id && request !== undefined}
          chief={one.id === chief?.id}
          actions={seatActions}
        />
      ))}

      {near === undefined ? null : <TalkHint start={plan.start} name={near.name} />}
      {box === undefined ? null : (
        <div
          className={styles.lasso}
          style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
        />
      )}
      {focused === undefined || request === undefined ? null : (
        <FocusCard
          key={request.event.id}
          request={request}
          at={focused.position}
          floorWidth={plan.width}
          onClosed={() => floor.current?.focus({ preventScroll: true })}
        />
      )}
    </div>
  );
}

interface SeatActions {
  // A click picks the agent; with Shift, Ctrl or Cmd it joins or leaves the selection.
  pick: (id: string, adding: boolean) => void;
  open: (id: string, kind: PanelKind) => void;
  // The one agent picked, whose chat Enter opens.
  onlyPick: (id: string) => boolean;
}

interface SeatProps extends Seated {
  selected: boolean;
  near: boolean;
  focused: boolean;
  chief: boolean;
  actions: SeatActions;
}

// One agent at its desk. Memoised, so a floor redraw, such as the player stepping into a room,
// skips every agent whose own details did not change (D-152).
const Seat = memo(function Seat(props: SeatProps) {
  const { id, name, colour, state, position, bubble, posted, detail, where, part, asleep } = props;
  const { role, selected, near, focused, chief, actions } = props;
  const finished = state !== undefined && FINISHED.includes(state);
  const kind: PanelKind = chief ? "chief" : "agent";
  // A free member, or one whose turn ended well, is idle; a stopped or failed one says so.
  const idle = asleep === true || state === "idle" || state === "done";
  const ended = idle ? "Idle" : finished ? STATE_LABELS[state] : undefined;
  const shownRole = chipRole(role, name);
  return (
    <div className={styles.seat}>
      {/* A post shows over a sleeping agent too: a team's members sleep once it finishes. */}
      {bubble === undefined || (asleep === true && posted !== true) ? null : posted === true ? (
        // A new post: it opens in Feed (D-140).
        <button
          type="button"
          className={`${styles.bubble} ${styles.bubblePosted}`}
          style={{ left: position.x, top: position.y - 46 }}
          onClick={() => navigate({ name: "feed" })}
        >
          {bubble}
        </button>
      ) : (
        <div
          className={`${styles.bubble} ${state === "waiting" ? styles.bubbleWaiting : styles.bubbleWork} ${near ? styles.bubbleNear : ""}`}
          style={{ left: position.x, top: position.y - 46 }}
        >
          {bubble}
        </div>
      )}
      <Tooltip.Root>
        <ContextMenu menu={() => agentMenu(id)}>
          <Tooltip.Trigger asChild>
            <button
              id={`agent-${id}`}
              type="button"
              className={`${styles.agent} ${finished || asleep === true ? styles.finished : ""}`}
              style={{
                left: position.x - DESK.width / 2,
                // The face's centre is the agent's point; its plate starts at the desk.
                top: position.y - 18,
                width: DESK.width,
                gap: AGENT_ABOVE - 18,
              }}
              aria-pressed={selected}
              aria-label={`${name}, ${detail.join(", ")}, ${(state === undefined ? STATE_LABELS.idle : STATE_LABELS[state]).toLowerCase()}`}
              onClick={(event) =>
                actions.pick(id, event.shiftKey || event.ctrlKey || event.metaKey)
              }
              onDoubleClick={(event) => {
                if (event.shiftKey || event.ctrlKey || event.metaKey) return;
                actions.open(id, kind);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !actions.onlyPick(id)) return;
                event.preventDefault();
                event.stopPropagation();
                actions.open(id, kind);
              }}
            >
              <Character
                name={name}
                colour={colour}
                state={state}
                selected={selected}
                square={chief}
                focused={focused}
              />
              {/* The desk itself: who sits here, their role, and how they are (D-166). */}
              <span className={styles.plate} style={{ minHeight: DESK.height }}>
                <span className={styles.plateName}>{name}</span>
                {shownRole === undefined ? null : <RoleChip role={shownRole} colour={colour} />}
                {ended === undefined ? null : (
                  <span className={styles.plateState}>
                    {ended}
                    {idle ? (
                      <span className={styles.sleep} aria-hidden>
                        <span className={styles.doze}>z</span>
                        <span className={styles.doze}>z</span>
                      </span>
                    ) : null}
                  </span>
                )}
                {part === undefined ? null : (
                  <span className={styles.deskCount} aria-hidden>
                    {/* One fill, not a segment each, so any number of milestones fits the plate. */}
                    <span className={styles.deskBar}>
                      <i style={{ width: `${(metCount(part) / part.length) * 100}%` }} />
                    </span>
                    <span>{fraction(part)}</span>
                  </span>
                )}
              </span>
            </button>
          </Tooltip.Trigger>
        </ContextMenu>
        <Tooltip.Portal>
          {/* Below, as the work bubble shows above the agent at the same moment. */}
          <Tooltip.Content className={styles.tooltip} side="bottom" sideOffset={6}>
            {where === undefined ? null : <strong>{where}</strong>}
            {detail.map((line, index) => (
              <span key={line}>
                {index === 0 && where === undefined ? null : <br />}
                {line}
              </span>
            ))}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </div>
  );
});

// Folded into the sign; it opens while the room is open or the user stands in it.
function SignUsage({ usage }: { usage: NonNullable<RoomSign["usage"]> }) {
  return (
    <span className={styles.signUsage}>
      <span className={styles.signUsageInner}>
        <strong>{compactCount(usage.total)}</strong> tokens
        {usage.apps.map((app) => (
          <span key={app.name} className={styles.signUsageApp}>
            {app.name} <strong>{compactCount(app.tokens)}</strong>
          </span>
        ))}
      </span>
    </span>
  );
}

// What an empty office will hold: a faded room with one desk, and the one way to fill it.
function SampleRoom({ rect, desk }: { rect: Rect; desk: Point | undefined }) {
  return (
    <div
      className={styles.sampleRoom}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
    >
      <div
        className={styles.sampleText}
        style={{ height: desk === undefined ? undefined : desk.y - rect.y - 24 }}
      >
        <p>Your teams will work here</p>
        <Button variant="primary" onClick={() => navigate({ name: "new-department" })}>
          <Plus size={14} aria-hidden />
          New department
        </Button>
      </div>
      {desk === undefined ? null : (
        <div
          className={`${styles.desk} ${styles.sampleDesk}`}
          style={{
            left: desk.x - rect.x,
            top: desk.y - rect.y,
            width: DESK.width,
            height: DESK.height,
          }}
          aria-hidden
        />
      )}
    </div>
  );
}
