import { CircleAlert, Gauge, type LucideIcon, Repeat } from "lucide-react";
import { memo } from "react";
import { type AppState, navigate, useApp } from "../../store/app-store.ts";
import { useAutomations } from "../../store/automations.ts";
import { Button } from "../../ui/Button.tsx";
import card from "../../ui/Card.module.css";
import { Card } from "../../ui/Card.tsx";
import { compactCount } from "../../ui/format.ts";
import { showTasksTab } from "../tasks/TasksView.tsx";
import { tokensOf } from "../usage/accounts.tsx";
import { type Tokens, useTokens } from "./activity.ts";
import styles from "./Home.module.css";

// One department past this share of a week that used at least this much is worth a look.
const LARGE_SHARE = 0.5;
const LARGE_WEEK = 500_000;
const SHOWN_AUTOMATIONS = 2;

interface Finding {
  key: string;
  icon: LucideIcon;
  tone?: "bad";
  title: string;
  line: string;
  action: string;
  open: () => void;
}

// The department that used most of the week's tokens, where others used some too.
function topDepartment(
  tokens: Tokens,
  { agents, departments }: Pick<AppState, "agents" | "departments">,
): Finding | undefined {
  const total = tokensOf(tokens.rows);
  if (total < LARGE_WEEK) return undefined;
  const used = new Map<string, number>();
  for (const row of tokens.rows) {
    const id = agents[row.agentId]?.departmentId ?? "";
    used.set(id, (used.get(id) ?? 0) + tokensOf([row]));
  }
  const [top] = [...used].toSorted((a, b) => b[1] - a[1]);
  const department = departments[top?.[0] ?? ""];
  if (top === undefined || department === undefined || used.size < 2) return undefined;
  const share = top[1] / total;
  if (share < LARGE_SHARE) return undefined;
  return {
    key: "tokens",
    icon: Gauge,
    title: `${department.name} used ${Math.round(share * 100)}% of your tokens`,
    line: `${compactCount(top[1])} in the last 7 days. Smaller models for its people use less.`,
    action: "Change models",
    open: () => navigate({ name: "department", departmentId: department.id }),
  };
}

// What went wrong or used a lot in the last 7 days, each with the page that fixes it. Not shown
// when there is nothing to do.
export const WorthCheckingCard = memo(function WorthCheckingCard({
  failed,
  today,
}: {
  failed: number;
  today: number;
}) {
  const tokens = useTokens("day", today);
  const automations = useAutomations();
  const agents = useApp((state) => state.agents);
  const departments = useApp((state) => state.departments);
  const findings: Finding[] = [];
  if (failed > 0) {
    findings.push({
      key: "failed",
      icon: CircleAlert,
      tone: "bad",
      title: failed === 1 ? "1 task failed or stopped" : `${failed} tasks failed or stopped`,
      line: "Started in the last 7 days. Open one to see why or to resume it.",
      action: "See them",
      open: () => showTasksTab("ended", "week"),
    });
  }
  const broken = (automations ?? []).filter(({ latestRun }) => latestRun?.status === "failed");
  for (const { id, name, latestRun } of broken.slice(0, SHOWN_AUTOMATIONS)) {
    findings.push({
      key: id,
      icon: Repeat,
      tone: "bad",
      title: `${name} failed on its last run`,
      line: latestRun?.reason ?? "Open the automation to see the run.",
      action: "Open",
      open: () => navigate({ name: "automation", automationId: id }),
    });
  }
  if (typeof tokens === "object") {
    const top = topDepartment(tokens, { agents, departments });
    if (top !== undefined) findings.push(top);
  }
  if (findings.length === 0) return null;
  return (
    <Card id="worth-checking-title" title="Worth checking">
      <ul className={card.rows}>
        {findings.map(({ key, icon: Icon, tone, title, line, action, open }) => (
          <li key={key} className={card.row}>
            <Icon size={18} className={styles.finding} data-tone={tone} aria-hidden />
            <span className={card.rowText}>
              <span className={card.rowName}>{title}</span>
              <span className={styles.findingLine}>{line}</span>
            </span>
            <Button variant="ghost" onClick={open}>
              {action}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
});
