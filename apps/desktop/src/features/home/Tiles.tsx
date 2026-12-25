import { memo } from "react";
import { navigate, useApp } from "../../store/app-store.ts";
import { ago, compactCount } from "../../ui/format.ts";
import { type Ask, waitedFor } from "../needs-you/queue.ts";
import { showTasksTab } from "../tasks/TasksView.tsx";
import type { Item } from "../tasks/task-list.ts";
import { type Tokens, useTokens } from "./activity.ts";
import styles from "./Tiles.module.css";

// Harnesses named under the tokens tile.
const SHOWN_HARNESSES = 2;
// Below this, last week was too quiet to compare with.
const COMPARED_FROM = 10_000;

const openNeedsYou = () => navigate({ name: "needs-you" });
const openWorking = () => showTasksTab("active");
const openReview = () => showTasksTab("review");
const openUsage = () => navigate({ name: "usage" });

// Takes only words and stable functions, so it redraws when what it says changes.
const Tile = memo(function Tile(props: {
  label: string;
  value: string | number;
  line: string;
  tone?: "attention" | "accent" | "review";
  // The number needs the user, or its line does.
  urgent?: boolean;
  open: () => void;
}) {
  return (
    <button type="button" className={styles.tile} onClick={props.open}>
      <span className={styles.label}>
        {props.tone === undefined ? null : (
          <span className={styles.dot} data-tone={props.tone} aria-hidden />
        )}
        {props.label}
      </span>
      <span className={styles.value} data-urgent={props.urgent === true}>
        {props.value}
      </span>
      <span className={styles.line}>{props.line}</span>
    </button>
  );
});

// This week against the one before, when the difference is worth a word.
function trendOf({ totals, earlier }: Tokens): string | undefined {
  if (earlier < COMPARED_FROM) return undefined;
  const change = totals.reduce((sum, value) => sum + value, 0) / earlier;
  const percent = Math.round(Math.abs(change - 1) * 100);
  if (percent < 10) return "About the same as the week before";
  if (change >= 3) return `${Math.round(change)} times the week before`;
  return `${change > 1 ? "Up" : "Down"} ${percent}% on the week before`;
}

function TokensTile({ today }: { today: number }) {
  const tokens = useTokens("day", today);
  const accounts = useApp((state) => state.accounts);
  const harnesses = useApp((state) => state.harnesses);
  const label = "Tokens, last 7 days";
  if (tokens === undefined || tokens === "failed") {
    const line = tokens === "failed" ? "Could not be read" : "";
    return <Tile label={label} value="–" line={line} open={openUsage} />;
  }
  const byHarness = new Map<string, number>();
  for (const row of tokens.rows) {
    const harness = accounts.find((account) => account.id === row.accountId)?.harness;
    const name = harnesses.find((known) => known.harness === harness)?.name ?? harness ?? "Other";
    const used = row.inputTokens - row.cachedInputTokens + row.outputTokens;
    byHarness.set(name, (byHarness.get(name) ?? 0) + used);
  }
  const busiest = [...byHarness]
    .filter(([, used]) => used > 0)
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, SHOWN_HARNESSES)
    .map(([name, used]) => `${name} ${compactCount(used)}`)
    .join(", ");
  const total = tokens.totals.reduce((sum, value) => sum + value, 0);
  const line = total === 0 ? "None used" : (trendOf(tokens) ?? busiest);
  return <Tile label={label} value={compactCount(total)} line={line} open={openUsage} />;
}

const earliest = (items: readonly Item[], at: (item: Item) => string) =>
  items.map(at).reduce((first, time) => (time < first ? time : first));

function workingLine(working: readonly Item[], now: number): string {
  if (working.length === 0) return "No task is running";
  const stuck = working.filter((item) => item.stuck).length;
  if (stuck > 0) return `${stuck} quiet for over an hour`;
  return `Oldest started ${ago(
    earliest(working, (item) => item.createdAt),
    now,
  )}`;
}

function reviewLine(review: readonly Item[], toReview: number, now: number): string {
  if (toReview === 0) return "Nothing to review";
  // With older ones not loaded, how long the oldest has waited is not known here.
  if (review.length < toReview) return "Open the list to review them";
  return `Oldest finished ${ago(
    earliest(review, (item) => item.activityAt),
    now,
  )}`;
}

// What needs the user, what is at work, what to review and what it used, each opening its page.
export function Tiles(props: {
  asks: readonly Ask[];
  items: readonly Item[];
  // Older ones the app has not loaded included.
  toReview: number;
  now: number;
  today: number;
}) {
  const { asks, items, toReview, now } = props;
  const working = items.filter((item) => item.status === "working");
  const review = items.filter((item) => item.status === "review");
  const oldest = asks.reduce((least, ask) => Math.min(least, ask.askedAt), now);
  return (
    <section className={styles.tiles} aria-label="Overview">
      <Tile
        label="Needs you"
        tone="attention"
        value={asks.length}
        urgent={asks.length > 0}
        line={asks.length === 0 ? "Nothing waiting" : `Oldest waiting ${waitedFor(oldest, now)}`}
        open={openNeedsYou}
      />
      <Tile
        label="Working"
        tone="accent"
        value={working.length}
        line={workingLine(working, now)}
        open={openWorking}
      />
      <Tile
        label="To review"
        tone="review"
        value={toReview}
        line={reviewLine(review, toReview, now)}
        open={openReview}
      />
      <TokensTile today={props.today} />
    </section>
  );
}
