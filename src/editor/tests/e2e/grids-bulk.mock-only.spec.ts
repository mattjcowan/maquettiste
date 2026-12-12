// The attribute grid and the column grid catch up with the reference data grid: select many rows, paste from a spreadsheet,
// reorder, duplicate, add and delete; each action is one save, so one undo step.
import type { Locator, Page } from "@playwright/test";
import { expect, keepDdlOpen, test, workspace } from "./fixtures";

test.beforeEach(({ page }) => keepDdlOpen(page));

/** Pastes text into the focused element, as a spreadsheet's copy would arrive. */
const paste = (page: Page, text: string) =>
  page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData("text/plain", t);
    document.activeElement?.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);

const undo = (page: Page) => page.getByRole("button", { name: "Undo" }).click();

const cells = (grid: Locator, field: string) => grid.locator(`td[data-column="${field}"]`);

test("the column grid: range, paste, reorder, duplicate, add and delete, each undone in one step", async ({ page }) => {
  await page.goto("/database");
  await workspace(page, "Databases");
  await page.getByTestId("database-table-customers").click();
  const grid = page.getByTestId("column-grid");
  await expect(grid).toBeVisible();
  const names = cells(grid, "name");
  const before = await names.allTextContents();
  const n = before.length;

  // Add a column with Ctrl+Enter: its name opens for typing.
  await names.first().click();
  await page.keyboard.press("Control+Enter");
  await expect(names).toHaveCount(n + 1);
  await page.keyboard.press("Escape");
  const withNew = await names.allTextContents();
  await undo(page);
  await expect(names).toHaveText(before);
  await page.getByTestId("add-column").click();
  await expect(names).toHaveCount(n + 1);
  await page.keyboard.press("Escape");
  await expect(names).toHaveText(withNew);

  // Paste three rows from the last row: it is written over and two new columns follow; "maybe" and the existing name are left out.
  await names.last().click();
  await paste(page, "Name\tType\tNull\nnote_a\tint32\tyes\nnote_b\tstring\tmaybe\nnote_c\tbool\tno\n");
  await expect(names).toHaveCount(n + 3);
  // The name over the existing column is left out (a rename is made on its own); the new column takes its name.
  await expect(names.nth(n)).toHaveText("column_1");
  await expect(cells(grid, "type").nth(n)).toHaveText("int32");
  await expect(names.nth(n + 1)).toHaveText("note_b");
  await expect(cells(grid, "type").nth(n + 1)).toHaveText("string");
  await expect(names.nth(n + 2)).toHaveText("note_c");
  await undo(page);
  await expect(names).toHaveText(withNew);

  // Move the last two columns up, duplicate them, then delete the copies.
  await names.nth(n).click();
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Alt+ArrowUp");
  await expect(names.nth(n - 2)).toHaveText(withNew[n - 1]);
  await page.keyboard.press("Control+d");
  await expect(names).toHaveCount(n + 3);
  await page.keyboard.press("Control+Delete");
  await expect(names).toHaveCount(n + 1);
  await undo(page);
  await expect(names).toHaveCount(n + 3);
  await undo(page);
  await expect(names).toHaveCount(n + 1);
  await undo(page);
  await expect(names).toHaveText(withNew);
  await undo(page);
  await expect(names).toHaveText(before);
});
