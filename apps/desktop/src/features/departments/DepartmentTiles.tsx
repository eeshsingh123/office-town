import { Check } from "lucide-react";
import { Avatar } from "../../ui/Avatar.tsx";
import form from "../../ui/Form.module.css";
import styles from "./DepartmentTiles.module.css";

export interface DepartmentTile {
  key: number;
  name: string;
  colour: string;
  // What the open step sets for it, such as its people or its workspace.
  detail: string;
  // The detail still has to be filled in before the departments can be created.
  missing?: boolean;
}

// The departments being set up together: which one the fields below edit, and where each stands.
export function DepartmentTiles({
  tiles,
  at,
  onChange,
}: {
  tiles: readonly DepartmentTile[];
  at: number;
  onChange: (index: number) => void;
}) {
  return (
    <div className={form.field}>
      <span id="department-tiles" className={form.label}>
        Choose a department to edit
      </span>
      {/* biome-ignore lint/a11y/useSemanticElements: pressed buttons, as in Segments */}
      <div role="group" aria-labelledby="department-tiles" className={styles.tiles}>
        {tiles.map((tile, index) => (
          <button
            key={tile.key}
            type="button"
            className={styles.tile}
            aria-pressed={index === at}
            onClick={() => onChange(index)}
          >
            <Avatar name={tile.name} colour={tile.colour} size={32} />
            <span className={styles.text}>
              <span className={styles.name} title={tile.name}>
                {tile.name}
              </span>
              <span className={tile.missing ? styles.missing : styles.detail}>{tile.detail}</span>
            </span>
            {index === at ? (
              <Check size={15} strokeWidth={3} className={styles.picked} aria-hidden />
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}
