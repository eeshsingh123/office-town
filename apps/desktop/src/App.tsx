import { Tooltip } from "radix-ui";
import { useEffect, useRef } from "react";
import styles from "./App.module.css";
import { AutomationsView } from "./features/automations/AutomationsView.tsx";
import { AutomationView } from "./features/automations/AutomationView.tsx";
import { NewAutomationView } from "./features/automations/NewAutomationView.tsx";
import { ChiefView } from "./features/chief/ChiefView.tsx";
import { CommandMenu } from "./features/command/CommandMenu.tsx";
import { ConnectorsView } from "./features/connectors/ConnectorsView.tsx";
import { ConnectorView } from "./features/connectors/ConnectorView.tsx";
import { DepartmentSettings } from "./features/departments/DepartmentSettings.tsx";
import { NewDepartmentView } from "./features/departments/NewDepartmentView.tsx";
import { FeedView } from "./features/feed/FeedView.tsx";
import { RequestAnnouncer, useDisplay } from "./features/help/display.tsx";
import { HelpView } from "./features/help/HelpView.tsx";
import { WhatsNewDialog } from "./features/help/WhatsNewDialog.tsx";
import { HomeView } from "./features/home/HomeView.tsx";
import { NeedsYouView } from "./features/needs-you/NeedsYouView.tsx";
import { NewTaskView } from "./features/new-task/NewTaskView.tsx";
import { startNewTask } from "./features/new-task/start-new-task.ts";
import { OfficeView } from "./features/office/OfficeView.tsx";
import { PinnedStrip } from "./features/office/PinnedStrip.tsx";
import { useWaitingKeys } from "./features/office/waiting-keys.ts";
import { SetupView } from "./features/onboarding/SetupView.tsx";
import { TutorialCard } from "./features/onboarding/TutorialCard.tsx";
import { useTutorial } from "./features/onboarding/tutorial-state.ts";
import { TemplatesView } from "./features/profiles/TemplatesView.tsx";
import { ProvidersView } from "./features/providers/ProvidersView.tsx";
import { ProviderView } from "./features/providers/ProviderView.tsx";
import { SettingsView } from "./features/settings/SettingsView.tsx";
import { HistoryRow, useHistoryKeys } from "./features/sidebar/HistoryButtons.tsx";
import { Sidebar } from "./features/sidebar/Sidebar.tsx";
import { toggleSidebar } from "./features/sidebar/sidebar-state.ts";
import { usePartNotices } from "./features/task/part-notices.ts";
import { ReviewDialogHost } from "./features/task/ReviewDialog.tsx";
import { TaskView } from "./features/task/TaskView.tsx";
import { adoptRememberedLevel } from "./features/task/task-options.ts";
import { TasksView } from "./features/tasks/TasksView.tsx";
import { TeamView } from "./features/team/TeamView.tsx";
import { ConnectHost } from "./features/updates/ConnectSheet.tsx";
import { UsageView } from "./features/usage/UsageView.tsx";
import { WorkspacesView } from "./features/workspaces/WorkspacesView.tsx";
import { WorkspaceView } from "./features/workspaces/WorkspaceView.tsx";
import { YouView } from "./features/you/YouView.tsx";
import { shell } from "./shell.ts";
import { navigate, useApp, type View } from "./store/app-store.ts";
import { useDraftRound } from "./store/drafts.ts";
import { useKeptScroll } from "./ui/kept-scroll.ts";
import { PageBoundary } from "./ui/PageBoundary.tsx";
import { Toaster } from "./ui/Toast.tsx";

function Main({ view }: { view: View }) {
  switch (view.name) {
    case "home":
      return <HomeView />;
    case "office":
      return <OfficeView />;
    case "new-task":
      // A prompt handed over again, as from Ctrl+K, fills a fresh form.
      return <NewTaskView key={view.prompt ?? ""} />;
    case "new-department":
      return (
        <NewDepartmentView
          key={view.byHand ? "by-hand" : (view.describe ?? "")}
          {...(view.describe === undefined ? {} : { describe: view.describe })}
          byHand={view.byHand === true}
        />
      );
    case "team":
      return <TeamView />;
    case "chief":
      return <ChiefView key={view.edit ? "edit" : "page"} edit={view.edit ?? false} />;
    case "needs-you":
      return <NeedsYouView />;
    case "feed":
      return <FeedView />;
    case "tasks":
      return (
        <TasksView
          key={view.startedBy ?? ""}
          {...(view.startedBy === undefined ? {} : { startedBy: view.startedBy })}
        />
      );
    case "automations":
      return <AutomationsView />;
    case "automation":
      return <AutomationView key={view.automationId} automationId={view.automationId} />;
    case "new-automation":
      return (
        <NewAutomationView
          key={`${view.edit ?? ""}|${view.describe ?? ""}|${view.suggestion ?? ""}|${view.recipe ?? ""}`}
          {...(view.edit === undefined ? {} : { edit: view.edit })}
          {...(view.describe === undefined ? {} : { describe: view.describe })}
          {...(view.suggestion === undefined ? {} : { suggestion: view.suggestion })}
          {...(view.recipe === undefined ? {} : { recipe: view.recipe })}
        />
      );
    case "templates":
      return <TemplatesView />;
    case "workspaces":
      return <WorkspacesView />;
    case "providers":
      return <ProvidersView />;
    case "provider":
      return <ProviderView key={view.harness} harness={view.harness} />;
    case "connectors":
      return (
        <ConnectorsView
          {...(view.connect === undefined ? {} : { connect: view.connect })}
          {...(view.audience === undefined ? {} : { audience: view.audience })}
          {...(view.place === undefined ? {} : { place: view.place })}
        />
      );
    case "connector":
      return <ConnectorView key={view.connectorId} connectorId={view.connectorId} />;
    case "usage":
      return <UsageView />;
    case "workspace":
      return (
        <WorkspaceView
          key={view.workspaceId}
          workspaceId={view.workspaceId}
          tab={view.tab ?? "overview"}
        />
      );
    case "you":
      return <YouView />;
    case "settings":
      return <SettingsView />;
    case "help":
      return <HelpView />;
    case "department":
      return (
        <DepartmentSettings
          key={`${view.departmentId}|${view.member ?? ""}`}
          departmentId={view.departmentId}
          {...(view.member === undefined ? {} : { member: view.member })}
        />
      );
    case "task":
      return <TaskView key={view.taskId} taskId={view.taskId} />;
  }
}

// The page on screen, which keeps each page's scroll (RULES.md, Design).
function ViewArea({ view, round }: { view: View; round: number }) {
  const area = useRef<HTMLDivElement>(null);
  const page = JSON.stringify(view);
  useKeptScroll(area, page);
  return (
    <div ref={area} className={styles.view}>
      <PageBoundary page={page}>
        <Main key={round} view={view} />
      </PageBoundary>
    </div>
  );
}

export function App() {
  const view = useApp((state) => state.view);
  const setupDone = useApp((state) => state.onboarding?.setupDone !== false);
  // Nothing until the first read says whether to show setup; an unreachable core shows the app.
  const loading = useApp(
    (state) => state.onboarding === undefined && state.connection !== "offline",
  );
  const tutorial = useTutorial((state) => state.run !== undefined);
  const draftRound = useDraftRound();
  useDisplay();
  useWaitingKeys();
  useHistoryKeys();
  usePartNotices();
  const settingsRead = useApp((state) => state.onboarding !== undefined);
  useEffect(() => {
    if (settingsRead) adoptRememberedLevel();
  }, [settingsRead]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "," && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
        event.preventDefault();
        navigate({ name: "settings" });
      }
      if (event.key === "n" && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
        event.preventDefault();
        startNewTask();
      }
      if (event.key === "b" && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
        event.preventDefault();
        toggleSidebar();
      }
      if (event.key === "F1") {
        event.preventDefault();
        navigate({ name: "help" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  // The Mac app menu's Settings item takes ⌘, before the page sees it.
  useEffect(() => shell?.onOpenSettings(() => navigate({ name: "settings" })), []);
  if (loading) return <div className={styles.app} aria-busy="true" />;
  if (!setupDone) return <SetupView />;
  return (
    <Tooltip.Provider delayDuration={300}>
      <div className={styles.app}>
        <Sidebar />
        <main className={styles.main}>
          <HistoryRow />
          <ViewArea view={view} round={draftRound} />
          <PinnedStrip />
        </main>
        <Toaster />
        <ConnectHost />
        <CommandMenu />
        <ReviewDialogHost />
        <TutorialCard />
        {tutorial ? null : <WhatsNewDialog />}
        <RequestAnnouncer />
      </div>
    </Tooltip.Provider>
  );
}
