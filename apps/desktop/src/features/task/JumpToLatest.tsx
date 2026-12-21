import { ArrowDown } from "lucide-react";
import styles from "./JumpToLatest.module.css";

// Shown at the foot of a chat while the reader has scrolled up, so new work is one click away.
// It goes last inside the scroller and takes no room there.
export function JumpToLatest({ follow }: { follow: { away: boolean; toEnd: () => void } }) {
  if (!follow.away) return null;
  return (
    <div className={styles.row}>
      <button type="button" className={styles.jump} onClick={follow.toEnd}>
        <ArrowDown size={14} aria-hidden />
        Jump to latest
      </button>
    </div>
  );
}
