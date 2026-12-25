import type { CSSProperties } from "react";

// When a part of a drawn scene (Scene.module.css) starts to move, and for how long, in seconds.
export const timing = (from: number, takes = 0.5) =>
  ({ "--from": `${from}s`, "--takes": `${takes}s` }) as CSSProperties;
