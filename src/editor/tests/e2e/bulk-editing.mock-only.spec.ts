// Bulk editing (bulk-editing-design.md): a selection of two kinds, the panel for many elements, the table view of a kind, find and
// replace, and Fix all in the Problems panel. Each change is one undo step.
import type { Page } from "@playwright/test";
import { expect, openEditor, test } from "./fixtures";

const INVOICE = "01J92P0V0FJ23CGSNKM7P1W5V7";
const CUSTOMER = "01J92P0V0ETQKXXP951CMMNHH3";
const LIFECYCLE = "01JQMCK0000000000000000001";

const explorer = (page: Page) => page.getByRole("complementary", { name: "Explorer" });
const doc = (page: Page, id: string) =>
  page.evaluate(async (id) => ((await (await fetch(`/api/model/elements/${id}`)).json()) as { json: Record<string, unknown> }).json, id);
const undo = (page: Page) => page.getByRole("button", { name: "Undo", exact: true }).click();

test("a selection of two kinds shares its menu, and the panel tags both in one step", async ({ page }) => {
  await openEditor(page);
  const side = explorer(page);
  await side.getByLabel("Search the model").fill("Invoice");
  await side.getByTestId("explorer-row-Invoice").first().click();
  await side
    .getByTestId("explorer-row-InvoiceStatus")
    .first()
    .click({ modifiers: ["ControlOrMeta"] });
  const panel = page.getByTestId("bulk-inspector");
  await expect(panel.getByTestId("bulk-kinds")).toContainText("1");
  await expect(panel).toContainText("2 elements selected");

  // The menu of the two: what both offer, and Find and replace in these….
  await side.getByTestId("explorer-row-InvoiceStatus").first().click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Tag…" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Find and replace in these…" })).toBeVisible();
  await page.keyboard.press("Escape");

  await panel.getByTestId("bulk-tags-pick").selectOption("pii");
  await panel.getByTestId("bulk-tags-add").click();
  await expect(page.getByText("Tag pii: 2 elements changed in one step.")).toBeVisible();
  await expect(panel.getByTestId("bulk-chip-pii")).toHaveAttribute("data-state", "all");
  expect((await doc(page, INVOICE)).tags).toContain("pii");

  await undo(page);
  await expect.poll(async () => (await doc(page, INVOICE)).tags ?? []).not.toContain("pii");
});

test("the table view edits cells, reviews them and applies them as one change", async ({ page }) => {
  await openEditor(page);
  const side = explorer(page);
  await side.getByTestId("explorer-domain-Billing").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open as table" }).click();
  const table = page.getByTestId("table-view");
  await expect(table).toBeVisible();
  await table.getByTestId("table-kind").selectOption("entity");
  await expect(table.getByTestId("table-count")).toContainText("rows");

  // The column picker: the tags column goes, the description stays.
  await expect(table.getByRole("columnheader", { name: "tags", exact: true })).toBeVisible();
  await table.getByTestId("table-columns").click();
  await expect(page.getByTestId("table-column-description")).toHaveAttribute("data-state", "checked");
  await page.getByTestId("table-column-tags").click();
  await page.keyboard.press("Escape");
  await expect(table.getByRole("columnheader", { name: "tags", exact: true })).toHaveCount(0);
  const row = table.getByTestId("table-row").filter({ has: page.getByRole("rowheader", { name: "Customer", exact: true }) });
  const cell = row.locator('[data-cell$=":description"]');
  await expect(cell).toBeVisible();
  await cell.dblclick();
  await row.getByRole("textbox").fill("A buyer we bill monthly.");
  await page.keyboard.press("Enter");
  await expect(table.getByTestId("table-pending")).toHaveText("1 cell changed");

  await table.getByTestId("table-review").click();
  const review = page.getByTestId("table-review-dialog");
  await expect(review).toContainText("1 row changed");
  await page.getByTestId("table-apply").click();
  await expect.poll(async () => (await doc(page, CUSTOMER)).description).toBe("A buyer we bill monthly.");
  await expect(table.getByTestId("table-pending")).toHaveText("");

  await undo(page);
  await expect.poll(async () => (await doc(page, CUSTOMER)).description).not.toBe("A buyer we bill monthly.");
  // The open table follows the model: the undone value is gone from it without Read again.
  await expect(cell).not.toHaveText("A buyer we bill monthly.");
});

test("the Domain model's ... menu and Ctrl+K reach the whole model's Export rows, Import rows and Find and replace", async ({ page }) => {
  await openEditor(page);
  await explorer(page).getByTestId("explorer-header-menu").click();
  await page.getByRole("menuitem", { name: "Export rows…" }).click();
  const exporting = page.getByRole("dialog", { name: "Export rows" });
  await expect(exporting.getByLabel("Kind")).toHaveValue("entity");
  await page.keyboard.press("Escape");
  await expect(exporting).toBeHidden();

  await page.keyboard.press("Control+k");
  await page.keyboard.type("Find and replace");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("find-replace")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Find and replace" })).toContainText("In the whole model.");
});

test("find and replace shows each change and applies them as one change; ids stay", async ({ page }) => {
  await openEditor(page);
  const side = explorer(page);
  await side.getByTestId("explorer-domain-Billing").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Find and replace…" }).click();
  const dialog = page.getByTestId("find-replace");
  await dialog.getByTestId("find-text").fill("Customer");
  await dialog.getByTestId("replace-text").fill("Client");
  await page.getByLabel("Whole word").click();
  await page.getByLabel("Match case").click();
  await page.getByTestId("find-run").click();
  await expect(page.getByTestId("find-count")).toContainText("change");
  await expect(page.getByTestId("find-change").first()).toContainText("Client");
  await page.getByTestId("find-apply").click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await doc(page, CUSTOMER)).name).toBe("Client");
  expect((await doc(page, CUSTOMER)).id).toBe(CUSTOMER);

  await undo(page);
  await expect.poll(async () => (await doc(page, CUSTOMER)).name).toBe("Customer");
});

test("Fix all fixes two findings on one element as one change", async ({ page }) => {
  await openEditor(page);
  // Two allow rights under the lifecycle's allowing default: two findings of one rule in one document.
  await page.evaluate(async (id) => {
    const read = (await (await fetch(`/api/model/elements/${id}`)).json()) as { hash: string; json: { rights: Record<string, unknown>[] } };
    const json = read.json;
    json.rights[0].access = "allow";
    json.rights.push({ id: "01JQRGT0000000000000000099", name: "MayModify", access: "allow", verbs: ["modify"] });
    const saved = await fetch(`/api/model/elements/${id}`, {
      method: "PUT",
      headers: { "content-type": "application/json", "If-Match": `"${read.hash}"` },
      body: JSON.stringify(json),
    });
    if (!saved.ok) throw new Error(await saved.text());
  }, LIFECYCLE);
  await page.getByRole("tab", { name: /Problems/ }).click();
  await page.getByTestId("problems-validate").click();
  const fix = page.getByTestId("fix-all-MQ9904");
  await expect(fix).toContainText("2");
  await fix.click();
  await expect(page.getByTestId("fix-all-summary")).toContainText("2 findings fixed in 1 element.");
  await expect(page.getByTestId("dry-run-text")).toContainText("1 file changes.");
  await page.getByTestId("fix-all-apply").click();
  await expect(page.getByTestId("fix-all")).toBeHidden();
  await expect.poll(async () => ((await doc(page, LIFECYCLE)).rights as unknown[]).length).toBe(1);
  await expect(page.getByTestId("fix-all-MQ9904")).toHaveCount(0);

  await undo(page);
  await expect.poll(async () => ((await doc(page, LIFECYCLE)).rights as unknown[]).length).toBe(3);
});
