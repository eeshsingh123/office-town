import { Check, PackageCheck } from "lucide-react";
import { Avatar } from "../../ui/Avatar.tsx";
import scene from "../../ui/Scene.module.css";
import { timing } from "../../ui/scene.ts";
import styles from "./ChiefPicture.module.css";

export const CHIEF_COLOUR = "#4F5D75";

// Marketing starts when Website is done, as a part that waits on another does.
const PARTS = [
  { name: "Website", colour: "#3A6EA5", does: "Builds the sale page", from: 1.9, takes: 1.4 },
  { name: "Support", colour: "#5E7A2F", does: "Updates the help pages", from: 1.9, takes: 2.1 },
  {
    name: "Marketing",
    colour: "#B5602B",
    does: "Writes the sale email",
    waits: "Waits for Website",
    from: 3.6,
    takes: 1.3,
  },
];

// One goal from start to finish, played once: the plan the user approves, a part per department
// and one result.
export function ChiefPicture({ name = "Chief", colour = CHIEF_COLOUR }) {
  return (
    <div className={styles.frame}>
      <figure
        className={`${scene.scene} ${styles.scene}`}
        aria-label="You give the chief a goal and approve its plan. Website and Support start at once, Marketing starts when Website is done, and one result comes back to you"
      >
        <p className={`${scene.request} ${scene.enter}`} style={timing(0.1)}>
          Launch our spring sale on Friday
        </p>
        <div className={styles.tree}>
          <div className={`${styles.chief} ${scene.enter}`} style={timing(0.5)}>
            <Avatar name={name} colour={colour} size={36} />
            <span className={scene.text}>
              <strong>{name}</strong>
              <span>Splits the goal into 3 parts</span>
            </span>
          </div>
          <p className={`${styles.approve} ${scene.enter}`} style={timing(1.1)}>
            <Check size={13} strokeWidth={2.5} aria-hidden />
            You approve the plan
          </p>
          <ul className={styles.parts}>
            {PARTS.map((part, index) => (
              <li
                key={part.name}
                className={`${styles.part} ${scene.enter}`}
                style={timing(1.6 + index * 0.15)}
              >
                <Avatar name={part.name} colour={part.colour} size={30} />
                <span className={scene.text}>
                  <strong>{part.name}</strong>
                  <span>{part.does}</span>
                </span>
                <span
                  className={`${scene.bar} ${styles.bar}`}
                  style={timing(part.from, part.takes)}
                >
                  <i />
                </span>
                <span className={scene.done} style={timing(part.from + part.takes, 0.25)}>
                  <Check size={14} strokeWidth={2.5} aria-hidden />
                </span>
                {part.waits === undefined ? null : (
                  <span className={styles.waits} style={timing(part.from - 0.2, 0.2)}>
                    {part.waits}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div className={`${scene.result} ${scene.enter}`} style={timing(5.2)}>
          <PackageCheck size={20} aria-hidden />
          <span className={scene.text}>
            <strong>The spring sale is ready</strong>
            <span>Sale page, help pages and email</span>
          </span>
          <span className={scene.ready}>To review</span>
        </div>
      </figure>
    </div>
  );
}
