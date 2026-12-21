import { elapsed } from "./format.ts";
import { useNow } from "./use-now.ts";

// The time since `since`, counting up once a second, for work still running. Only this span
// redraws each second, not the row around it.
export function Ticking({ since, className }: { since: string; className?: string | undefined }) {
  const now = useNow(1000);
  return (
    <span className={className} aria-hidden>
      {elapsed(since, new Date(now).toISOString())}
    </span>
  );
}
