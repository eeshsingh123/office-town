import { ChevronRight, Plus } from "lucide-react";
import { useMemo } from "react";
import { navigate, useApp } from "../../store/app-store.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import tiles from "../departments/DepartmentTiles.module.css";
import { peopleLine } from "../departments/team-line.ts";
import styles from "./Chief.module.css";

// Past this many the rest are counted; Team lists them all, with a search.
const SHOWN = 6;

// The first departments the chief can hand work to. `still` where opening one would leave a
// half-done form.
export function DepartmentList({ still = false }: { still?: boolean }) {
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const sizes = useMemo(() => {
    const counted = new Map<string, number>();
    for (const { departmentId } of Object.values(agents)) {
      if (departmentId !== undefined) {
        counted.set(departmentId, (counted.get(departmentId) ?? 0) + 1);
      }
    }
    return counted;
  }, [agents]);
  const sorted = Object.values(departments).toSorted((a, b) => a.name.localeCompare(b.name));
  if (sorted.length === 0) return null;
  return (
    <div className={tiles.tiles}>
      {sorted.slice(0, SHOWN).map(({ id, name, leadAgentId }) => {
        const inside = (
          <>
            <Avatar name={name} colour={agents[leadAgentId]?.colour ?? "#4F5D75"} size={32} />
            <span className={tiles.text}>
              <span className={tiles.name} title={name}>
                {name}
              </span>
              <span className={tiles.detail}>{peopleLine(sizes.get(id) ?? 1)}</span>
            </span>
          </>
        );
        return still ? (
          <div key={id} className={tiles.tile}>
            {inside}
          </div>
        ) : (
          <button
            key={id}
            type="button"
            className={tiles.tile}
            onClick={() => navigate({ name: "department", departmentId: id })}
          >
            {inside}
          </button>
        );
      })}
    </div>
  );
}

export const useMoreDepartments = () =>
  useApp((state) => Math.max(0, Object.keys(state.departments).length - SHOWN));

export function DepartmentsFoot() {
  const more = useMoreDepartments();
  return (
    <div className={styles.departmentsFoot}>
      <Button onClick={() => navigate({ name: "new-department" })}>
        <Plus size={14} aria-hidden />
        New department
      </Button>
      {more === 0 ? null : (
        <button type="button" className={styles.all} onClick={() => navigate({ name: "team" })}>
          All {more + SHOWN}
          <ChevronRight size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}
