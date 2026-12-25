import { Check, FileText } from "lucide-react";
import type { CSSProperties } from "react";
import { Avatar } from "../../ui/Avatar.tsx";
import { ProviderLogo } from "../providers/ProviderLogo.tsx";
import styles from "./WelcomePicture.module.css";

const TEAM = [
  {
    name: "Maya Patel",
    colour: "#3A6EA5",
    harness: "claude",
    does: "Splits the work and checks it",
    from: 0.5,
    takes: 2.8,
  },
  {
    name: "Leo Martin",
    colour: "#B5602B",
    harness: "codex",
    does: "Compares prices and limits",
    from: 0.8,
    takes: 1.4,
  },
  {
    name: "Nora Quinn",
    colour: "#5E7A2F",
    harness: "opencode",
    does: "Reads what shops say about them",
    from: 1.1,
    takes: 1.9,
  },
];

const timing = (from: number, takes = 0.5) =>
  ({ "--from": `${from}s`, "--takes": `${takes}s` }) as CSSProperties;

// One job from start to finish, played once: the request, the team at work, the result.
export function WelcomePicture() {
  return (
    <figure
      className={styles.scene}
      aria-label="You describe a job, a team of three works on it, and a finished document comes back"
    >
      <p className={`${styles.request} ${styles.enter}`} style={timing(0.1)}>
        Which delivery service should our bakery use?
      </p>
      <ul className={`${styles.team} ${styles.enter}`} style={timing(0.4)}>
        {TEAM.map((person) => (
          <li
            key={person.name}
            className={`${styles.person} ${styles.enter}`}
            style={timing(person.from)}
          >
            <Avatar name={person.name} colour={person.colour} size={32} />
            <span className={styles.text}>
              <strong>{person.name}</strong>
              <span>{person.does}</span>
            </span>
            <span className={styles.bar} style={timing(person.from + 0.4, person.takes)}>
              <i />
            </span>
            <span className={styles.done} style={timing(person.from + 0.4 + person.takes, 0.25)}>
              <Check size={14} strokeWidth={2.5} aria-hidden />
            </span>
            <ProviderLogo harness={person.harness} size="sm" />
          </li>
        ))}
      </ul>
      <div className={`${styles.result} ${styles.enter}`} style={timing(3.9)}>
        <FileText size={20} aria-hidden />
        <span className={styles.text}>
          <strong>Delivery services compared</strong>
          <span>One page, with a recommendation and links</span>
        </span>
        <span className={styles.ready}>Ready to read</span>
      </div>
    </figure>
  );
}
