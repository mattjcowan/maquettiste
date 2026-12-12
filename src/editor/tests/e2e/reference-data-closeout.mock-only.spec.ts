// The reference-data close-out (reference-types-seeds-localization.md §5 steps 4, 7 and 8) in the mock: a header field edited while
// French is the content locale writes the French translation with the default text as the placeholder.
import { expect, openEditor, test } from "./fixtures";

const INVOICE = "01J92P0V0FJ23CGSNKM7P1W5V7";

test("a header field edited in French writes the French translation", async ({ page }) => {
  await openEditor(page, "/?mock=locales");
  const switcher = page.getByTestId("locale-switcher");
  await switcher.click();
  await page.getByRole("menuitemradio", { name: /French \(fr\)/ }).click();
  await expect(switcher).toContainText("French (fr)");
  const side = page.getByRole("complementary", { name: "Explorer" });
  await side.getByLabel("Search the model").fill("Invoice");
  await side
    .getByRole("treeitem", { name: /^Facture/ })
    .first()
    .click();

  const header = page.getByTestId("inspector").locator('input[data-locale="fr"]').first();
  await expect(header).toHaveValue("Facture");
  await header.fill("Facture émise");
  await header.press("Tab");
  await expect
    .poll(async () =>
      page.evaluate(async (id) => {
        const r = await fetch(`/api/localization/fr/entries?owner=${id}`);
        const body = (await r.json()) as { entries: { field: string; translation: string | null }[] };
        return body.entries.find((e) => e.field === "displayName")?.translation;
      }, INVOICE),
    )
    .toBe("Facture émise");
});
