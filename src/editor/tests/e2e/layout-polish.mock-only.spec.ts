// Layout polish: an empty first load starts with the inspector and the bottom panel closed, an empty Ctrl+K lists the
// elements opened last, and the Domain model diagram has right-click menus on cards, lines and the empty canvas.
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
