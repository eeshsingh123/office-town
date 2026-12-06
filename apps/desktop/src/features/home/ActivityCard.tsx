import { CircleAlert } from "lucide-react";
import { memo } from "react";
import { forSession, useKept } from "../../store/kept.ts";
import card from "../../ui/Card.module.css";
import { Card } from "../../ui/Card.tsx";
import { EmptyState } from "../../ui/EmptyState.tsx";
import { Fact, Facts } from "../../ui/Facts.tsx";
import { compactCount, dateText } from "../../ui/format.ts";
import { Segments } from "../../ui/Segments.tsx";
import { useTeams } from "../tasks/TasksView.tsx";
import styles from "./Activity.module.css";
import {
  type Bucket,
  bucketsOf,
  dayOf,
  nextDay,
  rangeStart,
  type Span,
  type Started,
  useStarted,
  useTokens,
  WEEKS,
} from "./activity.ts";

const SPAN = forSession<Span>("home.activity-span", "day");
const SPANS = [
  { value: "day" as const, label: "Day" },
  { value: "week" as const, label: "Week" },
];
// Teams named in the legend; the rest share one grey.
const NAMED_TEAMS = 4;
const OTHERS = "others";
const LEVELS = 4;
const BAR_HEIGHT = 112;

interface Team {
  key: string;
  name: string;
  colour: string;
  count: number;
}

// The teams that started tasks in the span, busiest first.
function useLegend(started: readonly Started[]): Team[] {
  const teams = useTeams();
  const counts = new Map<string, number>();
  for (const task of started) counts.set(task.team, (counts.get(task.team) ?? 0) + 1);
  const ranked = [...counts].toSorted((a, b) => b[1] - a[1]);
  const named = ranked.slice(0, NAMED_TEAMS).map(([key, count]) => {
    const team = teams.get(key);
    return {
      key,
      name: team?.name ?? "Removed team",
      colour: team?.colour ?? "var(--text-3)",
      count,
    };
  });
  const rest = ranked.slice(NAMED_TEAMS).reduce((sum, [, count]) => sum + count, 0);
  return rest === 0
    ? named
    : [...named, { key: OTHERS, name: "Others", colour: "var(--border-strong)", count: rest }];
}

const levelOf = (value: number, most: number) =>
  value === 0 || most === 0 ? 0 : Math.max(1, Math.ceil((value / most) * LEVELS));

const plural = (count: number) => `${count} ${count === 1 ? "task" : "tasks"}`;

function Bars(props: {
  buckets: Bucket[];
  started: readonly Started[];
  legend: Team[];
  tokens: number[] | undefined;
}) {
  const named = new Set(props.legend.map((team) => team.key));
  const columns = props.buckets.map((bucket) => {
    const inside = props.started.filter((task) => task.at >= bucket.start && task.at < bucket.end);
    const parts = props.legend.map((team) => ({
      team,
      count: inside.filter((task) =>
        team.key === OTHERS ? !named.has(task.team) : task.team === team.key,
      ).length,
    }));
    return { bucket, total: inside.length, parts };
  });
  const most = Math.max(1, ...columns.map((column) => column.total));
  const mostTokens = Math.max(0, ...(props.tokens ?? []));
  const template = { gridTemplateColumns: `56px repeat(${columns.length}, minmax(0, 1fr))` };
  return (
    <div className={styles.chart}>
      <div
        className={styles.bars}
        style={template}
        role="img"
        aria-label={`Tasks started: ${columns
          .map((column) => `${column.bucket.label} ${column.total}`)
          .join(", ")}`}
      >
        <span />
        {columns.map(({ bucket, total, parts }) => (
          <div key={bucket.start} className={styles.column} data-current={bucket.current}>
            <span className={styles.value}>{total}</span>
            {total === 0 ? (
              <span className={styles.none} />
            ) : (
              <span
                className={styles.stack}
                style={{ height: Math.max(4, (total / most) * BAR_HEIGHT) }}
                title={parts
                  .filter((part) => part.count > 0)
                  .map((part) => `${part.team.name}: ${part.count}`)
                  .join("\n")}
              >
                {parts
                  .filter((part) => part.count > 0)
                  .map((part) => (
                    <i
                      key={part.team.key}
                      style={{ flex: part.count, background: part.team.colour }}
                    />
                  ))}
              </span>
            )}
          </div>
        ))}
        <span />
        {columns.map(({ bucket }) => (
          <span key={bucket.start} className={styles.label} data-current={bucket.current}>
            {bucket.label}
          </span>
        ))}
      </div>
      <div className={styles.tokens} style={template}>
        <span className={styles.rowName}>Tokens</span>
        {props.buckets.map((bucket, index) => {
          const value = props.tokens?.[index];
          return (
            <span
              key={bucket.start}
              className={styles.heat}
              data-level={value === undefined ? 0 : levelOf(value, mostTokens)}
              title={
                value === undefined
                  ? undefined
                  : `${bucket.label}: ${value.toLocaleString()} tokens`
              }
            >
              {value === undefined ? "" : compactCount(value)}
            </span>
          );
        })}
      </div>
    </div>
  );
}

const WEEKDAYS = ["Mon", "", "Wed", "", "Fri", "", ""];

// One value per day of the last 8 weeks, a column per week from Monday: tasks started, or their
// tokens on the day each started (the owner's choice: cheap, from the tasks already read).
function Calendar(props: {
  started: readonly Started[];
  now: number;
  title: string;
  amount: (task: Started) => number;
  describe: (value: number) => string;
}) {
  const { started, now, amount, describe } = props;
  const first = rangeStart(now);
  const today = dayOf(now);
  const counts = new Map<number, number>();
  for (const task of started) {
    const day = dayOf(task.at);
    counts.set(day, (counts.get(day) ?? 0) + amount(task));
  }
  const days: { day: number; count: number | undefined }[] = [];
  for (let day = first; days.length < WEEKS * 7; day = nextDay(day)) {
    days.push({ day, count: day > today ? undefined : (counts.get(day) ?? 0) });
  }
  const most = Math.max(0, ...counts.values());
  const busiest = days.reduce((top, day) => ((day.count ?? 0) > (top.count ?? 0) ? day : top));
  const dateOf = (day: number) => dateText(day, "weekdayDayMonth");
  return (
    <div className={styles.calendar}>
      <div className={styles.calendarHead}>
        <span className={styles.rowName}>{props.title}</span>
        <div className={styles.scale} aria-hidden>
          Less
          {Array.from({ length: LEVELS + 1 }, (_, level) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed scale
            <span key={level} className={styles.day} data-level={level} />
          ))}
          More
        </div>
      </div>
      <div className={styles.calendarGrid}>
        <div className={styles.weekdays} aria-hidden>
          {WEEKDAYS.map((name, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed rows
            <span key={index}>{name}</span>
          ))}
        </div>
        <div
          className={styles.days}
          style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }}
          role="img"
          aria-label={
            most === 0
              ? `${props.title}: none`
              : `${props.title}; the busiest day was ${dateOf(busiest.day)} with ${describe(busiest.count ?? 0)}`
          }
        >
          {days.map(({ day, count }) => (
            <span
              key={day}
              className={styles.day}
              data-level={count === undefined ? "none" : levelOf(count, most)}
              title={count === undefined ? undefined : `${dateOf(day)}: ${describe(count)}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// Tasks started and tokens used, by day for a week or by week for two months: only what the
// core recorded.
export const ActivityCard = memo(function ActivityCard({ now }: { now: number }) {
  const [span, setSpan] = useKept(SPAN);
  const started = useStarted(now);
  const tokens = useTokens(span, now);
  const buckets = bucketsOf(span, now);
  const from = buckets[0]?.start ?? now;
  const inSpan = Array.isArray(started) ? started.filter((task) => task.at >= from) : [];
  const legend = useLegend(inSpan);
  const tokenTotal =
    tokens === undefined || tokens === "failed"
      ? undefined
      : tokens.totals.reduce((sum, value) => sum + value, 0);
  return (
    <Card
      id="activity-title"
      title="Activity"
      end={<Segments label="Show by" value={span} options={SPANS} onChange={setSpan} />}
    >
      {started === "failed" ? (
        <EmptyState icon={CircleAlert} title="Activity could not be read" tone="bad" size="panel" />
      ) : started === undefined ? (
        <div className={styles.loading} />
      ) : (
        <div className={`${card.body} ${styles.body}`}>
          <Facts>
            <Fact count={inSpan.length}>
              {inSpan.length === 1 ? "task" : "tasks"}{" "}
              {span === "day" ? "in the past week" : "in the past 2 months"}
            </Fact>
            {tokenTotal === undefined ? null : (
              <Fact count={compactCount(tokenTotal)}>tokens used</Fact>
            )}
          </Facts>
          <div className={styles.layout}>
            <div className={styles.main}>
              <Bars
                buckets={buckets}
                started={inSpan}
                legend={legend}
                tokens={typeof tokens === "object" ? tokens.totals : undefined}
              />
              {legend.length === 0 ? null : (
                <ul className={styles.legend}>
                  {legend.map((team) => (
                    <li key={team.key}>
                      <i style={{ background: team.colour }} aria-hidden />
                      {team.name}
                      <strong>{team.count}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className={styles.calendars}>
              <Calendar
                started={started}
                now={now}
                title="Tasks per day"
                amount={() => 1}
                describe={plural}
              />
              <Calendar
                started={started}
                now={now}
                title="Tokens per day"
                amount={(task) => task.tokens}
                describe={(tokens) => `${compactCount(tokens)} tokens`}
              />
            </div>
          </div>
        </div>
      )}
    </Card>
  );
});
