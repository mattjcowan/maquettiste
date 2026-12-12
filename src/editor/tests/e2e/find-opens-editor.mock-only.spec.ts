// Finding an element opens its editor: the inspector's Open editor and the palette's Go to element; a table answers
// once in the palette, and going to it drops the previous selection from the address.
import { expect, openEditor, test } from "./fixtures";

const PURCHASE_APPROVAL = "01JQPRC0000000000000000002";

test("the inspector's Open editor and the palette open the editor of a process, and a table answers once and drops the selection", async ({ page }) => {
  await openEditor(page, `/?sel=${PURCHASE_APPROVAL}`);
  await expect(page).toHaveURL(new RegExp(`sel=${PURCHASE_APPROVAL}`));
  await expect(page.getByTestId("inspector-title")).toHaveText("PurchaseApproval");
  await page.getByTestId("inspector").getByTestId("inspector-open-editor").click();
  await expect(page.getByTestId("element-editor")).toHaveAttribute("data-id", PURCHASE_APPROVAL);

  await page.keyboard.press("Control+k");
  const box = page.getByRole("dialog").getByRole("combobox");
  await box.fill("PurchaseApproval");
  await page
    .getByRole("option", { name: /PurchaseApproval/ })
    .first()
    .click();
  await expect(page.getByTestId("element-editor")).toHaveAttribute("data-id", PURCHASE_APPROVAL);

  await page.keyboard.press("Control+k");
  await box.fill("invoices");
  const rows = page.getByRole("option", { name: /^invoices\b/i });
  await expect(rows.first()).toBeVisible();
  const names = await rows.allTextContents();
  expect(names.filter((n) => /table/i.test(n)).length, names.join(" | ")).toBe(1);
  await page
    .getByRole("option", { name: /invoices.*table/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/database/);
  await expect(page).not.toHaveURL(new RegExp(PURCHASE_APPROVAL));
});
