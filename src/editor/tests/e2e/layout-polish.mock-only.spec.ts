// Layout polish: an empty first load starts with the inspector and the bottom panel closed, an empty Ctrl+K lists the
// elements opened last, and the Domain model and Databases diagrams have right-click menus on cards and the empty canvas;
// the panels open and fold by their tabs, the rail and the top bar.
import { expect, openEditor, test } from "./fixtures";

test.use({ freshLayout: true });

test("a first load starts with the empty panels closed, and the inspector opens with a selection", async ({ page }) => {
  await openEditor(page);
  await expect(page.getByRole("complementary", { name: "Inspector" })).toHaveCount(0);
  await expect(page.getByTestId("show-bottom")).toBeVisible();
  await page.locator(".react-flow__node-entity").first().click();
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
});

test("an empty Ctrl+K lists the elements opened last before the commands", async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("Payment");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Inspector: Payment" })).toBeVisible();
  await page.keyboard.press("Control+k");
  const palette = page.getByTestId("command-palette");
  await expect(palette.getByTestId("search-hit-Payment")).toBeVisible();
  await expect(palette.getByRole("option").first()).toContainText("Payment");
});

test("the diagram menus open an editor, remove a card from the diagram, and offer New entity on the empty canvas", async ({ page }) => {
  await openEditor(page);
  await page.locator(".react-flow__node-entity").first().click({ button: "right" });
  const menu = page.getByTestId("diagram-menu-card");
  await expect(menu.getByRole("menuitem")).toContainText(["Open editor", "Used", "Remove from diagram", "Delete…"]);
  await menu.getByRole("menuitem", { name: "Remove from diagram" }).click();
  await expect(page.locator(".react-flow__node-entity")).toHaveCount(4);
  // Delete… works with the explorer folded away.
  await page.keyboard.press("Alt+Shift+KeyE");
  await page.locator(".react-flow__node-entity").first().click({ button: "right" });
  await page.getByTestId("diagram-menu-card").getByRole("menuitem", { name: "Delete…" }).click();
  await expect(page.getByRole("dialog", { name: /^Delete / })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator(".react-flow__pane").click({ button: "right", position: { x: 10, y: 10 } });
  await page.getByTestId("diagram-menu-pane").getByRole("menuitem", { name: "New entity" }).click();
  await expect(page.getByRole("dialog", { name: "New entity" })).toBeVisible();
});

test("panel clicks: a folded bottom tab opens, the current rail icon folds the explorer, the top bar toggles the inspector, and Reset layout waits for the next selection", async ({
  page,
}) => {
  await openEditor(page);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const side = page.getByRole("complementary", { name: "Explorer" });
  // The bottom panel is folded on Problems: a click on Problems itself opens it.
  await expect(page.getByTestId("tab-problems")).toHaveAttribute("data-state", "active");
  await page.getByTestId("tab-problems").click();
  await expect(page.getByTestId("hide-bottom")).toBeVisible();
  // The icon of the explorer already open folds it away; a second click brings it back.
  await page.getByTestId("rail-domain-model").click();
  await expect(side).toHaveCount(0);
  await expect(page.getByTestId("rail-domain-model")).toHaveAttribute("aria-expanded", "false");
  await page.getByTestId("rail-domain-model").click();
  await expect(side).toBeVisible();
  // The top bar's inspector button.
  const toggle = page.getByTestId("topbar-inspector-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(inspector).toBeVisible();
  await toggle.click();
  await expect(inspector).toHaveCount(0);
  // Reset layout with a selection: the inspector stays closed until the next selection.
  await page.locator(".react-flow__node-entity").first().click();
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").getByRole("combobox").fill(">Reset layout");
  await page.getByRole("option", { name: "Reset layout", exact: true }).click();
  await expect(inspector).toHaveCount(0);
  await page.locator(".react-flow__node-entity").nth(1).click();
  await expect(inspector).toBeVisible();
});

test("the Databases diagram menus open a table's editor, show its uses, delete with the explorer folded, and offer New table on the canvas", async ({
  page,
}) => {
  await page.goto("/database");
  const canvas = page.getByTestId("database-canvas");
  await expect(canvas).toHaveAttribute("data-layout", "settled");
  const card = canvas.getByTestId("table-card-notes");
  await card.click({ button: "right" });
  const menu = page.getByTestId("database-menu-card");
  await expect(menu.getByRole("menuitem")).toContainText(["Open editor", "Used", "Delete…"]);
  await menu.getByRole("menuitem", { name: "Used" }).click();
  await expect(page.getByTestId("tab-references")).toHaveAttribute("data-state", "active");
  // Delete… with the explorer folded away.
  await page.keyboard.press("Alt+Shift+KeyE");
  await card.click({ button: "right" });
  await page.getByTestId("database-menu-card").getByRole("menuitem", { name: "Delete…" }).click();
  await expect(page.getByRole("dialog", { name: "Delete notes?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await canvas.locator(".react-flow__pane").click({ button: "right", position: { x: 10, y: 10 } });
  const pane = page.getByTestId("database-menu-pane");
  await expect(pane.getByRole("menuitem")).toContainText(["New table", "Fit view", "Auto-layout"]);
  await pane.getByRole("menuitem", { name: "New table" }).click();
  await expect(page.getByTestId("new-database-object-dialog")).toHaveAttribute("data-kind", "table");
  await page.keyboard.press("Escape");
  await card.click({ button: "right" });
  await page.getByTestId("database-menu-card").getByRole("menuitem", { name: "Open editor" }).click();
  await expect(page.getByRole("region", { name: "Editor: notes" })).toBeVisible();
});
