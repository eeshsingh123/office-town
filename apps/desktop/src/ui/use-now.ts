import { useEffect, useState } from "react";

// The time at mount, then again every `everyMs` from mount while `on`.
export function useNow(everyMs = 30_000, on = true): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs, on]);
  return now;
}
