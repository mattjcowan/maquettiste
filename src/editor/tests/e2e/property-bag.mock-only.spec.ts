// The property bag (the owner: "a properties bag (Dictionary<string,string>) for all the objects ... default functionality for
// every object in the inspector"): free keys with text values on every element, a number or true/false when chosen, declared
// keys left to their typed form; each commit one save and one undo step. A table laid out by convention edits from the inspector,
// its first edit storing it as a table file, and its columns carry tags and properties; every table has a JSON tab.
import type { Page } from "@playwright/test";
import { card, expect, openEditor, test } from "./fixtures";

const CUSTOMER = "01J92P0V0ETQKXXP951CMMNHH3";

/** One element's document, read through the API. */
const documentOf = (page: Page, id: string) =>
  page.evaluate(async (elementId) => {
    const read = await fetch("/api/model/elements/read", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: [elementId] }),
    });
    return ((await read.json()) as { elements: { json: Record<string, unknown> }[] }).elements[0]?.json;
  }, id);

const propertiesOf = async (page: Page, id: string) => (await documentOf(page, id))?.properties;

test("an entity's property bag: text by default, a number when chosen, declared keys stay typed, each commit one undo step", async ({ page }) => {
  await openEditor(page);
  await card(page, "Customer").click();
  const inspector = page.getByRole("region", { name: "Inspector: Customer" });
  const bag = inspector.getByTestId("property-bag");
  // retentionDays is declared (the retention extension, through «audited»): typed above, never a row of the bag.
  await expect(inspector.getByTestId("custom-properties")).toContainText("retentionDays");
  await expect(bag.getByTestId("property-row-retentionDays")).toHaveCount(0);

  // Add property opens a row focused on its key; the key saves with an empty text, the value on Enter.
  await bag.getByRole("button", { name: "Add property" }).click();
  await expect(bag.getByLabel("Key of the new property")).toBeFocused();
  await page.keyboard.type("owner");
  await page.keyboard.press("Tab");
  await expect.poll(() => propertiesOf(page, CUSTOMER)).toEqual({ owner: "" });
  await page.keyboard.type("finance");
  await page.keyboard.press("Enter");
  await expect.poll(() => propertiesOf(page, CUSTOMER)).toEqual({ owner: "finance" });

  // A value typed as text, then its type changed to Number: the file holds the JSON number.
  await bag.getByRole("button", { name: "Add property" }).click();
  await page.keyboard.type("priority");
  await page.keyboard.press("Tab");
  await page.keyboard.type("3");
  await page.keyboard.press("Enter");
  await expect.poll(() => propertiesOf(page, CUSTOMER)).toEqual({ owner: "finance", priority: "3" });
  await bag.getByLabel("Type of priority").selectOption("number");
  await expect.poll(() => propertiesOf(page, CUSTOMER)).toEqual({ owner: "finance", priority: 3 });
  await expect(bag.getByLabel("Type of owner")).toHaveValue("text");

  // A duplicate key is said under its row, and nothing is saved.
  await bag.getByRole("button", { name: "Add property" }).click();
  await page.keyboard.type("owner");
  await page.keyboard.press("Enter");
  await expect(bag.getByTestId("property-row-new").getByRole("alert")).toHaveText("Another property is named owner.");
  await bag.getByTestId("property-row-new").getByRole("button", { name: "Remove property" }).click();
  await expect(bag.getByTestId("property-row-new")).toHaveCount(0);
  expect(await propertiesOf(page, CUSTOMER)).toEqual({ owner: "finance", priority: 3 });

  // Remove (its tooltip names it) is one save; Undo brings the property back.
  const remove = bag.getByTestId("property-row-owner").getByRole("button", { name: "Remove property" });
  await expect(remove).toHaveAttribute("title", "Remove property");
  await remove.click();
  await expect.poll(() => propertiesOf(page, CUSTOMER)).toEqual({ priority: 3 });
  await expect(bag.getByTestId("property-row-owner")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => propertiesOf(page, CUSTOMER)).toEqual({ owner: "finance", priority: 3 });
  await expect(bag.getByLabel("Value of owner")).toHaveValue("finance");
});
