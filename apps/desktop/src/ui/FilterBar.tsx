import type { ReactNode } from "react";
import styles from "./FilterBar.module.css";

// The one filter bar above a list: tabs, then search, menus and Clear filters. A page leaves out
// what it has no use for.
export function FilterBar(props: {
  tabs?: ReactNode;
  // Beside the tabs, at the right.
  aside?: ReactNode;
  children?: ReactNode;
  // How the list is shown rather than what is in it, such as Group by or Sort; at the right.
  end?: ReactNode;
}) {
  const { tabs, aside, children, end } = props;
  return (
    <div className={styles.bar}>
      {tabs === undefined ? null : (
        <div className={styles.tabs}>
          {tabs}
          {aside}
        </div>
      )}
      {children === undefined && end === undefined ? null : (
        <div className={styles.filters}>
          {children}
          {end === undefined ? null : <div className={styles.end}>{end}</div>}
        </div>
      )}
    </div>
  );
}
