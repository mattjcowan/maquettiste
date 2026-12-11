// Ctrl/Cmd+S (app/shortcuts.ts): every pending draft is saved at once, then a short status says how it went.
import { describe, expect, it } from "vitest";
import { saveAll } from "@/app/shortcuts";
import { createEditorStore } from "@/state/store";

describe("saveAll", () => {
  it("flushes the drafts and says all changes are saved", async () => {
    const store = createEditorStore();
    let flushed = 0;
    await saveAll({ flushAll: async () => void flushed++ }, store);
    expect(flushed).toBe(1);
    expect(store.getState().notice).toMatchObject({ text: "All changes saved", level: "info" });
  });

  it("says so when a draft could not be saved", async () => {
    const store = createEditorStore();
    store.getState().setDraft({
      id: "E1",
      channel: "element",
      json: {},
      baseJson: {},
      baseHash: "h",
      status: "invalid",
      diagnostics: [],
      error: null,
      conflict: null,
    } as never);
    await saveAll({ flushAll: async () => undefined }, store);
    expect(store.getState().notice).toMatchObject({ level: "error" });
  });
});
