import type { RoleSettings } from "@office-town/contract";
import { Plus } from "lucide-react";
import { useState } from "react";
import { nameOf as agentName } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { NoMatch } from "../../ui/EmptyState.tsx";
import { FilterBar } from "../../ui/FilterBar.tsx";
import { Pill } from "../../ui/Pill.tsx";
import { chipRole, RoleChip } from "../../ui/RoleChip.tsx";
import { SearchBox } from "../../ui/SearchBox.tsx";
import { ModelChip } from "../new-task/ModelChip.tsx";
import { useModels } from "../profiles/model-line.ts";
import { effortLabel, findModel, modelName } from "../profiles/model-name.ts";
import { ProviderLogo } from "../providers/ProviderLogo.tsx";
import { EffortSelect } from "./EffortSelect.tsx";
import { PersonDialog } from "./PersonDialog.tsx";
import styles from "./TeamPeople.module.css";
import { pairUp, personChanges } from "./team-changes.ts";
import {
  blankPerson,
  groupOf,
  LEAD_COLOUR,
  memberColour,
  type PersonForm,
  type TeamForm,
} from "./team-form.ts";

type Mark = { kind: "added" } | { kind: "changed"; was?: RoleSettings } | { kind: "removed" };

const MARK: Record<Mark["kind"], { word: string; tone: "ok" | "accent" | "bad" }> = {
  added: { word: "Added", tone: "ok" },
  changed: { word: "Changed", tone: "accent" },
  removed: { word: "Removed", tone: "bad" },
};

// A list this long gets a search box.
const SEARCH_FROM = 8;

interface TeamPeopleProps {
  team: TeamForm;
  onChange: (team: TeamForm) => void;
  // For a new person.
  defaults: RoleSettings;
  // The team as saved: until Save, rows say what changed (D-158).
  saved?: TeamForm | undefined;
  // Set for a department that exists, so its members' files show.
  departmentId?: string | undefined;
  workspaceId?: string | undefined;
  // Opened at first: a person by key, or a new person, as a link to a member asks.
  opening?: number | "new" | undefined;
}

// Lead first, then each group in the order it first appears; people in no group come last once
// there are groups (D-156).
function sectionsOf<T extends Pick<PersonForm, "group">>(people: readonly T[]) {
  const sections = new Map<string, T[]>();
  for (const person of people) {
    const name = groupOf(person) ?? "";
    sections.set(name, [...(sections.get(name) ?? []), person]);
  }
  const named = [...sections.entries()].filter(([name]) => name !== "");
  const loose = sections.get("") ?? [];
  if (named.length === 0) return [{ name: undefined, people: loose }];
  return [
    ...named.map(([name, list]) => ({ name, people: list })),
    ...(loose.length === 0 ? [] : [{ name: "Not in a group", people: loose }]),
  ];
}

// The department's people in one list: tick rows to change their model together, click a person
// to edit them in a dialog.
export function TeamPeople({
  team,
  onChange,
  defaults,
  saved,
  departmentId,
  workspaceId,
  opening,
}: TeamPeopleProps) {
  const agents = useApp((state) => state.agents);
  const everyone = [team.lead, ...team.members];
  const modelsOf = useModels([
    ...everyone.map((one) => one.settings),
    ...(saved === undefined ? [] : [saved.lead, ...saved.members].map((one) => one.settings)),
  ]);
  const [ticked, setTicked] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  const [bulk, setBulk] = useState<RoleSettings>();
  const [editing, setEditing] = useState<{ person: PersonForm; isNew: boolean } | undefined>(() => {
    if (opening === "new") return { person: blankPerson(defaults), isNew: true };
    const person = [team.lead, ...team.members].find((one) => one.key === opening);
    return person === undefined ? undefined : { person, isNew: false };
  });
  const selected = everyone.filter((one) => ticked.includes(one.key));
  const shared = bulk ?? selected[0]?.settings ?? defaults;
  const groups = [...new Set(team.members.flatMap((one) => groupOf(one) ?? []))];

  const marks = new Map<number, Mark>();
  const removed: PersonForm[] = [];
  if (saved !== undefined) {
    const named = (settings: RoleSettings) => settings.model ?? "";
    const pairs = [[saved.lead, team.lead] as const, ...pairUp(saved.members, team.members)];
    for (const [old, now] of pairs) {
      if (now === undefined) {
        if (old !== undefined) removed.push(old);
      } else if (old === undefined) marks.set(now.key, { kind: "added" });
      else if (personChanges(old, now, named).length > 0) {
        const moved =
          old.settings.harness !== now.settings.harness ||
          old.settings.model !== now.settings.model;
        marks.set(now.key, { kind: "changed", ...(moved ? { was: old.settings } : {}) });
      }
    }
  }

  const nameOf = (settings: RoleSettings) =>
    modelName(modelsOf(settings), settings.model) ?? "Default model";
  const colourOf = (person: PersonForm, index: number) => {
    const own = person.agentId === undefined ? undefined : agents[person.agentId]?.colour;
    return own ?? (person === team.lead ? LEAD_COLOUR : memberColour(index));
  };

  const toggle = (key: number) => {
    setTicked(ticked.includes(key) ? ticked.filter((one) => one !== key) : [...ticked, key]);
    if (ticked.length === 0) setBulk(undefined);
  };
  // A kept person shows their own name; a new one the name drafted for them.
  const ownName = (person: PersonForm) => {
    const kept = person.agentId === undefined ? undefined : agents[person.agentId];
    return (kept === undefined ? undefined : agentName(kept)) ?? person.name?.trim();
  };
  const words = query.trim().toLowerCase();
  const matches = (person: PersonForm) =>
    `${ownName(person) ?? ""} ${person.role} ${person.purpose}`.toLowerCase().includes(words);
  // Ticking everyone while searching ticks those in sight, and leaves the others as they were.
  const inSight = everyone.filter(matches).map((one) => one.key);
  const allTicked = inSight.length > 0 && inSight.every((key) => ticked.includes(key));
  const toggleAll = () => {
    const others = ticked.filter((key) => !inSight.includes(key));
    setTicked(allTicked ? others : [...others, ...inSight]);
    setBulk(undefined);
  };
  const clear = () => {
    setTicked([]);
    setBulk(undefined);
  };
  const apply = () => {
    const change = (person: PersonForm): PersonForm =>
      ticked.includes(person.key)
        ? { ...person, settings: { ...shared, environment: person.settings.environment } }
        : person;
    onChange({ ...team, lead: change(team.lead), members: team.members.map(change) });
    clear();
  };
  const save = (person: PersonForm) => {
    if (person.key === team.lead.key) onChange({ ...team, lead: person });
    else if (team.members.some((one) => one.key === person.key)) {
      onChange({
        ...team,
        members: team.members.map((one) => (one.key === person.key ? person : one)),
      });
    } else onChange({ ...team, members: [...team.members, person] });
    setEditing(undefined);
  };
  const remove = (person: PersonForm) => {
    onChange({ ...team, members: team.members.filter((one) => one.key !== person.key) });
    setTicked(ticked.filter((one) => one !== person.key));
    setEditing(undefined);
  };

  const someTicked = ticked.length > 0 && !allTicked;

  const row = (person: PersonForm, index: number, gone = false) => {
    const lead = person.key === team.lead.key && !gone;
    const mark: Mark | undefined = gone ? { kind: "removed" } : marks.get(person.key);
    const role = person.role.trim() || (lead ? "Lead" : "New member");
    const name = ownName(person) || role;
    const colour = colourOf(person, index);
    // The role stands out softly; a name that already says it is not repeated (D-170).
    const own = chipRole(role, name);
    const chip = lead
      ? own === undefined || own === "Lead"
        ? chipRole("Lead", name)
        : `Lead, ${own}`
      : own;
    const on = ticked.includes(person.key);
    const free = findModel(modelsOf(person.settings) ?? [], person.settings.model ?? "")?.access;
    const was = mark?.kind === "changed" ? mark.was : undefined;
    return (
      <li
        key={`${gone ? "gone" : "here"}-${person.key}`}
        className={styles.row}
        data-selected={on}
        data-removed={gone}
      >
        <span className={styles.tick}>
          {gone ? null : (
            <input
              type="checkbox"
              className={styles.check}
              checked={on}
              aria-label={`Select ${name}`}
              onChange={() => toggle(person.key)}
            />
          )}
        </span>
        <button
          type="button"
          className={styles.who}
          disabled={gone}
          aria-label={gone ? undefined : `Edit ${name}`}
          onClick={() => setEditing({ person, isNew: false })}
        >
          <Avatar name={name} colour={colour} size={32} />
          <span className={styles.whoText}>
            <span className={styles.name}>
              <strong className={styles.role}>{name}</strong>
              {mark === undefined ? null : (
                <Pill tone={MARK[mark.kind].tone}>{MARK[mark.kind].word}</Pill>
              )}
            </span>
            <span className={styles.roleLine}>
              {chip === undefined ? null : <RoleChip role={chip} colour={colour} />}
              {person.purpose.trim() === "" ? null : (
                <span className={styles.purpose} title={person.purpose}>
                  {person.purpose}
                </span>
              )}
            </span>
          </span>
        </button>
        <span className={styles.model}>
          <ProviderLogo harness={person.settings.harness} size="sm" />
          <span className={styles.modelText}>
            <span className={styles.modelName}>{nameOf(person.settings)}</span>
            {was === undefined ? null : (
              <span className={styles.was}>
                <span className="visually-hidden">was </span>
                {nameOf(was)}
              </span>
            )}
          </span>
          {free === "free" ? <Pill tone="ok">Free</Pill> : null}
        </span>
        <span className={styles.effort}>
          {person.settings.effort === undefined ? "Default" : effortLabel(person.settings.effort)}
        </span>
      </li>
    );
  };

  const indexOf = (person: PersonForm) => team.members.indexOf(person);
  const sections = sectionsOf([...team.members, ...removed].filter(matches));
  const leadShown = matches(team.lead);

  return (
    <section className={styles.people} aria-labelledby="team-people">
      <div className={styles.head}>
        <h3 id="team-people" className={styles.title}>
          People
        </h3>
        <Button onClick={() => setEditing({ person: blankPerson(defaults), isNew: true })}>
          <Plus size={15} aria-hidden />
          Add person
        </Button>
      </div>

      {everyone.length < SEARCH_FROM && query === "" ? null : (
        <FilterBar>
          <SearchBox value={query} onChange={setQuery} label="Search people" />
        </FilterBar>
      )}

      {ticked.length === 0 ? null : (
        <div className={styles.bulk} role="toolbar" aria-label="Change selected people">
          <span className={styles.count} aria-live="polite">
            {ticked.length} selected
          </span>
          <ModelChip
            value={shared}
            recent={[]}
            onChange={(next) => setBulk(next)}
            triggerClassName={styles.select}
            showEffort={false}
          />
          <EffortSelect
            label="Effort for selected"
            value={shared}
            className={styles.select}
            onChange={(effort) => {
              const { effort: _, ...rest } = shared;
              setBulk(effort === undefined ? rest : { ...rest, effort });
            }}
          />
          <Button variant="primary" onClick={apply}>
            Apply
          </Button>
          <Button variant="ghost" onClick={clear}>
            Clear
          </Button>
        </div>
      )}

      <div className={styles.list}>
        <div className={styles.columns}>
          <span className={styles.tick}>
            <input
              type="checkbox"
              className={styles.check}
              checked={allTicked}
              ref={(box) => {
                if (box !== null) box.indeterminate = someTicked;
              }}
              aria-label="Select everyone"
              onChange={toggleAll}
            />
          </span>
          <span>Person</span>
          <span>Model</span>
          <span>Effort</span>
        </div>
        {leadShown ? <ul className={styles.rows}>{row(team.lead, 0)}</ul> : null}
        {sections.map((section) => (
          <div key={section.name ?? ""}>
            {section.name === undefined ? null : <h4 className={styles.group}>{section.name}</h4>}
            <ul className={styles.rows}>
              {section.people.map((person) =>
                row(person, indexOf(person), removed.includes(person)),
              )}
            </ul>
          </div>
        ))}
      </div>
      {leadShown || sections.length > 0 ? null : (
        <NoMatch title="Nobody matches" hint="Try another name or role." />
      )}

      {editing === undefined ? null : (
        <PersonDialog
          key={editing.person.key}
          person={editing.person}
          isNew={editing.isNew}
          isLead={editing.person.key === team.lead.key}
          colour={colourOf(editing.person, Math.max(0, indexOf(editing.person)))}
          groups={groups}
          departmentId={departmentId}
          workspaceId={workspaceId}
          onSave={save}
          onRemove={() => remove(editing.person)}
          onDuplicate={(copy) => {
            onChange({ ...team, members: [...team.members, copy] });
            setEditing({ person: copy, isNew: false });
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
    </section>
  );
}
