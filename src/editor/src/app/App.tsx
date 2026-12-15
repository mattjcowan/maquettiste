// The editor shell (SPEC Section 14, phase2-design.md 4.8): top bar, workspace rail, explorer,
// the active workspace, the inspector and the bottom panel, with resizable, collapsible regions
// in the F6 focus order rail → explorer → center → inspector → bottom.
import { Component, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, useLocation } from "react-router";
import { Explorer } from "@/explorer/Explorer";
import { Inspector, useInspectorContext } from "@/inspector/Inspector";
import { EditorArea, EditorTabBar } from "@/editors/EditorTabs";
import { CommandPalette, QuickOpen } from "@/palette/CommandPalette";
import { NewElementHost } from "@/explorer/NewElementDialog";
import { NewDatabaseObjectHost } from "@/explorer/NewDatabaseObjectDialog";
import { ForeignKeyDialogHost } from "@/workspaces/database/ForeignKeyDialog";
import { DeleteHost } from "@/explorer/dialogs";
import { PartDeleteHost } from "@/workspaces/database/PartDeleteDialog";
import { useSourceRenameFollow } from "@/workspaces/database/columnRename";
import { StorageDialogsHost } from "@/editors/storage/StorageDialogs";
import { ConflictDialog } from "@/inspector/ConflictDialog";
import { AssistantDrawer } from "@/assist/AssistantPanel";
import { Splitter } from "@/components/ui/splitter";
import { Spinner } from "@/components/ui/misc";
import { TooltipProvider } from "@/components/ui/tooltip";
import { applyTheme, followSystemTheme } from "@/design/theme";
import { useEditor, watchLayout, type EditorState, type Workspace } from "@/state/store";
import { LIMITS } from "@/state/layout";
import { projectPageId, readPage, restorePage, watchPage } from "@/state/pageState";
import { useProject } from "@/api/queries";
import { EdgeToggle, PanelHeader } from "./panels";
import { Banners, Notices } from "./Banners";
import { BottomPanel } from "./BottomPanel";
import { Breadcrumbs } from "./Breadcrumbs";
import { ServicesProvider, useServices, type AppServices } from "./context";
import { parseLocation } from "./navigation";
import { Rail } from "./Rail";
import { WORKSPACE_VIEWS, preloadAllWorkspaces } from "./workspaceViews";
import { GenerateExplorer } from "@/workspaces/generate/GenerateExplorer";
import { useGlobalShortcuts } from "./shortcuts";
import { BrandingSync } from "./branding";
import { TopBar } from "./TopBar";
import { SCREEN_LABELS } from "@/model/labels";
import { ReadOnlyPane, ReadOnlyProvider } from "@/components/ui/readOnly";
import { useSnapshotScope, useSnapshotUrlSync } from "@/snapshots/state";
import { useCanEdit, useSessionRoleSync } from "@/api/access";
import { SnapshotDialogs } from "@/snapshots/SnapshotDialogs";
import { CompareView } from "@/snapshots/CompareView";
import { NotForSnapshot } from "@/snapshots/NotForSnapshot";
import { FirstRunGate } from "./FirstRun";

export { LIMITS };

/** The screens whose reads the API does not serve for a snapshot (generation, and settings with packs and extensions). */
const SNAPSHOT_UNAVAILABLE: ReadonlySet<Workspace> = new Set<Workspace>(["generate", "settings"]);

export function App({ services, basename }: { services: AppServices; basename?: string }) {
  return (
    <QueryClientProvider client={services.queryClient}>
      <ServicesProvider services={services}>
        <TooltipProvider delayDuration={400}>
          <BrowserRouter basename={basename}>
            <PageStateGate>
              <FirstRunGate>
                <ScopedShell />
              </FirstRunGate>
            </PageStateGate>
          </BrowserRouter>
        </TooltipProvider>
      </ServicesProvider>
    </QueryClientProvider>
  );
}

/** Keeps one failing region from blanking the whole shell; the error shows in its place. */
export class RegionBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(previous: { name: string }) {
    if (previous.name !== this.props.name && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="m-4 rounded-[8px] border border-default bg-surface p-2 text-[13px]">
        <p className="font-semibold text-danger">The {this.props.name} view failed.</p>
        <pre className="mt-2 whitespace-pre-wrap font-mono text-[12px] text-secondary">{this.state.error.message}</pre>
      </div>
    );
  }
}

/** URL → store: the workspace, the diagram or database and `?sel=` follow the address bar. */
function useLocationSync(): void {
  const { store } = useServices();
  const location = useLocation();
  useEffect(() => {
    const parsed = parseLocation(location.pathname, location.search);
    const s = store.getState();
    if (s.workspace !== parsed.workspace) s.setWorkspace(parsed.workspace);
    if (parsed.diagram !== null && parsed.diagram !== s.activeDiagram) s.setActiveDiagram(parsed.diagram);
    if (parsed.database !== null && parsed.database !== s.activeDatabase) s.setActiveDatabase(parsed.database);
    if (parsed.selection.join(",") !== s.selection.join(",")) s.select(parsed.selection);
    if (parsed.settingsTab !== null && parsed.settingsTab !== s.settingsTab) s.setSettingsTab(parsed.settingsTab);
  }, [location.pathname, location.search, store]);
}

/** Store → <html data-theme>, following the OS while the choice is "system". */
function useThemeSync(): void {
  const { store } = useServices();
  const theme = useEditor(store, (s) => s.theme);
  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => followSystemTheme(() => store.getState().theme), [store]);
}

/** Persists the layout (mq.layout: open panels and sizes, and the pinned explorer) per browser. */
function useLayoutPersistence(): void {
  const { store } = useServices();
  useEffect(() => watchLayout(store), [store]);
}

/** Restores the project's page state (pageState.ts) before the shell draws, then keeps it saved. The project's key
 * (`projectKey`, else its name) is the key, so the shell waits for the project, at most a few seconds: without it the
 * shell draws as before, and the state is restored when the project arrives. Nothing is watched (so nothing is written)
 * for a project whose page state has not been read. */
function PageStateGate({ children }: { children: ReactNode }) {
  const { store } = useServices();
  const project = useProject();
  const location = useLocation();
  const [waited, setWaited] = useState(false);
  const [restored, setRestored] = useState<string | null>(null);
  const restoredFor = useRef<string | null>(null);
  const where = useRef(location);
  useLayoutEffect(() => {
    where.current = location;
  }, [location]);
  const key = project.data ? projectPageId(project.data) : null;
  const name = project.data?.name;
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 3000);
    return () => clearTimeout(timer);
  }, []);
  useLayoutEffect(() => {
    if (!key || restoredFor.current === key) return;
    restoredFor.current = key;
    const page = readPage(key, name);
    if (page) restorePage(store, page, parseLocation(where.current.pathname, where.current.search).workspace);
    setRestored(key);
  }, [key, name, store]);
  useEffect(() => (key && restored === key ? watchPage(store, key) : undefined), [store, key, restored]);
  const ready = restored !== null || waited || project.isError;
  if (!ready)
    return (
      <div className="flex h-dvh items-center justify-center bg-app" data-testid="shell-loading">
        <Spinner />
      </div>
    );
  return children;
}

/**
 * The shell for the scope shown (the working model, or a snapshot as of; snapshots/state.ts): switching remounts it, so no
 * view keeps state from the other model. The snapshot dialogs and the compare view stay across a switch.
 */
function ScopedShell() {
  useSnapshotUrlSync();
  const scope = useSnapshotScope();
  useSessionRoleSync();
  const canEdit = useCanEdit();
  return (
    <>
      {/* As of a snapshot, and for a viewer, the shell's fields are read-only (components/ui/readOnly.tsx; search fields stay usable). */}
      <ReadOnlyProvider value={!canEdit}>
        <Shell key={scope ?? "working"} asOf={scope} />
      </ReadOnlyProvider>
      <SnapshotDialogs />
      <CompareView />
    </>
  );
}

function Shell({ asOf }: { asOf: string | null }) {
  const { store } = useServices();
  const canEdit = useCanEdit();
  useLocationSync();
  useThemeSync();
  useLayoutPersistence();
  useGlobalShortcuts();
  useSourceRenameFollow();
  useEffect(() => preloadAllWorkspaces(), []);

  const workspace = useEditor(store, (s) => s.workspace);
  const sidebar = useEditor(store, (s) => s.explorer.active);
  const pinned = useEditor(store, (s) => s.explorer.pinned);
  const second = sidebar !== "generate" && pinned && pinned !== sidebar ? pinned : null;
  const explorerSize = useEditor(store, (s) => s.explorerSize);
  const inspectorSize = useEditor(store, (s) => s.inspectorSize);
  const bottomSize = useEditor(store, (s) => s.bottomSize);
  const explorerCollapsed = useEditor(store, (s) => s.explorerCollapsed);
  // The inspector follows the active context; Settings and Reference data have none (their screen is the panel).
  const inspectorContext = useInspectorContext();
  const inspectorHidden = useEditor(store, (s) => s.inspectorCollapsed);
  // Until the user opens or closes it, the inspector starts closed; the first selection (or open editor) opens it, once. After
  // Reset layout it waits for the next selection: what was selected at the reset does not open it again.
  const inspectorAuto = useEditor(store, (s) => s.autoPanels.includes("inspector"));
  const inspectorWaiting = useEditor(store, (s) => !!s.inspectorWait && s.inspectorWait.selection === undefined);
  const inspectorContent = inspectorContext.mode === "empty" || inspectorContext.mode === "none" ? null : JSON.stringify(inspectorContext);
  useEffect(() => {
    if (inspectorAuto || inspectorWaiting) store.getState().inspectorContent(inspectorContent);
  }, [inspectorAuto, inspectorWaiting, inspectorContent, store]);
  const inspectorCollapsed = inspectorHidden || inspectorContext.mode === "none";
  const bottomCollapsed = useEditor(store, (s) => s.bottomCollapsed);
  const resize = (patch: Partial<EditorState>) => store.setState(patch);
  const View = WORKSPACE_VIEWS[workspace];

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-app text-primary" data-testid="shell">
      <Banners />
      <BrandingSync />
      <TopBar inspector={inspectorContext.mode !== "none"} />
      <div className="flex min-h-0 flex-1">
        <Rail />
        {explorerCollapsed ? <EdgeToggle panel="explorer" side="left" /> : null}
        {!explorerCollapsed && (
          <>
            <aside
              id="mq-explorer"
              aria-label="Explorer"
              data-region="explorer"
              className="flex min-h-0 shrink-0 flex-col border-r border-default bg-surface"
              style={{ width: second ? explorerSize * 2 : explorerSize }}
            >
              {sidebar === "generate" && asOf ? (
                <NotForSnapshot what="Generate" compact />
              ) : sidebar === "generate" ? (
                <GenerateExplorer />
              ) : (
                <div className="flex h-full min-h-0">
                  <Explorer key={sidebar} id={sidebar} />
                  {second ? (
                    <>
                      <div className="w-px shrink-0 bg-default" aria-hidden />
                      <Explorer key={`pinned-${second}`} id={second} pinned />
                    </>
                  ) : null}
                </div>
              )}
            </aside>
            <Splitter
              orientation="vertical"
              value={explorerSize}
              {...LIMITS.explorer}
              direction={1}
              label="Resize the explorer"
              controls="mq-explorer"
              onChange={(v) => resize({ explorerSize: v })}
            />
          </>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <Breadcrumbs />
          <EditorTabBar workspace={workspace} />
          <main
            aria-label={`${SCREEN_LABELS[workspace]} screen`}
            data-region="center"
            className="relative min-h-0 flex-1 overflow-hidden bg-canvas"
            data-testid={`workspace-${workspace}`}
          >
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center">
                  <Spinner />
                </div>
              }
            >
              {/* For a viewer, and as of a snapshot, the editing controls of the screens and editors are locked (components/ui/readOnly.tsx). */}
              <ReadOnlyPane readOnly={!canEdit && workspace !== "generate" && workspace !== "settings"} className="contents">
                <RegionBoundary name={workspace}>
                  {asOf && SNAPSHOT_UNAVAILABLE.has(workspace) ? <NotForSnapshot what={SCREEN_LABELS[workspace]} /> : <View />}
                </RegionBoundary>
                <RegionBoundary name="editor">
                  <EditorArea />
                </RegionBoundary>
              </ReadOnlyPane>
            </Suspense>
          </main>
          {!bottomCollapsed && (
            <Splitter
              orientation="horizontal"
              value={bottomSize}
              {...LIMITS.bottom}
              direction={-1}
              label="Resize the bottom panel"
              controls="mq-bottom"
              onChange={(v) => resize({ bottomSize: v })}
            />
          )}
          <div id="mq-bottom" data-region="bottom" className="shrink-0 border-t border-default" style={bottomCollapsed ? undefined : { height: bottomSize }}>
            <BottomPanel />
          </div>
        </div>
        {!inspectorCollapsed && (
          <>
            <Splitter
              orientation="vertical"
              value={inspectorSize}
              {...LIMITS.inspector}
              direction={-1}
              label="Resize the inspector"
              controls="mq-inspector"
              onChange={(v) => resize({ inspectorSize: v })}
            />
            <aside
              id="mq-inspector"
              aria-label="Inspector"
              data-region="inspector"
              className="flex min-h-0 shrink-0 flex-col border-l border-default bg-surface"
              style={{ width: inspectorSize }}
            >
              <PanelHeader panel="inspector" title="Inspector" />
              <div className="flex min-h-0 flex-1 flex-col">
                <Inspector context={inspectorContext} />
              </div>
            </aside>
          </>
        )}
        {inspectorHidden && inspectorContext.mode !== "none" ? <EdgeToggle panel="inspector" side="right" /> : null}
        {asOf ? null : (
          <RegionBoundary name="assistant">
            {/* The assistant's own fields stay usable for a viewer. */}
            <ReadOnlyProvider value={false}>
              <AssistantDrawer />
            </ReadOnlyProvider>
          </RegionBoundary>
        )}
      </div>
      <Notices />
      <CommandPalette />
      <QuickOpen />
      <ConflictDialog />
      <NewElementHost />
      <NewDatabaseObjectHost />
      <ForeignKeyDialogHost />
      <PartDeleteHost />
      <DeleteHost />
      <StorageDialogsHost />
    </div>
  );
}
