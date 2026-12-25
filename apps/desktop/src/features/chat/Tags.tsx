import { type AgentRecord, type ConnectorRecord, shownName } from "@office-town/contract";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useApp } from "../../store/app-store.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { useActiveOptionInView } from "../../ui/active-option.ts";
import { Markdown } from "../../ui/Markdown.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { type AppHolder, usableBy } from "../connectors/connectors.ts";
import pickerStyles from "../library/Library.module.css";
import { type Mention, mentionAt } from "../new-task/targets.ts";
import styles from "./Tags.module.css";

// An app is tagged by its name after "@"; a person by their handle, the name a lead's tools take.
export type Tag =
  | { kind: "app"; name: string }
  | { kind: "person"; handle: string; name: string; colour: string; about: string | undefined };

export const tagOf = (name: string) => `@${name}`;
const writtenOf = (tag: Tag) => (tag.kind === "app" ? tagOf(tag.name) : tag.handle);
const keyOf = (tag: Tag) => (tag.kind === "app" ? `app:${tag.name}` : tag.handle);
export const appTags = (names: readonly string[]): Tag[] =>
  names.map((name) => ({ kind: "app", name }));

const uniqueNames = (connectors: readonly ConnectorRecord[]) =>
  [...new Set(connectors.map(({ setup }) => setup.name))].toSorted((a, b) => a.localeCompare(b));

// The apps the agent can use now, each once.
export function useTaggableApps(holder: AppHolder | undefined): string[] {
  const connectors = useApp((state) => state.connectors);
  return holder === undefined ? [] : uniqueNames(usableBy(Object.values(connectors), holder));
}

const personTag = (agent: AgentRecord, about: string | undefined): Tag => ({
  kind: "person",
  handle: agent.name,
  name: shownName(agent),
  colour: agent.colour,
  about,
});

// The people an agent can hand work to: a lead's team, the chief's departments, or the workers in
// a team task it leads. Anyone else hands no work, so they get none.
export function usePeopleToTag(agent: AgentRecord | undefined, taskId?: string): Tag[] {
  const agents = useApp((state) => state.agents);
  const departments = useApp((state) => state.departments);
  const chiefId = useApp((state) => state.chiefId);
  const sessions = useApp((state) => state.sessions);
  const task = useApp((state) => (taskId === undefined ? undefined : state.tasks[taskId]?.task));
  return useMemo(() => {
    if (agent === undefined) return [];
    const everyone = Object.values(agents).filter(
      (other) => other.guest !== true && other.id !== agent.id,
    );
    const departmentOf = (other: AgentRecord) =>
      other.departmentId === undefined ? undefined : departments[other.departmentId];
    if (agent.id === chiefId) {
      return everyone
        .filter((other) => departmentOf(other) !== undefined)
        .map((other) => ({ other, department: departmentOf(other) }))
        .toSorted(
          (a, b) =>
            (a.department?.name ?? "").localeCompare(b.department?.name ?? "") ||
            Number(b.department?.leadAgentId === b.other.id) -
              Number(a.department?.leadAgentId === a.other.id) ||
            shownName(a.other).localeCompare(shownName(b.other)),
        )
        .map(({ other, department }) =>
          personTag(other, `${other.role ?? "Member"} in ${department?.name ?? ""}`),
        );
    }
    const led = Object.values(departments).find(
      (department) => department.leadAgentId === agent.id,
    );
    const team =
      led !== undefined
        ? everyone.filter((other) => other.departmentId === led.id)
        : task?.leadAgentId === agent.id
          ? everyone.filter((other) =>
              Object.values(sessions).some(
                (session) => session.taskId === task.id && session.agentId === other.id,
              ),
            )
          : [];
    return team
      .toSorted((a, b) => shownName(a).localeCompare(shownName(b)))
      .map((other) => personTag(other, other.role));
  }, [agent, agents, departments, chiefId, sessions, task]);
}

// Every person, to show the handles an agent writes, such as a lead naming its worker.
export function useKnownPeople(): Tag[] {
  const agents = useApp((state) => state.agents);
  return useMemo(() => Object.values(agents).map((agent) => personTag(agent, undefined)), [agents]);
}

// An agent's words, with the people it names, such as a lead's @maya-patel, in their colours.
export function PeopleMarkdown({ text }: { text: string }) {
  const people = useKnownPeople();
  return <Markdown text={text} renderText={(words) => <TaggedText text={words} tags={people} />} />;
}

// Every app and person, to show tags in messages already sent.
export function useKnownTags(): Tag[] {
  const connectors = useApp((state) => state.connectors);
  const agents = useApp((state) => state.agents);
  return useMemo(
    () => [
      ...appTags(uniqueNames(Object.values(connectors))),
      ...Object.values(agents).map((agent) => personTag(agent, undefined)),
    ],
    [connectors, agents],
  );
}

type TagPart = { text: string } | { tag: Tag; text: string } | { blank: string };

// "@" at the start or after anything but a letter, digit, dot, dash or underscore, such as a space
// or "(", so an
// address such as "me@site" never reads as a tag. Then a known tag, and nothing that carries it on.
// Longest first, so "@Google Drive" is not read as "@Google", nor "@ana-li-2" as "@ana-li".
function splitTags(text: string, tags: readonly Tag[], blanks: readonly string[] = []): TagPart[] {
  if (blanks.length === 0 && (tags.length === 0 || !text.includes("@"))) return [{ text }];
  const longest = tags
    .map((tag) => ({ tag, written: writtenOf(tag).toLowerCase() }))
    .toSorted((a, b) => b.written.length - a.written.length);
  const parts: TagPart[] = [];
  let plain = "";
  let index = 0;
  while (index < text.length) {
    const blank = blanks.find((one) => text.startsWith(one, index));
    if (blank !== undefined) {
      if (plain !== "") parts.push({ text: plain });
      plain = "";
      parts.push({ blank });
      index += blank.length;
      continue;
    }
    const before = index === 0 ? " " : (text[index - 1] ?? " ");
    const found =
      text[index] === "@" && !/[\p{L}\p{N}._-]/u.test(before)
        ? longest.find(({ tag, written }) => {
            const end = index + written.length;
            const next = text[end] ?? "";
            const goesOn = tag.kind === "app" ? /[\p{L}\p{N}]/u : /[\p{L}\p{N}-]/u;
            return text.slice(index, end).toLowerCase() === written && !goesOn.test(next);
          })
        : undefined;
    if (found === undefined) {
      plain += text[index];
      index += 1;
      continue;
    }
    if (plain !== "") parts.push({ text: plain });
    plain = "";
    const said = text.slice(index, index + found.written.length);
    parts.push({ tag: found.tag, text: said });
    index += said.length;
  }
  if (plain !== "") parts.push({ text: plain });
  return parts;
}

const colourOf = (colour: string) => ({ "--colour": colour }) as CSSProperties;

// A tag in a message already sent: an app's logo and name, or a person's name in their colour.
export function TaggedText({ text, tags }: { text: string; tags: readonly Tag[] }) {
  return (
    <>
      {splitTags(text, tags).map((part, index) => {
        if (!("tag" in part)) return "text" in part ? part.text : part.blank;
        const { tag } = part;
        return tag.kind === "app" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts never move
          <span key={index} className={styles.tag}>
            <AppLogo app={tag.name} size="sm" />
            {tag.name}
          </span>
        ) : (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: parts never move
            key={index}
            className={styles.person}
            style={colourOf(tag.colour)}
            title={tag.handle}
          >
            {tag.name}
          </span>
        );
      })}
    </>
  );
}

// The same text drawn under the box, so each tag shows as a highlight: an app's logo over its "@",
// a person's handle in their colour. The box's own text turns clear only while a tag is in it,
// keeping its caret and selection.
export function TagLayer({
  field,
  text,
  tags,
  blanks,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  text: string;
  tags: readonly Tag[];
  // Parts of a starter still to fill in, marked the same way.
  blanks?: readonly string[];
}) {
  const layer = useRef<HTMLDivElement>(null);
  const parts = splitTags(text, tags, blanks);
  const tagged = parts.some((part) => !("text" in part) || "tag" in part);

  // The box comes after this layer, so on the first draw it is not there yet.
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => setReady(true), []);

  // Clear text on top, drawn text under it: the box keeps its caret, selection and typing.
  useLayoutEffect(() => {
    const box = field.current;
    if (box === null || !ready || !tagged) return;
    box.style.position = "relative";
    box.style.color = "transparent";
    box.style.caretColor = "var(--text)";
    return () => {
      box.style.position = "";
      box.style.color = "";
      box.style.caretColor = "";
    };
  }, [field, ready, tagged]);

  useLayoutEffect(() => {
    const box = field.current;
    const under = layer.current;
    if (box === null || under === null) return;
    const place = () => {
      const style = getComputedStyle(box);
      for (const key of [
        "font",
        "letterSpacing",
        "lineHeight",
        "paddingTop",
        "paddingRight",
        "paddingBottom",
        "paddingLeft",
        "tabSize",
      ] as const) {
        under.style[key] = style[key];
      }
      // Inside the box's border and scroll bar, so lines wrap where the box wraps them.
      under.style.top = `${box.offsetTop + box.clientTop}px`;
      under.style.left = `${box.offsetLeft + box.clientLeft}px`;
      under.style.width = `${box.clientWidth}px`;
      under.style.height = `${box.clientHeight}px`;
      under.scrollTop = box.scrollTop;
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(box);
    box.addEventListener("scroll", place);
    return () => {
      resized.disconnect();
      box.removeEventListener("scroll", place);
    };
  });

  if (!tagged) return null;
  return (
    <div ref={layer} className={styles.layer} aria-hidden>
      {parts.map((part, index) => {
        if ("blank" in part) {
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: redrawn whole with the text
            <mark key={index} className={styles.blank}>
              <i>{"{"}</i>
              {part.blank.slice(1, -1)}
              <i>{"}"}</i>
            </mark>
          );
        }
        if (!("tag" in part)) {
          // biome-ignore lint/suspicious/noArrayIndexKey: redrawn whole with the text
          return <span key={index}>{part.text}</span>;
        }
        const { tag } = part;
        return tag.kind === "app" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: redrawn whole with the text
          <mark key={index} className={styles.mark}>
            <span className={styles.at}>
              @
              <span className={styles.atLogo}>
                <AppLogo app={tag.name} size="sm" />
              </span>
            </span>
            {part.text.slice(1)}
          </mark>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: redrawn whole with the text
          <mark key={index} className={styles.personMark} style={colourOf(tag.colour)}>
            {part.text}
          </mark>
        );
      })}
      {/* A last empty line still takes its height. */}
      {"​"}
    </div>
  );
}

const wordStarts = (text: string, query: string) =>
  text
    .toLowerCase()
    .split(/[\s-]+/)
    .some((word) => word.startsWith(query));

// How well a tag fits what was typed after "@": 0 is best, undefined is no fit. A person's handle
// first, then their name, then their role; a role only from a word's start, so "@ve" finds Vera
// and never "developer".
function fitOf(tag: Tag, query: string): number | undefined {
  if (query === "") return 0;
  if (tag.kind === "app") return tag.name.toLowerCase().includes(query) ? 1 : undefined;
  if (tag.handle.slice(1).startsWith(query)) return 0;
  if (wordStarts(tag.name, query)) return 1;
  if (tag.about !== undefined && wordStarts(tag.about, query)) return 2;
  return undefined;
}

interface TagPickerOptions {
  tags: readonly Tag[];
  text: string;
  setText: (text: string) => void;
  field: RefObject<HTMLTextAreaElement | null>;
}

// "@" in a message box lists the people the agent hands work to and the apps it can use; picking
// one writes its tag.
export function useTagPicker({ tags, text, setText, field }: TagPickerOptions) {
  const [found, setFound] = useState<Mention>();
  const [highlight, setHighlight] = useState(0);
  const listId = useId();
  const matching = (mention: Mention) => {
    const fitting = tags.flatMap((tag) => {
      const fit = fitOf(tag, mention.query);
      return fit === undefined ? [] : [{ tag, fit }];
    });
    // People first, as the list shows them, then each kind by how well it fits; a stable sort
    // keeps the given order among equals.
    return fitting
      .toSorted(
        (a, b) => Number(a.tag.kind === "app") - Number(b.tag.kind === "app") || a.fit - b.fit,
      )
      .map(({ tag }) => tag);
  };
  const listed = found === undefined ? [] : matching(found);
  const active = Math.min(highlight, listed.length - 1);

  const pick = (tag: Tag) => {
    const element = field.current;
    if (found === undefined || element === null) return;
    const caret = element.selectionStart;
    const written = `${writtenOf(tag)} `;
    setText(text.slice(0, found.start) + written + text.slice(caret));
    setFound(undefined);
    element.focus();
    const at = found.start + written.length;
    requestAnimationFrame(() => element.setSelectionRange(at, at));
  };

  // An "@" with nothing to match, such as in an email address, never opens an empty list.
  const onInput = (value: string, caret: number) => {
    const mention = mentionAt(value, caret);
    setFound(mention?.kind === "@" && matching(mention).length > 0 ? mention : undefined);
    setHighlight(0);
  };

  // True when the key belonged to the list.
  const onKeyDown = (event: KeyboardEvent): boolean => {
    if (listed.length === 0) return false;
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step !== 0) setHighlight((active + step + listed.length) % listed.length);
    else if (event.key === "Enter" || event.key === "Tab") {
      const tag = listed[active];
      if (tag !== undefined) pick(tag);
    } else if (event.key === "Escape") setFound(undefined);
    else return false;
    event.preventDefault();
    return true;
  };

  const open = listed.length > 0;
  useActiveOptionInView(open ? `${listId}-${active}` : undefined);
  const option = (tag: Tag, index: number) => (
    <button
      key={keyOf(tag)}
      id={`${listId}-${index}`}
      type="button"
      tabIndex={-1}
      role="option"
      aria-selected={index === active}
      className={pickerStyles.pickerOption}
      // Keeps the caret in the box.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => pick(tag)}
    >
      {tag.kind === "app" ? (
        <>
          <AppLogo app={tag.name} size="sm" />
          <span className={pickerStyles.nameText}>
            <b>{tag.name}</b>
          </span>
        </>
      ) : (
        <>
          <Avatar name={tag.name} colour={tag.colour} size={22} />
          <span className={pickerStyles.nameText}>
            <b>{tag.name}</b>
            <span>{tag.about === undefined ? tag.handle : `${tag.about}, ${tag.handle}`}</span>
          </span>
        </>
      )}
    </button>
  );
  const firstApp = listed.findIndex((tag) => tag.kind === "app");
  const people = firstApp === -1 ? listed : listed.slice(0, firstApp);
  const apps = firstApp === -1 ? [] : listed.slice(firstApp);
  const heading = (title: string) => (
    <div className={pickerStyles.pickerHeading} role="presentation">
      {title}
    </div>
  );
  const list: ReactNode = open ? (
    <div id={listId} className={pickerStyles.picker} role="listbox" aria-label="Tags">
      {people.length === 0 ? null : heading("People")}
      {people.map(option)}
      {apps.length === 0 ? null : heading("Apps")}
      {apps.map((tag, index) => option(tag, people.length + index))}
    </div>
  ) : null;
  return {
    open,
    onInput,
    onKeyDown,
    close: () => setFound(undefined),
    comboboxProps: {
      role: "combobox",
      "aria-autocomplete": "list" as const,
      "aria-expanded": open,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open ? `${listId}-${active}` : undefined,
    },
    list,
  };
}
