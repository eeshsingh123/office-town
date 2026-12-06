import type { ReactNode } from "react";
import styles from "./Card.module.css";

// A titled card with a header of one height, so cards side by side line up: Home's cards.
export function Card(props: {
  id: string;
  title: string;
  // Beside the title, such as a card's own tabs.
  head?: ReactNode;
  // At the header's end, such as a choice or "Open Feed".
  end?: ReactNode;
  link?: { label: string; open: () => void };
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <section className={`${styles.card} ${props.className ?? ""}`} aria-labelledby={props.id}>
      <div className={styles.head}>
        <h2 id={props.id} className={styles.title}>
          {props.title}
        </h2>
        {props.head}
        <span className={styles.end}>
          {props.end}
          {props.link === undefined ? null : (
            <button type="button" className={styles.link} onClick={props.link.open}>
              {props.link.label}
            </button>
          )}
        </span>
      </div>
      {props.children}
    </section>
  );
}
