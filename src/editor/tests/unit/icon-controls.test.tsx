// The guard behind the owner's rule (tooltips on icon buttons): the shell, the explorers, the editors, the inspector,
// the settings tabs and the Generate screen render over the mock API, and every button without visible text must
// carry a title and an accessible name.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { App } from "@/app/App";
import { openTab } from "@/editors/tabs";
import type { ElementSummary } from "@/api/types";
import { scanIconControls } from "../icon-controls";
import { openPackTab } from "@/workspaces/generate/packTabs";
import { setAssistChatBase } from "@/api/assist";
import { NODE_BASE_URL } from "@/mocks/node";
import { IDS, useMockApi } from "./harness";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollTo ??= () => undefined;
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 600 });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 300 });
});

const settle = () => act(() => new Promise((r) => setTimeout(r, 150)));

describe("icon-only controls", () => {
  const api = useMockApi();

  async function renderAt(path: string) {
    window.history.replaceState(null, "", path);
    render(<App services={api.services} />);
    await waitFor(() => expect(api.services.queryClient.getQueryData(["index"])).toBeTruthy(), { timeout: 5000 });
    await settle();
  }

  // Every screen is scanned before the assertion so one run lists every unlabelled control.
  const missing = new Set<string>();
  const expectLabelled = (where: string) => {
    const scan = scanIconControls(document);
    for (const m of scan.missing) missing.add(`${where}: ${m}`);
    return scan.checked;
  };

  it("labels every icon button on the screens, the explorers and the settings tabs", async () => {
    let total = 0;
    await renderAt("/generate");
    const store = api.services.store;
    for (const view of ["domain-model", "reference-data", "databases", "diagrams", "generate"] as const) {
      act(() => store.getState().setSidebar(view));
      await settle();
      total += expectLabelled(`explorer ${view}`);
    }
    for (const path of ["/entities", "/reference-data", "/database", "/generate"]) {
      window.history.pushState(null, "", path);
      act(() => window.dispatchEvent(new PopStateEvent("popstate")));
      await settle();
      total += expectLabelled(path);
    }
    for (const tab of ["general", "tags", "categories", "stereotypes", "conventions", "locales", "validation", "project", "explorer"]) {
      window.history.pushState(null, "", `/settings/${tab}`);
      act(() => window.dispatchEvent(new PopStateEvent("popstate")));
      await settle();
      total += expectLabelled(`settings ${tab}`);
    }
    expect([...missing]).toEqual([]);
    console.log(`icon-only controls checked on the screens: ${total}`);
    expect(total).toBeGreaterThan(20);
  });

  it("labels every icon button on the editors and the inspector", async () => {
    await renderAt("/generate");
    const store = api.services.store;
    const rows = api.services.queryClient.getQueryData<ElementSummary[]>(["index"])!;
    act(() => store.getState().updateEditors((s) => openTab(s, { id: IDS.invoice, kind: "entity" }, { pin: true })));
    act(() => store.getState().select([IDS.invoice]));
    const editor = await screen.findByRole("region", { name: "Editor: Invoice" }, { timeout: 5000 });
    await settle();
    let total = expectLabelled("entity editor");
    for (const tab of ["Relationships", "Indexes", "Storage", "Seed data", "Code generation", "References"]) {
      const el = within(editor).queryByRole("tab", { name: tab });
      if (!el) continue;
      act(() => el.click());
      await settle();
      total += expectLabelled(`entity editor ${tab}`);
    }
    for (const kind of ["relation", "enum", "value-object", "scalar-type", "package"] as const) {
      const row = rows.find((r) => r.kind === kind && r.name);
      if (!row) continue;
      act(() => store.getState().updateEditors((s) => openTab(s, { id: row.id, kind }, { pin: true })));
      act(() => store.getState().select([row.id]));
      await settle();
      total += expectLabelled(`${kind} editor`);
    }
    expect([...missing]).toEqual([]);
    console.log(`icon-only controls checked on the editors: ${total}`);
    expect(total).toBeGreaterThan(10);
  });

  it("labels every icon button in the New reference type dialog, the Rows grid, the assistant, the bottom panel and a pack editor", async () => {
    await renderAt("/reference-data");
    const store = api.services.store;
    let total = 0;
    // The New reference type dialog, then the new type's Rows tab.
    fireEvent.click(await screen.findByTestId("new-reference-type"));
    const dialog = await screen.findByRole("dialog", { name: "New reference type" });
    await settle();
    total += expectLabelled("new reference type dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "UnitOfMeasure" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "New reference type" })).toBeNull());
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Rows" }), { button: 0 });
    await settle();
    fireEvent.click(await screen.findByRole("button", { name: "Add row" }, { timeout: 5000 }));
    await settle();
    total += expectLabelled("reference data rows");

    // The assistant drawer with a proposal (the chat is a stream, so it needs the absolute base under Node).
    setAssistChatBase(NODE_BASE_URL);
    fireEvent.click(screen.getByTestId("assistant-toggle"));
    const assistant = await screen.findByTestId("assistant-panel");
    fireEvent.change(await within(assistant).findByTestId("assistant-input", undefined, { timeout: 5000 }), { target: { value: "add an entity Tooltip" } });
    fireEvent.click(within(assistant).getByTestId("assistant-send"));
    await within(assistant).findByTestId("proposal-card", undefined, { timeout: 5000 });
    await settle();
    total += expectLabelled("assistant");
    fireEvent.click(screen.getByTestId("assistant-toggle"));

    // The bottom panel's tabs.
    for (const name of ["Output", "Diff", "References"]) {
      fireEvent.mouseDown(within(screen.getByTestId("bottom-panel")).getByRole("tab", { name }), { button: 0 });
      await settle();
      total += expectLabelled(`bottom panel ${name}`);
    }

    // A pack editor and its panes.
    act(() => store.getState().setSidebar("generate"));
    window.history.pushState(null, "", "/generate");
    act(() => window.dispatchEvent(new PopStateEvent("popstate")));
    await settle();
    act(() => store.getState().setGeneration(openPackTab(store.getState().generation, "sql-ddl", "units")));
    const editor = await screen.findByTestId("pack-editor", undefined, { timeout: 5000 });
    await settle();
    total += expectLabelled("pack editor");
    for (const name of ["Templates", "Parameters"]) {
      const pane = within(editor).queryByRole("tab", { name });
      if (!pane) continue;
      fireEvent.mouseDown(pane, { button: 0 });
      await settle();
      total += expectLabelled(`pack editor ${name}`);
    }
    expect([...missing]).toEqual([]);
    console.log(`icon-only controls checked on the dialogs and panels: ${total}`);
    expect(total).toBeGreaterThan(10);
  });
});
