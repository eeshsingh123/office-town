import { useEffect, useRef } from "react";
import { navigate } from "../../store/app-store.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Kbd } from "../../ui/Kbd.tsx";
import { useYou } from "../you/you.ts";
import type { Point } from "./floor-plan.ts";
import styles from "./Office.module.css";
import { useOffice } from "./office-state.ts";

// Until the user walks, the player stands at the plan's start. Only these two follow each step, so
// walking redraws them and not the whole floor.
const usePlayer = (start: Point) => useOffice((state) => state.player) ?? start;

// Once the profile has a name, the player wears the user's face and name.
export function You({ start }: { start: Point }) {
  const player = usePlayer(start);
  const you = useRef<HTMLButtonElement>(null);
  const profile = useYou();
  const yourName = profile.name.trim();

  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the player as it walks
  useEffect(() => {
    if (player === start) return;
    you.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [player]);

  return (
    <button
      ref={you}
      type="button"
      className={`${styles.you} ${yourName === "" ? "" : styles.youNamed}`}
      style={{ left: player.x - 18, top: player.y - 18 }}
      tabIndex={-1}
      title="Double-click to open your profile"
      aria-label="You. Double-click to open your profile"
      onDoubleClick={() => navigate({ name: "you" })}
    >
      {yourName === "" ? (
        <span className="centred">You</span>
      ) : (
        <>
          <Avatar name={yourName} colour={profile.colour} size={36} />
          <span className={styles.youName}>{yourName}</span>
        </>
      )}
    </button>
  );
}

// "E Talk to Ada" under the player, while an agent is within reach.
export function TalkHint({ start, name }: { start: Point; name: string }) {
  const player = usePlayer(start);
  const named = useYou().name.trim() !== "";
  return (
    <div
      className={styles.hint}
      style={{ left: player.x, top: player.y + (named ? 44 : 26) }}
      aria-hidden
    >
      <Kbd>E</Kbd>Talk to {name}
    </div>
  );
}
