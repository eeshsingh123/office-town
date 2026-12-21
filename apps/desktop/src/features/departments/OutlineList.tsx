import { Avatar } from "../../ui/Avatar.tsx";
import styles from "./NewDepartment.module.css";
import {
  type DepartmentForm,
  groupOf,
  LEAD_COLOUR,
  memberColour,
  type PersonForm,
} from "./team-form.ts";

function Person({ person, colour }: { person: PersonForm; colour: string }) {
  const role = person.role.trim() || "New member";
  return (
    <li>
      <Avatar name={role} colour={colour} size={32} />
      <span className={styles.outlineText}>
        <strong>{role}</strong>
        {person.purpose.trim() === "" ? null : <span>{person.purpose}</span>}
      </span>
    </li>
  );
}

// The groups and roles of a big team, before its instructions are written (D-157).
export function OutlineList({ forms }: { forms: readonly DepartmentForm[] }) {
  return (
    <div className={styles.outline}>
      {forms.map((one) => {
        const sections = new Map<string, PersonForm[]>();
        for (const member of one.members) {
          const name = groupOf(member) ?? "Not in a group";
          sections.set(name, [...(sections.get(name) ?? []), member]);
        }
        const heading = forms.length > 1 ? `${one.name}: ` : "";
        return [
          <section key={`${one.key}-lead`} className={styles.outlineGroup}>
            <h3 className={styles.outlineTitle}>{heading}Lead</h3>
            <ul className={styles.outlineList}>
              <Person person={one.lead} colour={LEAD_COLOUR} />
            </ul>
          </section>,
          ...[...sections.entries()].map(([name, people]) => (
            <section key={`${one.key}-${name}`} className={styles.outlineGroup}>
              <h3 className={styles.outlineTitle}>{name}</h3>
              <ul className={styles.outlineList}>
                {people.map((person) => (
                  <Person
                    key={person.key}
                    person={person}
                    colour={memberColour(one.members.indexOf(person))}
                  />
                ))}
              </ul>
            </section>
          )),
        ];
      })}
    </div>
  );
}
