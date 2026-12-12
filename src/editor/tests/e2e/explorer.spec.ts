// The rail of explorers and the tree (explorer-redesign.md 1.0, 1.1, 1.8, 3.4): the owner's rail order, one
// explorer at a time under a header naming it with its totals, expansion kept per explorer and selection kept
// across rail switches, the keyboard model, the row menus, a domain's Open, and the pinned second explorer.
import { expect, openEditor, test, workspace } from "./fixtures";

const explorer = (page: import("@playwright/test").Page) => page.getByRole("complementary", { name: "Explorer" });

test("the rail shows one explorer at a time, under a header with its totals", async ({ page }) => {
  await openEditor(page);
  const rail = page.getByRole("navigation", { name: "Explorers" });
  const names = await rail.getByRole("button").evaluateAll((buttons) => buttons.map((b) => b.getAttribute("aria-label")));
  expect(names).toEqual(["Domain model", "Processes", "Reference data", "Databases", "Diagrams", "Generate", "Settings", "Account"]);

  const side = explorer(page);
  const title = page.getByTestId("inspector-title");
  await expect(title).toHaveText("Select an element in Domain model");
  await expect(side.getByRole("heading", { name: "Domain model" })).toBeVisible();
  await expect(side.getByTestId("explorer-totals")).toContainText("domain");
  await expect(side.getByRole("tree")).toHaveCount(1);
  const billing = side.getByTestId("explorer-domain-Billing");
  await expect(billing).toHaveAttribute("aria-expanded", "false");
  await billing.click();
  await expect(billing).toHaveAttribute("aria-expanded", "true");

  // Select Invoice, then switch: the Databases explorer replaces the Domain model one and the centre shows the
  // Database screen.
  await side.getByLabel("Search the model").fill("Invoice");
  await side.getByTestId("explorer-row-Invoice").click();
  await expect(page.getByRole("region", { name: "Inspector: Invoice" })).toBeVisible();
  await expect(title).toHaveText("Invoice");
  await side.getByLabel("Search the model").fill("");
  // Another explorer has its own (empty) selection.
  await workspace(page, "Diagrams");
  await expect(title).toHaveText("Select an element in Diagrams");
  await workspace(page, "Databases");
  await expect(page.getByTestId("workspace-database")).toBeVisible();
  await expect(side.getByRole("heading", { name: "Databases" })).toBeVisible();
  await expect(side.getByRole("tree")).toHaveCount(1);
  await expect(side.getByRole("tree", { name: "Databases" }).getByTestId("explorer-folder-main")).toBeVisible();
  await expect(side.getByRole("tree", { name: "Domain model" })).toHaveCount(0);
  // The path above the screen names the screen, not the element picked on another one.
  await expect(page.getByTestId("breadcrumbs")).toContainText("Databases");
  await expect(page.getByTestId("breadcrumbs")).not.toContainText("Invoice");

  // Back to Domain model: its expansion was kept, and the selection outlived the switch.
  await workspace(page, "Domain model");
  await expect(side.getByTestId("explorer-domain-Billing")).toHaveAttribute("aria-expanded", "true");
  await expect(side.getByTestId("explorer-row-Invoice")).toHaveAttribute("aria-selected", "true");
  await expect(title).toHaveText("Invoice");

  // An editor tab shows its element in the inspector.
  await side.getByLabel("Search the model").fill("Payment");
  await side.getByTestId("explorer-row-Payment").dblclick();
  await expect(page.getByRole("region", { name: "Editor: Payment" })).toBeVisible();
  await expect(title).toHaveText("Payment");

  // Generate lists its packs in the sidebar and shows the open pack; Settings keeps the sidebar and opens its screen.
  await workspace(page, "Generate");
  await expect(side.getByTestId("explorer-generate")).toBeVisible();
  await expect(side.getByRole("tree")).toHaveCount(1);
  await expect(side.getByRole("tree", { name: "Packs" })).toBeVisible();
  await expect(page.getByTestId("breadcrumbs")).toContainText("Generate");
  await expect(page.getByTestId("breadcrumbs")).not.toContainText("Domain model");
  await expect(title).toHaveText("Select a pack in Generate");
  await side.getByRole("tree", { name: "Packs" }).getByTestId("pack-row-p:sql-ddl").getByText("sql-ddl", { exact: true }).click();
  await expect(page.getByTestId("pack-editor")).toBeVisible();
  await expect(title).toHaveText("sql-ddl");
  await workspace(page, "Settings");
  await expect(page.getByTestId("workspace-settings")).toBeVisible();
  await expect(page.getByTestId("rail-settings")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("complementary", { name: "Inspector" })).toHaveCount(0);
  await page.getByTestId("settings-workspace").getByRole("tab", { name: "Conventions" }).click();
  await expect(page.getByTestId("breadcrumbs")).toContainText("Settings");
  await expect(page.getByTestId("breadcrumbs")).toContainText("Conventions");

  // Back to the domain model: its selection is still its own.
  await workspace(page, "Domain model");
  await expect(title).toHaveText("Payment");
});

test("keyboard, row menus and a domain's Open", async ({ page }) => {
  await openEditor(page);
  const side = explorer(page);
  const tree = side.getByRole("tree", { name: "Domain model" });
  await tree.focus();
  await page.keyboard.press("Home");
  const billing = side.getByTestId("explorer-domain-Billing");
  await expect(tree).toHaveAttribute("aria-activedescendant", (await billing.getAttribute("id"))!);
  await page.keyboard.press("ArrowRight");
  await expect(billing).toHaveAttribute("aria-expanded", "true");
  // Type-ahead to the Entities folder, open it, go to its first entity and open it with Enter.
  await page.keyboard.type("ent");
  const entities = billing.locator("xpath=following-sibling::*").and(side.getByTestId("explorer-folder-Entities"));
  await expect(tree).toHaveAttribute("aria-activedescendant", (await entities.first().getAttribute("id"))!);
  await page.keyboard.press("ArrowRight");
  await expect(entities.first()).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: /^Inspector: / })).toBeVisible();

  // Shift+F10 opens the row's menu; Escape closes it.
  await page.keyboard.press("Shift+F10");
  const menu = page.getByTestId("row-menu");
  await expect(menu.getByRole("menuitem", { name: "Open", exact: true })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Delete" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // A domain's menu: Open shows the domain editor, General, Tags and Categories (1.11).
  await billing.click({ button: "right" });
  await menu.getByRole("menuitem", { name: "Open", exact: true }).click();
  const editor = page.getByTestId("element-editor");
  await expect(editor).toHaveAttribute("data-kind", "package");
  for (const tab of ["General", "Tags", "Categories"]) await expect(editor.getByRole("tab", { name: tab })).toBeVisible();
  await editor.getByRole("tab", { name: "Tags" }).click();
  await expect(editor.getByRole("tabpanel")).toContainText("This domain's tags");
  await expect(editor.getByTestId("inherited-tag-vocabulary")).toContainText("global");
});

test("a second explorer pinned beside the first, off by default", async ({ page }) => {
  await openEditor(page);
  const side = explorer(page);
  const title = page.getByTestId("inspector-title");
  await expect(side.getByRole("tree")).toHaveCount(1);
  await side.getByLabel("Search the model").fill("Invoice");
  await side.getByTestId("explorer-row-Invoice").first().click();
  await expect(title).toHaveText("Invoice");
  await side.getByTestId("explorer-header-menu").click();
  await page.getByRole("menuitem", { name: "Databases" }).click();
  await expect(side.getByRole("tree")).toHaveCount(2);
  const pinned = side.getByRole("tree", { name: "Databases" });
  await expect(pinned).toBeVisible();
  // The pinned explorer keeps its own selection, and the inspector follows it.
  await pinned.getByTestId("explorer-folder-main").click();
  await expect(title).toHaveText("main");
  await expect(side.getByTestId("explorer-row-Invoice").first()).toHaveAttribute("aria-selected", "true");
  await side.getByTestId("explorer-row-Invoice").first().click();
  await expect(title).toHaveText("Invoice");
  await expect(pinned.getByTestId("explorer-folder-main")).toHaveAttribute("aria-selected", "true");
  await page.reload();
  await expect(side.getByRole("tree")).toHaveCount(2);
  await side.getByTestId("explorer-header-menu").first().click();
  await page.getByRole("menuitem", { name: "Unpin the second explorer" }).click();
  await expect(side.getByRole("tree")).toHaveCount(1);
});
