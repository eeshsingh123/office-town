import type { SessionRecord } from "@office-town/contract";
import { isOpen } from "../../store/records.ts";

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}

export interface Seat {
  desk: Point;
  // The centre of the agent sitting at the desk.
  agent: Point;
}

// "sample" is the faded room an empty office shows, with the button that sets up a department.
type RoomKind = "department" | "chief" | "open" | "guest" | "sample";

export const SAMPLE_ROOM = "~sample";

// A department's sub-team: its lead, or the members sharing a role.
interface TeamGroup {
  label: string;
  desks: number;
}

export interface RoomSpec {
  // A department's id, or the kind for the other rooms.
  id: string;
  kind: RoomKind;
  desks: number;
  // Two or more, filled in order; their desks add up to `desks`.
  groups?: TeamGroup[];
  // The first group is the lead's: alone and centred on the top row.
  lead?: boolean;
}

// The area a sub-team's desks share inside its room.
interface Pod {
  label: string;
  desks: number;
  rect: Rect;
}

export interface Room extends RoomSpec {
  rect: Rect;
  // Filled in order.
  seats: Seat[];
  pods?: Pod[];
}

export interface FloorPlan {
  width: number;
  height: number;
  rooms: Room[];
  start: Point;
}

// A desk is its agent's name plate: name, role and how it is (D-166). A long name or role makes
// the plate taller than this.
export const DESK = { width: 136, height: 88 };
// From the agent's centre down to its plate, which starts just under the face.
export const AGENT_ABOVE = 26;
// How near the player must stand to talk to an agent.
export const REACH = 95;
// Dragged rooms land on this grid.
export const GRID = 10;

const MAX_COLUMNS = 3;
const PITCH = { x: 156, y: 170 };
const MARGIN = 30;
// The narrowest floor; a wider pane fits more rooms per row.
const INNER_WIDTH = 780;
const TOP = MARGIN + 20;
const GAP = { x: 40, y: 50 };
// Room for the sign, goal and usage lines above the first desk; the sign sits inside the room.
const DESK_TOP = 184;
// The chief's office holds its plan's progress line, then the chief's bubble (72 above its desk) below it.
const CHIEF_DESK_TOP = 164;
// A department holds its sign and goal line, then each member's work line above its head (72).
const DEPARTMENT_DESK_TOP = 140;
// Where a department's first pod starts: just under its sign and goal line.
const DEPARTMENT_POD_TOP = 64;
// A plate's usual height, the face and the bubble of the desk below it, kept compact (D-166).
const DEPARTMENT_PITCH_Y = 180;
const DESK_BOTTOM = 28;
const CORRIDOR = 90;
// Room for the plan's links between the chief's office and the rooms below.
const CHIEF_GAP = 70;
// So a sign never sits on the room above it.
const ROOM_GAP = 20;

// A pod holds its name and the bubbles above its heads, and room for tall plates below.
const POD = { side: 24, top: 96, bottom: 20, gap: 16 };
// Pods share a row while they fit four desks across, so a lead sits beside a group of three.
const POD_ROW = 4 * PITCH.x + 4 * POD.side + POD.gap;
const POD_ROOM_SIDE = 20;
const MIN_ROOM_WIDTH = PITCH.x + 70;

// The open floor and the guest desk are always placed automatically.
export const movable = (kind: RoomKind) => kind === "department" || kind === "chief";

// Sub-teams as pods, in rows left to right, so a big department reads as its teams.
function placeTeams(spec: RoomSpec, groups: readonly TeamGroup[], at: Point): Room {
  const sized = groups.map((group) => {
    const columns = Math.min(MAX_COLUMNS, Math.max(1, group.desks));
    const rows = Math.ceil(group.desks / columns);
    return {
      group,
      columns,
      width: (columns - 1) * PITCH.x + DESK.width + 2 * POD.side,
      height: POD.top + (rows - 1) * DEPARTMENT_PITCH_Y + DESK.height + POD.bottom,
    };
  });
  const rows: (typeof sized)[] = [];
  for (const [index, pod] of sized.entries()) {
    const row = rows.at(-1);
    const used = row?.reduce((sum, one) => sum + one.width + POD.gap, 0) ?? 0;
    const alone = spec.lead === true && index <= 1;
    if (row !== undefined && !alone && used + pod.width <= POD_ROW) row.push(pod);
    else rows.push([pod]);
  }
  const widthOf = (row: typeof sized) =>
    row.reduce((sum, one) => sum + one.width + POD.gap, -POD.gap);
  const widest = Math.max(...rows.map(widthOf));
  const pods: Pod[] = [];
  const seats: Seat[] = [];
  let y = at.y + DEPARTMENT_POD_TOP;
  for (const row of rows) {
    let x = at.x + POD_ROOM_SIDE + (widest - widthOf(row)) / 2;
    for (const { group, columns, width, height } of row) {
      pods.push({ label: group.label, desks: group.desks, rect: { x, y, width, height } });
      for (let index = 0; index < group.desks; index += 1) {
        const desk = {
          x: x + POD.side + (index % columns) * PITCH.x,
          y: y + POD.top + Math.floor(index / columns) * DEPARTMENT_PITCH_Y,
        };
        seats.push({ desk, agent: { x: desk.x + DESK.width / 2, y: desk.y - AGENT_ABOVE } });
      }
      x += width + POD.gap;
    }
    y += Math.max(...row.map((pod) => pod.height)) + POD.gap;
  }
  const width = Math.max(MIN_ROOM_WIDTH, widest + 2 * POD_ROOM_SIDE);
  const height = y - POD.gap + POD_ROOM_SIDE - at.y;
  return { ...spec, rect: { ...at, width, height }, seats, pods };
}

function placeRoom(spec: RoomSpec, at: Point): Room {
  if (spec.groups !== undefined && spec.groups.length > 1) return placeTeams(spec, spec.groups, at);
  const desks = Math.max(1, spec.desks);
  const columns = Math.min(MAX_COLUMNS, desks);
  // Desks per row, full rows first.
  const rows = Array.from({ length: Math.ceil(desks / columns) }, (_, row) =>
    Math.min(columns, desks - row * columns),
  );
  const department = spec.kind === "department";
  const top = spec.kind === "chief" ? CHIEF_DESK_TOP : department ? DEPARTMENT_DESK_TOP : DESK_TOP;
  const pitchY = department ? DEPARTMENT_PITCH_Y : PITCH.y;
  const width = columns * PITCH.x + 70;
  const height = top + (rows.length - 1) * pitchY + DESK.height + DESK_BOTTOM;
  // Each row centred in the room.
  const seats = rows.flatMap((count, row) => {
    const left = at.x + (width - ((count - 1) * PITCH.x + DESK.width)) / 2;
    return Array.from({ length: count }, (_, index) => {
      const desk = { x: left + index * PITCH.x, y: at.y + top + row * pitchY };
      return { desk, agent: { x: desk.x + DESK.width / 2, y: desk.y - AGENT_ABOVE } };
    });
  });
  return { ...spec, rect: { ...at, width, height }, seats };
}

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width + ROOM_GAP &&
    b.x < a.x + a.width + ROOM_GAP &&
    a.y < b.y + b.height + ROOM_GAP &&
    b.y < a.y + a.height + ROOM_GAP
  );
}

const bottomOf = (rooms: readonly Room[]) =>
  Math.max(0, ...rooms.map(({ rect }) => rect.y + rect.height));

const shifted = (room: Room, by: number): Room => {
  const move = <T extends Point>(point: T): T => ({ ...point, x: point.x + by });
  return {
    ...room,
    rect: move(room.rect),
    seats: room.seats.map(({ desk, agent }) => ({ desk: move(desk), agent: move(agent) })),
    ...(room.pods === undefined
      ? {}
      : { pods: room.pods.map((pod) => ({ ...pod, rect: move(pod.rect) })) }),
  };
};

// A row centred under the chief, its rooms as tall as its tallest, so the rows read as a grid.
// A row that would then touch a room placed before stays as packed.
function settle(row: readonly Room[], placed: readonly Room[], inner: number): Room[] {
  const first = row[0];
  const last = row.at(-1);
  if (first === undefined || last === undefined) return [];
  const used = last.rect.x + last.rect.width - first.rect.x;
  const by = Math.round(MARGIN + (inner - used) / 2 - first.rect.x);
  const height = Math.max(...row.map(({ rect }) => rect.height));
  const settled = row.map((room) => {
    const moved = by > 0 ? shifted(room, by) : room;
    return { ...moved, rect: { ...moved.rect, height } };
  });
  const clear = settled.every((room) => !placed.some((other) => overlaps(room.rect, other.rect)));
  return clear ? settled : [...row];
}

// Where each row starts: as few rows as fit, with the rooms shared evenly and fuller rows first,
// so the floor reads as a tree under the chief: four rooms as two and two, not three and one.
function rowStarts(specs: readonly RoomSpec[], inner: number): Set<number> {
  const widths = specs.map((spec) => placeRoom(spec, { x: 0, y: 0 }).rect.width);
  const fits = (from: number, to: number) =>
    to - from === 1 ||
    widths.slice(from, to).reduce((sum, width) => sum + width + GAP.x, -GAP.x) <= inner;
  for (let count = 1; count < specs.length; count += 1) {
    const starts: number[] = [];
    let from = 0;
    for (let row = 0; row < count && from < specs.length; row += 1) {
      const size = Math.ceil((specs.length - from) / (count - row));
      if (!fits(from, from + size)) break;
      starts.push(from);
      from += size;
    }
    if (from === specs.length) return new Set(starts);
  }
  return new Set(specs.keys());
}

// Rows left to right from `top`, stepping past rooms already placed, then each row settled. With
// nothing placed yet, rows break where rowStarts says.
function pack(
  specs: readonly RoomSpec[],
  placed: readonly Room[],
  top: number,
  inner: number,
): Room[] {
  const rooms: Room[] = [];
  let at = { x: MARGIN, y: top };
  let rowBottom = top;
  const starts = placed.length === 0 ? rowStarts(specs, inner) : new Set<number>();
  for (const [index, spec] of specs.entries()) {
    if (starts.has(index) && at.x > MARGIN) at = { x: MARGIN, y: rowBottom + GAP.y };
    let room = placeRoom(spec, at);
    for (;;) {
      if (at.x > MARGIN && room.rect.x + room.rect.width > MARGIN + inner) {
        at = { x: MARGIN, y: rowBottom + GAP.y };
      } else {
        const blocker = [...placed, ...rooms].find((other) => overlaps(room.rect, other.rect));
        if (blocker === undefined) break;
        rowBottom = Math.max(rowBottom, blocker.rect.y + blocker.rect.height);
        at = { x: blocker.rect.x + blocker.rect.width + GAP.x, y: at.y };
      }
      room = placeRoom(spec, at);
    }
    rooms.push(room);
    rowBottom = Math.max(rowBottom, room.rect.y + room.rect.height);
    at = { x: room.rect.x + room.rect.width + GAP.x, y: at.y };
  }
  const rows = Map.groupBy(rooms, (room) => room.rect.y);
  return [...rows.values()].flatMap((row) => settle(row, placed, inner));
}

// A dragged room stays put unless an earlier moved room took the spot; other rooms step past moved ones.
// The open floor and guest desk come last, so a moved room never covers them. `paneWidth` is the
// width the floor is shown in; rooms fill it, never narrower than INNER_WIDTH.
export function floorPlan(
  specs: readonly RoomSpec[],
  positions: Readonly<Record<string, Point>> = {},
  paneWidth = 0,
): FloorPlan {
  const inner = Math.max(INNER_WIDTH, paneWidth - MARGIN * 2);
  const floorWidth = MARGIN * 2 + inner;
  const movedTo = (spec: RoomSpec) => (movable(spec.kind) ? positions[spec.id] : undefined);
  const rooms: Room[] = [];
  for (const spec of specs) {
    const at = movedTo(spec);
    if (at === undefined) continue;
    const room = placeRoom(spec, at);
    if (!rooms.some((other) => overlaps(room.rect, other.rect))) rooms.push(room);
  }
  const moved = new Set(rooms.map((room) => room.id));
  const homes: Room[] = [];
  let top = TOP;
  const chief = specs.find((spec) => spec.kind === "chief");
  if (chief !== undefined) {
    const { width } = placeRoom(chief, { x: 0, y: top }).rect;
    const office = placeRoom(chief, { x: (floorWidth - width) / 2, y: top });
    homes.push(office);
    top += office.rect.height + CHIEF_GAP;
  }
  homes.push(
    ...pack(
      specs.filter((spec) => spec.kind === "department"),
      [],
      top,
      inner,
    ),
  );
  const displaced: RoomSpec[] = [];
  for (const home of homes.filter((one) => !moved.has(one.id))) {
    if (rooms.some((room) => overlaps(room.rect, home.rect))) displaced.push(home);
    else rooms.push(home);
  }
  rooms.push(...pack(displaced, rooms, top, inner));
  const fixed = specs.filter((spec) => !movable(spec.kind));
  rooms.push(...pack(fixed, rooms, rooms.length === 0 ? top : bottomOf(rooms) + GAP.y, inner));
  const bottom = Math.max(top, bottomOf(rooms));
  const order = new Map(specs.map((spec, index) => [spec.id, index]));
  rooms.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return {
    width: Math.max(floorWidth, ...rooms.map(({ rect }) => rect.x + rect.width + MARGIN)),
    height: bottom + CORRIDOR,
    rooms,
    start: { x: floorWidth / 2, y: bottom + CORRIDOR / 2 },
  };
}

// None when the spot is taken, so the room stays at the last free spot it passed.
export function dragTarget(
  room: Rect,
  to: Point,
  others: readonly Rect[],
  floor: { width: number; height: number },
): Point | undefined {
  const snap = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(Math.round(value / GRID) * GRID, max));
  const at = {
    x: snap(to.x, GRID, Math.floor((floor.width - room.width) / GRID) * GRID),
    y: snap(to.y, 2 * GRID, Math.floor((floor.height - room.height) / GRID) * GRID),
  };
  return others.some((other) => overlaps({ ...room, ...at }, other)) ? undefined : at;
}

export function clampToFloor(point: Point, plan: FloorPlan, margin = 22): Point {
  return {
    x: Math.min(Math.max(point.x, margin), plan.width - margin),
    y: Math.min(Math.max(point.y, margin), plan.height - margin),
  };
}

export const contains = (rect: Rect, { x, y }: Point) =>
  x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;

export function roomAt(point: Point, plan: FloorPlan): Room | undefined {
  return plan.rooms.find((room) => contains(room.rect, point));
}

export function withinReach<T extends { position: Point }>(player: Point, agents: T[]) {
  let nearest: T | undefined;
  let distance = REACH;
  for (const agent of agents) {
    const away = Math.hypot(agent.position.x - player.x, agent.position.y - player.y);
    if (away <= distance) {
      nearest = agent;
      distance = away;
    }
  }
  return nearest;
}

export function rectFrom(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

export function inRect<T extends { position: Point }>(rect: Rect, agents: T[]): T[] {
  return agents.filter(({ position }) => contains(rect, position));
}

// The floor shows the agents at work or waiting, and those that finished today; older ones are
// under Tasks.
export function onTheFloor(latest: SessionRecord, waiting: boolean, now = new Date()): boolean {
  if (waiting || isOpen(latest)) return true;
  return new Date(latest.endedAt ?? latest.createdAt).toDateString() === now.toDateString();
}
