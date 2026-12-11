// Export rows… and Import rows… on a domain of the Domain model explorer: the export downloads a CSV file named after the
// kind and list; the import previews what changes, refuses a stale or unknown row, applies as one change, and Undo reverts it.
import { expect, openEditor, test } from "./fixtures";

const CUSTOMER = "01J92P0V0ETQKXXP951CMMNHH3";

const description = (page: import("@playwright/test").Page) =>
  page.evaluate(async (id) => ((await (await fetch(`/api/model/elements/${id}`)).json()) as { json: { description?: string } }).json.description, CUSTOMER);

const nameOf = (page: import("@playwright/test").Page) =>
  page.evaluate(async (id) => ((await (await fetch(`/api/model/elements/${id}`)).json()) as { json: { name: string } }).json.name, CUSTOMER);

test("export rows downloads a file; import rows previews, applies as one change, and undo reverts it", async ({ page }) => {
  await openEditor(page);
  const side = page.getByRole("complementary", { name: "Explorer" });
  const menu = page.getByTestId("row-menu");

  // Export: the kind, then one of its lists.
  await side.getByTestId("explorer-domain-Billing").click({ button: "right" });
  await menu.getByRole("menuitem", { name: "Export rows…" }).click();
  const exporting = page.getByTestId("export-rows-dialog");
  await expect(exporting).toBeVisible();
  await exporting.getByLabel("Kind").selectOption("entity");
  const plain = page.waitForEvent("download");
  await exporting.getByTestId("export-rows-download").click();
  expect((await plain).suggestedFilename()).toBe("entity.csv");

  await side.getByTestId("explorer-domain-Billing").click({ button: "right" });
  await menu.getByRole("menuitem", { name: "Export rows…" }).click();
  await exporting.getByLabel("Kind").selectOption("entity");
  await exporting.getByLabel("List").selectOption("attributes");
  const list = page.waitForEvent("download");
  await exporting.getByTestId("export-rows-download").click();
  expect((await list).suggestedFilename()).toBe("entity-attributes.csv");

  // Import: a refused row blocks Apply and says why.
  await side.getByTestId("explorer-domain-Billing").click({ button: "right" });
  await menu.getByRole("menuitem", { name: "Import rows…" }).click();
  const importing = page.getByTestId("import-rows-dialog");
  await importing.getByLabel("Kind").selectOption("entity");
  await importing.getByLabel("Or paste the CSV text").fill(`@id,@hash,description\n${CUSTOMER},${"0".repeat(64)},Nope.\n`);
  await importing.getByTestId("import-rows-preview").click();
  await expect(importing.getByTestId("import-rows-row-refused")).toContainText("changed after the export");
  await expect(importing.getByTestId("import-rows-apply")).toBeDisabled();

  // A good row from a picked file, which renames the element: preview, apply.
  const before = await description(page);
  await importing.getByLabel("CSV file").setInputFiles({
    name: "entity.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`@id,name,description\n${CUSTOMER},Client,Someone we invoice.\n`),
  });
  await expect(importing.getByTestId("import-rows-file-info")).toContainText("entity.csv");
  await expect(importing.getByLabel("Or paste the CSV text")).toBeDisabled();
  await importing.getByTestId("import-rows-preview").click();
  await expect(importing.getByTestId("import-rows-summary")).toContainText("1 row changed");
  await expect(importing.getByTestId("import-rows-row-changed")).toContainText("description");
  expect(await description(page)).toBe(before);
  await importing.getByTestId("import-rows-apply").click();
  await expect(importing).toBeHidden();
  expect(await description(page)).toBe("Someone we invoice.");
  expect(await nameOf(page)).toBe("Client");

  // One undo puts the old name and text back.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => description(page)).toBe(before);
  expect(await nameOf(page)).toBe("Customer");
});
