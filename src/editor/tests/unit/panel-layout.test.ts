// Panels and page state (the owner's 0.2.0 test pass): every panel collapses and restores, the layout is kept per
// browser and "Reset layout" clears it; the page state is kept per project and restored before the shell draws.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEditorStore, watchLayout } from "@/state/store";
import { DEFAULT_LAYOUT, LAYOUT_KEY, PANEL_KEYS, PANEL_NAMES, PANELS, PINNED_KEY, SCREEN_PANELS, panelForKey, readLayout } from "@/state/layout";
import { capturePage, forgetPage, pageChanged, pageKey, projectPageId, readPage, restorePage, watchPage, writePage } from "@/state/pageState";
import { openTab } from "@/editors/tabs";

const key = (code: string, mods: Partial<Record<"altKey" | "shiftKey" | "ctrlKey" | "metaKey", boolean>>) => ({
  code,
  altKey: false,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  ...mods,
});

describe("layout", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.useRealTimers());

  it("opens every panel but the DDL preview, the inspector and the bottom panel at the default sizes when nothing is saved", () => {
    expect(readLayout()).toEqual(DEFAULT_LAYOUT);
    const s = createEditorStore().getState();
    // The inspector and the bottom panel start closed (and automatic) until they have something to show.
    expect([s.explorerCollapsed, s.inspectorCollapsed, s.bottomCollapsed, s.tabsCollapsed, s.topbarCollapsed]).toEqual([false, true, true, false, false]);
    expect(s.autoPanels).toEqual(["inspector", "bottom"]);
    expect([s.explorerSize, s.inspectorSize, s.bottomSize]).toEqual([280, 360, 220]);
    // The Database screen gives its diagram the room: a narrow list, the DDL preview behind its edge.
    expect([s.tablesCollapsed, s.ddlCollapsed, s.tablesSize, s.ddlSize]).toEqual([false, true, 176, 400]);
  });

  it("reads the sizes-only format of 0.2.0 and clamps bad values", () => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({ explorer: 300, inspector: 9999, bottom: "tall", collapsed: ["bottom", "nonsense"] }));
    const layout = readLayout();
    expect(layout.explorerSize).toBe(300);
    expect(layout.inspectorSize).toBe(560);
    expect(layout.bottomSize).toBe(220);
    expect(layout.collapsed).toEqual({
      explorer: false,
      inspector: false,
      bottom: true,
      tabs: false,
      topbar: false,
      tables: false,
      ddl: false,
      packFiles: false,
      templatePreview: false,
      unitHelp: false,
    });
    localStorage.setItem(LAYOUT_KEY, "{not json");
    expect(readLayout()).toEqual(DEFAULT_LAYOUT);
  });

  it("saves every panel's toggle at once and brings it back in a new store", () => {
    const store = createEditorStore();
    const stop = watchLayout(store);
    // Every panel hidden (the DDL preview starts hidden: its toggle with a value leaves it so).
    for (const panel of PANELS) store.getState().toggle(panel, true);
    store.getState().pinExplorer("databases");
    stop();
    expect(JSON.parse(localStorage.getItem(LAYOUT_KEY)!).collapsed).toEqual([
      "explorer",
      "inspector",
      "bottom",
      "tabs",
      "topbar",
      "tables",
      "ddl",
      "packFiles",
      "templatePreview",
      "unitHelp",
    ]);
    const again = createEditorStore().getState();
    expect([again.explorerCollapsed, again.inspectorCollapsed, again.bottomCollapsed, again.tabsCollapsed, again.topbarCollapsed]).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
    expect([again.tablesCollapsed, again.ddlCollapsed]).toEqual([true, true]);
    expect([again.packFilesCollapsed, again.templatePreviewCollapsed, again.unitHelpCollapsed]).toEqual([true, true, true]);
    expect(again.explorer.pinned).toBe("databases");
    // A toggle with an explicit value is idempotent.
    again.toggle("explorer", true);
    expect(again.explorerCollapsed).toBe(true);
  });

  it("a toggle ends a panel's automatic state, and the user's choice is saved", () => {
    vi.useFakeTimers();
    const store = createEditorStore();
    const stop = watchLayout(store, 300);
    // Closing another panel saves it, and leaves the automatic ones out of the saved list.
    store.getState().toggle("topbar");
    expect(JSON.parse(localStorage.getItem(LAYOUT_KEY)!)).toMatchObject({ collapsed: ["topbar", "ddl"], auto: ["inspector", "bottom"] });
    // The user opening the inspector is kept from then on.
    store.getState().toggle("inspector", false);
    expect(store.getState().autoPanels).toEqual(["bottom"]);
    stop();
    const again = createEditorStore().getState();
    expect([again.inspectorCollapsed, again.bottomCollapsed, again.topbarCollapsed, again.autoPanels]).toEqual([false, true, true, ["bottom"]]);
  });

  it("the first thing the inspector has to show opens it once and ends its automatic state", () => {
    const store = createEditorStore();
    store.getState().inspectorContent(null);
    expect(store.getState().inspectorCollapsed).toBe(true);
    store.getState().inspectorContent("a");
    expect([store.getState().inspectorCollapsed, store.getState().autoPanels]).toEqual([false, ["bottom"]]);
    // The user closing it later is not undone by the next selection.
    store.getState().toggle("inspector", true);
    store.getState().inspectorContent("b");
    expect(store.getState().inspectorCollapsed).toBe(true);
  });

  it("after Reset layout the inspector stays closed for what was selected, on any screen, and opens on the next selection", () => {
    const store = createEditorStore();
    store.getState().select(["a"]);
    store.getState().inspectorContent("a");
    store.getState().resetLayout();
    store.getState().inspectorContent("a");
    expect(store.getState().inspectorCollapsed).toBe(true);
    store.getState().select(["b"]);
    store.getState().inspectorContent("b");
    expect(store.getState().inspectorCollapsed).toBe(false);
    // Reset on a screen with nothing for the inspector (Settings), then back to the same selection: it stays closed.
    store.getState().resetLayout();
    store.getState().inspectorContent(null);
    store.getState().inspectorContent("b");
    expect(store.getState().inspectorCollapsed).toBe(true);
    store.getState().select(["c"]);
    store.getState().inspectorContent("c");
    expect(store.getState().inspectorCollapsed).toBe(false);
  });

  it("the first validation with findings opens Problems once; a clean one keeps it closed and a later problem does not open it", () => {
    const found = createEditorStore();
    found.getState().decideProblems(true);
    expect([found.getState().bottomCollapsed, found.getState().autoPanels]).toEqual([false, ["inspector"]]);
    found.getState().toggle("bottom", true);
    found.getState().decideProblems(true);
    expect(found.getState().bottomCollapsed).toBe(true);

    const clean = createEditorStore();
    clean.getState().decideProblems(false);
    clean.getState().decideProblems(true);
    expect([clean.getState().bottomCollapsed, clean.getState().autoPanels]).toEqual([true, ["inspector", "bottom"]]);
  });

  it("opening the bottom panel by a tab, References or a diff ends its automatic state and survives a reload", () => {
    vi.useFakeTimers();
    for (const open of [
      (s: ReturnType<typeof createEditorStore>) => s.getState().setBottomTab("output"),
      (s: ReturnType<typeof createEditorStore>) => s.getState().showReferences("an-id"),
      (s: ReturnType<typeof createEditorStore>) => s.getState().showDiff({ planId: "p", path: "a.sql", kind: "added" }),
    ]) {
      localStorage.clear();
      const store = createEditorStore();
      const stop = watchLayout(store, 300);
      open(store);
      expect([store.getState().bottomCollapsed, store.getState().autoPanels]).toEqual([false, ["inspector"]]);
      stop();
      expect(readLayout().auto).toEqual(["inspector"]);
      const again = createEditorStore().getState();
      expect([again.bottomCollapsed, again.inspectorCollapsed]).toEqual([false, true]);
    }
  });

  it("a saved layout without the automatic list keeps every panel as the user left it", () => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({ collapsed: [] }));
    const s = createEditorStore().getState();
    expect([s.inspectorCollapsed, s.bottomCollapsed, s.autoPanels]).toEqual([false, false, []]);
    // Whatever the layout kept stays: nothing opens or closes by itself.
    s.decideProblems(false);
    s.inspectorContent("a");
    expect([s.inspectorCollapsed, s.bottomCollapsed]).toEqual([false, false]);
  });

  it("saves a resize after the last move", () => {
    vi.useFakeTimers();
    const store = createEditorStore();
    const stop = watchLayout(store, 300);
    store.setState({ explorerSize: 300 });
    store.setState({ explorerSize: 320 });
    expect(localStorage.getItem(LAYOUT_KEY)).toBeNull();
    vi.advanceTimersByTime(300);
    expect(JSON.parse(localStorage.getItem(LAYOUT_KEY)!).explorer).toBe(320);
    store.setState({ inspectorSize: 400 });
    stop(); // a pending resize is written on the way out
    expect(JSON.parse(localStorage.getItem(LAYOUT_KEY)!).inspector).toBe(400);
  });

  it("Reset layout gives the first-load state (the DDL preview, the inspector and Problems closed and automatic, the Problems decision to be made again) at the default sizes, unpins and clears what was saved", () => {
    const store = createEditorStore();
    const stop = watchLayout(store);
    store.getState().toggle("inspector");
    store.getState().toggle("topbar");
    store.getState().toggle("tables");
    store.getState().toggle("ddl");
    store.getState().toggle("packFiles");
    store.getState().toggle("unitHelp");
    store.getState().pinExplorer("diagrams");
    store.setState({ explorerSize: 400, templatePreviewSize: 700, tablesSize: 300, ddlSize: 600 });
    stop();
    store.getState().resetLayout();
    const s = store.getState();
    expect([s.explorerCollapsed, s.inspectorCollapsed, s.bottomCollapsed, s.tabsCollapsed, s.topbarCollapsed]).toEqual([false, true, true, false, false]);
    expect([s.autoPanels, s.problemsDecided]).toEqual([["inspector", "bottom"], false]);
    expect([s.tablesCollapsed, s.ddlCollapsed]).toEqual([false, true]);
    expect([s.tablesSize, s.ddlSize]).toEqual([176, 400]);
    expect([s.packFilesCollapsed, s.templatePreviewCollapsed, s.unitHelpCollapsed]).toEqual([false, false, false]);
    expect(s.explorerSize).toBe(280);
    expect([s.packFilesSize, s.templatePreviewSize, s.unitHelpSize]).toEqual([192, 360, 256]);
    expect(s.explorer.pinned).toBeNull();
    expect(localStorage.getItem(LAYOUT_KEY)).toBeNull();
    expect(localStorage.getItem(PINNED_KEY)).toBeNull();
  });

  it("keeps the Database screen's two panels and their widths in the layout, keyed to that screen", () => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({ collapsed: ["tables", "ddl"] }));
    expect(readLayout().collapsed).toMatchObject({ tables: true, ddl: true, explorer: false });
    // A saved list says every panel: the DDL preview opened once stays open.
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({ collapsed: [], tables: 250, ddl: 9000 }));
    expect(readLayout()).toMatchObject({ collapsed: { tables: false, ddl: false }, tablesSize: 250, ddlSize: 800 });
    expect(SCREEN_PANELS).toMatchObject({ tables: "database", ddl: "database" });
    expect(PANEL_KEYS.tables.label).toBe("Alt+Shift+L");
    expect(PANEL_KEYS.ddl.label).toBe("Alt+Shift+D");
    expect(new Set(PANELS.map((p) => PANEL_KEYS[p].code)).size).toBe(PANELS.length);
  });

  it("keeps the pack editor's three panes and their sizes in the layout, keyed to the Generate screen", () => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({ collapsed: ["templatePreview"], packFiles: 250, templatePreview: 5000, unitHelp: "wide" }));
    const layout = readLayout();
    expect(layout.collapsed).toMatchObject({ packFiles: false, templatePreview: true, unitHelp: false });
    expect([layout.packFilesSize, layout.templatePreviewSize, layout.unitHelpSize]).toEqual([250, 960, 256]);
    expect(SCREEN_PANELS).toMatchObject({ packFiles: "generate", templatePreview: "generate", unitHelp: "generate" });
    expect([PANEL_KEYS.packFiles.label, PANEL_KEYS.templatePreview.label, PANEL_KEYS.unitHelp.label]).toEqual(["Alt+Shift+F", "Alt+Shift+V", "Alt+Shift+U"]);
    expect([PANEL_NAMES.packFiles, PANEL_NAMES.templatePreview, PANEL_NAMES.unitHelp]).toEqual(["pack files", "template preview", "unit help"]);
  });

  it("saves a pane resize of the pack editor after the last move", () => {
    vi.useFakeTimers();
    const store = createEditorStore();
    const stop = watchLayout(store, 300);
    store.setState({ unitHelpSize: 320 });
    vi.advanceTimersByTime(300);
    expect(JSON.parse(localStorage.getItem(LAYOUT_KEY)!).unitHelp).toBe(320);
    stop();
    expect(createEditorStore().getState().unitHelpSize).toBe(320);
  });

  it("maps Alt+Shift and a physical letter to a panel, and nothing else", () => {
    expect(panelForKey(key("KeyE", { altKey: true, shiftKey: true }))).toBe("explorer");
    expect(panelForKey(key("KeyP", { altKey: true, shiftKey: true }))).toBe("inspector");
    expect(panelForKey(key("KeyJ", { altKey: true, shiftKey: true }))).toBe("bottom");
    expect(panelForKey(key("KeyO", { altKey: true, shiftKey: true }))).toBe("tabs");
    expect(panelForKey(key("KeyH", { altKey: true, shiftKey: true }))).toBe("topbar");
    expect(panelForKey(key("KeyL", { altKey: true, shiftKey: true }))).toBe("tables");
    expect(panelForKey(key("KeyD", { altKey: true, shiftKey: true }))).toBe("ddl");
    expect(panelForKey(key("KeyT", { altKey: true, shiftKey: true }))).toBeNull(); // the browser's toolbar
    expect(panelForKey(key("KeyE", { altKey: true }))).toBeNull();
    expect(panelForKey(key("KeyE", { altKey: true, shiftKey: true, ctrlKey: true }))).toBeNull();
    expect(panelForKey(key("Escape", {}))).toBeNull();
    expect(panelForKey(key("KeyI", { altKey: true, shiftKey: true }))).toBeNull(); // the browser's
  });
});

describe("page state", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.useRealTimers());

  function worked() {
    const store = createEditorStore();
    const s = store.getState();
    s.setSidebar("databases");
    s.select(["db:main"]);
    s.setSidebar("domain-model");
    s.select(["e:billing.invoice"]);
    s.explorer.views["domain-model"].expanded.add("p:billing");
    s.updateEditors((e) =>
      openTab(openTab(e, { id: "e:billing.invoice", kind: "entity" }, { pin: true }), { id: "e:billing.customer", kind: "entity" }, { pin: true }),
    );
    s.setGeneration({ chosenPacks: ["sql-ddl"] });
    s.setSettingsTab("locales");
    return store;
  }

  it("round-trips per project and keeps projects apart", () => {
    const page = capturePage(worked().getState());
    writePage("billing", page);
    expect(readPage("billing")).toEqual(page);
    expect(readPage("other")).toBeNull();
    expect(localStorage.getItem(pageKey("billing"))).not.toBeNull();
  });

  it("restores the explorer, expanded rows, tabs, selections, packs and Settings tab; the address keeps the active selection", () => {
    writePage("billing", capturePage(worked().getState()));
    const store = createEditorStore();
    restorePage(store, readPage("billing")!, "entities");
    const s = store.getState();
    expect(s.explorer.active).toBe("domain-model");
    expect([...s.explorer.views["domain-model"].expanded]).toEqual(["p:billing"]);
    expect(s.editors.tabs.map((t) => t.id)).toEqual(["e:billing.invoice", "e:billing.customer"]);
    expect(s.editors.active).toBe(s.editors.tabs[1].key);
    expect(s.selectionBy).toEqual({ databases: ["db:main"] });
    expect(s.generation.chosenPacks).toEqual(["sql-ddl"]);
    expect(s.settingsTab).toBe("locales");
    expect(s.workspace).toBe("entities");
  });

  it("opens the address's screen with its own sidebar when the saved one belongs to another screen", () => {
    const store = createEditorStore();
    store.getState().setSidebar("generate");
    writePage("billing", capturePage(store.getState()));
    const fresh = createEditorStore();
    restorePage(fresh, readPage("billing")!, "entities");
    expect(fresh.getState().explorer.active).toBe("domain-model");
    const generate = createEditorStore();
    restorePage(generate, readPage("billing")!, "generate");
    expect(generate.getState().explorer.active).toBe("generate");
  });

  it("drops what it cannot trust", () => {
    localStorage.setItem(
      pageKey("billing"),
      JSON.stringify({
        explorer: "nowhere",
        expanded: { bogus: ["x"], diagrams: [1, "d:a"] },
        editors: { tabs: [{ key: "t1", id: "x", kind: "diagram" }, "junk"], active: "t1" },
      }),
    );
    const page = readPage("billing")!;
    expect(page.explorer).toBe("domain-model");
    expect(page.expanded).toEqual({ diagrams: ["d:a"] });
    expect(page.editors).toEqual({ tabs: [], active: null, view: {}, next: 1 });
    expect(page.chosenPacks).toBeNull();
  });

  it("saves after the last change, on an in-place expansion, and at once when the page is hidden", () => {
    vi.useFakeTimers();
    const store = createEditorStore();
    const stop = watchPage(store, "billing", 300);
    store.getState().setSettingsTab("tags");
    expect(readPage("billing")).toBeNull();
    vi.advanceTimersByTime(300);
    expect(readPage("billing")?.settingsTab).toBe("tags");
    store.getState().explorer.views.diagrams.expanded.add("d:folder");
    pageChanged();
    vi.advanceTimersByTime(300);
    expect(readPage("billing")?.expanded.diagrams).toEqual(["d:folder"]);
    store.getState().setGeneration({ chosenPacks: [] });
    window.dispatchEvent(new Event("pagehide"));
    expect(readPage("billing")?.chosenPacks).toEqual([]);
    stop();
    pageChanged(); // no watcher: nothing happens
  });

  it("is keyed by the project key, moves a name-keyed state once, and drops the 0.2.0 global explorer keys", () => {
    expect(projectPageId({ name: "billing", projectKey: "0123456789abcdef" })).toBe("0123456789abcdef");
    expect(projectPageId({ name: "billing" })).toBe("billing");
    localStorage.setItem("mq.explorer.active", "diagrams");
    localStorage.setItem("mq.explorer.expanded.diagrams", '["d:folder"]');
    writePage("billing", capturePage(createEditorStore().getState()));
    expect(localStorage.getItem("mq.explorer.active")).toBeNull();
    expect(localStorage.getItem("mq.explorer.expanded.diagrams")).toBeNull();
    expect(readPage("0123456789abcdef", "billing")).not.toBeNull();
    expect(localStorage.getItem(pageKey("billing"))).toBeNull();
    expect(localStorage.getItem(pageKey("0123456789abcdef"))).not.toBeNull();
    expect(readPage("fedcba9876543210", "other")).toBeNull();
  });

  it("forgets a project's page state and puts the explorer, tabs and selections back to their defaults", () => {
    const store = createEditorStore();
    store.getState().setSidebar("diagrams");
    store.getState().explorer.views.diagrams.expanded.add("d:folder");
    store.getState().setSettingsTab("tags");
    writePage("billing", capturePage(store.getState()));
    forgetPage(store, "billing");
    expect(localStorage.getItem(pageKey("billing"))).toBeNull();
    const s = store.getState();
    expect(s.explorer.active).toBe("domain-model");
    expect(s.explorer.views.diagrams.expanded.size).toBe(0);
    expect(s.editors.tabs).toEqual([]);
    expect(s.settingsTab).toBeNull();
    expect(s.selectionBy).toEqual({});
  });
});
