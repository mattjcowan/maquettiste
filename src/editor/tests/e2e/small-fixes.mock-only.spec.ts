// Small usability fixes: one click flips a yes/no cell, a double-click on the diagram opens the element, the breadcrumbs
// follow the screen, Ctrl+S says everything is saved, and the Explain form picks an element by name.
import type { Page } from "@playwright/test";
import { expect, openEditor, test, workspace, keepDdlOpen } from "./fixtures";

const grid = (page: Page) => page.getByTestId("column-grid");
const cell = (page: Page, column: string, field: string) => grid(page).getByTestId(`column-row-${column}`).locator(`[data-column="${field}"]`);

test("one click flips Null in the column grid, and Space flips it back", async ({ page }) => {
  await keepDdlOpen(page);
  await page.goto("/database");
  await page.getByTestId("database-table-customers").click();
  await expect(grid(page)).toBeVisible();
  const nullable = cell(page, "name", "nullable");
  const before = await nullable.locator("span").getAttribute("aria-label");
  await nullable.click();
  await expect(nullable.locator("span")).not.toHaveAttribute("aria-label", before!);
  await expect(nullable).toBeFocused();
  await page.keyboard.press("Space");
  await expect(nullable.locator("span")).toHaveAttribute("aria-label", before!);
});

test("a double-click on an entity card opens its editor", async ({ page }) => {
  await openEditor(page);
  await page.locator('.react-flow__node[aria-label="Entity Payment"]').dblclick();
  await expect(page.getByTestId("editor-save-status")).toBeVisible();
});

test("the breadcrumbs name Settings and its tab, and Generate", async ({ page }) => {
  await page.goto("/settings/conventions");
  await expect(page.getByTestId("breadcrumbs")).toContainText("Settings");
  await expect(page.getByTestId("breadcrumbs")).toContainText("Conventions");
  await workspace(page, "Generate");
  await expect(page.getByTestId("breadcrumbs")).toContainText("Generate");
  await expect(page.getByTestId("breadcrumbs")).not.toContainText("Domain model");
});

test("Ctrl+S saves at once and says so", async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press("Control+s");
  await expect(page.getByText("All changes saved")).toBeVisible();
});
