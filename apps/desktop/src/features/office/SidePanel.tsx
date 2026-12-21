import { Settings, X } from "lucide-react";
import { Tabs } from "radix-ui";
import { type CSSProperties, type ReactNode, useState } from "react";
import { type AgentState, isBusy } from "../../trace/progress.ts";
import { type PaneSize, usePaneWidth } from "../../ui/pane.ts";
import { ResizeHandle } from "../../ui/ResizeHandle.tsx";
import { chipRole, RoleChip } from "../../ui/RoleChip.tsx";
import { STATE_LABELS } from "../../ui/StatusIcon.tsx";
import { ChatTab } from "../chat/ChatTab.tsx";
import { ProviderLogo } from "../providers/ProviderLogo.tsx";
import { chooseTab, closePick, type PanelKind, useOffice } from "./office-state.ts";
import styles from "./SidePanel.module.css";

// 400 keeps about 340 px for text inside the padding.
const SIZE: PaneSize = { initial: 400, min: 320, max: 560 };

// The panel pushes in from the right. The floor's size and scale follow the whole Office, not the
// part beside the panel, so opening or closing it never lays the floor out again or rescales it.
export function PanelFrame({ children }: { children: ReactNode }) {
  const open = useOffice((state) => state.panelOpen);
  const [width, resize] = usePaneWidth("office-panel", SIZE);
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={`${styles.frame} ${open ? styles.frameOpen : ""} ${dragging ? styles.dragging : ""}`}
      style={{ "--panel-width": `${width}px` } as CSSProperties}
    >
      <div
        className={`${styles.slide} ${open ? styles.slideOpen : ""}`}
        style={{ width }}
        inert={!open}
      >
        {children}
        <ResizeHandle
          label="Resize side panel"
          width={width}
          size={SIZE}
          edge="left"
          onResize={resize}
          onDragging={setDragging}
        />
      </div>
    </div>
  );
}

export function StateChip({ state }: { state: AgentState }) {
  const tone =
    state === "waiting"
      ? styles.chipWaiting
      : isBusy(state)
        ? styles.chipWorking
        : state === "failed"
          ? styles.chipFailed
          : "";
  return <span className={`${styles.chip} ${tone}`}>{STATE_LABELS[state]}</span>;
}

export function PanelSection({
  title,
  action,
  children,
}: {
  title: string;
  // A small button beside the title, such as "Change".
  action?: ReactNode;
  children: ReactNode;
}) {
  const heading = <h3 className={styles.sectionTitle}>{title}</h3>;
  return (
    <section className={styles.section} aria-label={title}>
      {action === undefined ? (
        heading
      ) : (
        <div className={styles.sectionHead}>
          {heading}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function SectionAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.sectionAction} onClick={onClick}>
      {label}
    </button>
  );
}

// A label and its value on each row, as an issue's details sit in Linear or a page's properties
// in Notion: easier to scan than a row of chips, and each value says what it is.
export function Properties({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className={styles.properties}>
      {rows
        .filter(([, value]) => value !== undefined && value !== null && value !== "")
        .map(([label, value]) => (
          <div key={label} className={styles.property}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

interface PanelHeaderProps {
  picture: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  status?: ReactNode;
  actions?: ReactNode;
}

export function PanelSettings({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className={styles.iconButton}
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      <Settings size={16} aria-hidden />
    </button>
  );
}

// Who someone is, as parts under their name: the role as a chip (unless the name says it), then
// their department, then the AI app's logo, named on hover (D-170).
export function PersonPlace(props: {
  name: string;
  colour: string;
  role: string | undefined;
  place?: string | undefined;
  harness?: string | undefined;
}) {
  const role = chipRole(props.role, props.name);
  return (
    <span className={styles.place}>
      {role === undefined ? null : <RoleChip role={role} colour={props.colour} />}
      {props.place === undefined ? null : <span>{props.place}</span>}
      {props.harness === undefined ? null : <ProviderLogo harness={props.harness} size="sm" />}
    </span>
  );
}

export function PanelHeader({ picture, title, subtitle, status, actions }: PanelHeaderProps) {
  return (
    <div className={styles.header}>
      {picture}
      <div className={styles.headerText}>
        <strong>{title}</strong>
        {subtitle === undefined ? null : <span>{subtitle}</span>}
      </div>
      {status}
      {actions}
      <button
        type="button"
        className={styles.iconButton}
        onClick={closePick}
        aria-label="Close"
        title="Close"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

interface SidePanelProps {
  kind: PanelKind;
  label: string;
  header: ReactNode;
  // The agent, a department's lead, or the chief. None for a member that has never worked: there
  // is no conversation to message yet, and Chat appears once it has one.
  chatAgentId: string | undefined;
  now: ReactNode;
  activity: ReactNode;
  // An agent's own settings; the chief and departments have their own pages.
  profile?: ReactNode;
  // Stays in view under Overview and Activity.
  footer?: ReactNode;
}

// The tab chosen last for each kind of selection stays chosen.
export function SidePanel(props: SidePanelProps) {
  const { kind, label, header, chatAgentId, now, activity, profile, footer } = props;
  const chosen = useOffice((state) => state.tabs[kind]);
  const tab =
    (chosen === "profile" && profile === undefined) ||
    (chosen === "chat" && chatAgentId === undefined)
      ? "now"
      : chosen;
  return (
    <Tabs.Root
      className={styles.panel}
      value={tab}
      onValueChange={(next) => {
        if (next === "now" || next === "activity" || next === "chat" || next === "profile") {
          chooseTab(kind, next);
        }
      }}
      aria-label={label}
      asChild
    >
      <aside>
        {header}
        <Tabs.List className={styles.tabs} aria-label="Show">
          <Tabs.Trigger value="now" className={styles.tab}>
            Overview
          </Tabs.Trigger>
          <Tabs.Trigger value="activity" className={styles.tab}>
            Activity
          </Tabs.Trigger>
          {chatAgentId === undefined ? null : (
            <Tabs.Trigger value="chat" className={styles.tab}>
              Chat
            </Tabs.Trigger>
          )}
          {profile === undefined ? null : (
            <Tabs.Trigger value="profile" className={styles.tab}>
              Profile
            </Tabs.Trigger>
          )}
        </Tabs.List>
        <Tabs.Content value="now" className={styles.content}>
          {now}
        </Tabs.Content>
        <Tabs.Content value="activity" className={styles.content}>
          {activity}
        </Tabs.Content>
        {chatAgentId === undefined ? null : (
          <Tabs.Content value="chat" className={styles.chat}>
            <ChatTab agentId={chatAgentId} named={kind !== "agent"} />
          </Tabs.Content>
        )}
        {profile === undefined ? null : (
          <Tabs.Content value="profile" className={styles.content}>
            {profile}
          </Tabs.Content>
        )}
        {footer === undefined || tab === "chat" || tab === "profile" ? null : (
          <div className={styles.footer}>{footer}</div>
        )}
      </aside>
    </Tabs.Root>
  );
}
