// The database side as a database manager (the owner: "completely remove the entity from the database portion and treat the
// database as its own thing"; "how are constraints, indexes and foreign keys managed? ... I'm expecting a full database
// manager"): the tables the model still lays out are stored as table files in one step; every table has the full table editor
// (General, Columns, Primary key, Unique constraints, Indexes, Foreign keys, Checks, DDL, References, JSON), each gesture one
// undo step; the explorer's table folders open the editor on their tab with the part picked, and offer New and Delete; the
// inspector shows one part at a time with the way back to the table; favorites and recents clear; and nothing on the database
// side names an entity.
import type { Locator, Page } from "@playwright/test";
import { expect, openEditor, test, workspace } from "./fixtures";

const editor = (page: Page) => page.getByTestId("element-editor");
const inspector = (page: Page) => page.getByTestId("table-inspector");
const undo = (page: Page) => page.getByRole("button", { name: "Undo" }).click();
const chevron = (row: Locator) => row.locator("span[aria-hidden]").first();
const tree = (page: Page) => page.getByRole("complementary", { name: "Explorer" }).getByTestId("explorer-tree");

type TableDoc = { id: string; name?: string; origin?: string; columns?: { name?: string }[]; [k: string]: unknown };

/** The table file named `name` (stored as a file), or undefined. */
const fileOf = (page: Page, name: string) =>
  page.evaluate(async (tableName) => {
    const index = (await (await fetch("/api/model/index")).json()) as { elements?: { id: string; kind: string }[] } | { id: string; kind: string }[];
    const rows = (Array.isArray(index) ? index : (index.elements ?? [])).filter((r) => r.kind === "table");
    const read = await fetch("/api/model/elements/read", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: rows.map((r) => r.id) }),
    });
    return ((await read.json()) as { elements: { json: TableDoc }[] }).elements
      .map((d) => d.json)
      .find((t) => t.name === tableName && t.origin !== "synthesized");
  }, name);

/** Expands Databases › main › billing › Tables › `table` in the explorer. */
async function expandTable(page: Page, table: string): Promise<Locator> {
  await workspace(page, "Databases");
  for (const folder of ["main", "billing", "Tables"]) {
    const row = tree(page).getByTestId(`explorer-folder-${folder}`).first();
    if ((await row.getAttribute("aria-expanded")) !== "true") await chevron(row).click();
    await expect(row).toHaveAttribute("aria-expanded", "true");
  }
  const row = tree(page).locator(`[role="treeitem"][data-testid$="-${table}"]`).first();
  if ((await row.getAttribute("aria-expanded")) !== "true") await chevron(row).click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  return row;
}

/** Opens a table's editor from the Database screen (the inspector's Open the table editor). */
async function openTableEditor(page: Page, name: string) {
  await page.goto("/database");
  await page.getByTestId(`database-table-${name}`).click();
  await expect(inspector(page).getByTestId("inspector-title")).toHaveText(name);
  await inspector(page).getByTestId("table-inspector-edit").click();
  await expect(editor(page)).toHaveAttribute("data-kind", "table");
  await expect(editor(page).getByTestId("editor-title")).toHaveText(name);
}

test("each part tab adds, edits and deletes its parts, each one undo step, and a picked part is the inspector's only subject", async ({ page }) => {
  await openTableEditor(page, "notes");
  const tab = (name: string) => editor(page).getByRole("tab", { name, exact: true });
  for (const name of ["General", "Columns", "Primary key", "Unique constraints", "Indexes", "Foreign keys", "Checks", "DDL", "References", "JSON"])
    await expect(tab(name)).toBeVisible();

  // Unique constraints: add (picked at once, alone in the inspector), rename, delete; undo takes each back.
  await tab("Unique constraints").click();
  await page.getByTestId("table-add-unique").click();
  const unique = page.getByTestId("part-row-unique-uq_notes_id");
  await expect(unique).toHaveAttribute("aria-selected", "true");
  await expect(inspector(page).getByTestId("inspector-breadcrumb")).toHaveText("billing.notes›uq_notes_id");
  await expect(inspector(page).getByTestId("table-inspector-part")).toHaveAttribute("data-part", "unique");
  await expect(inspector(page).getByTestId("table-inspector-table")).toHaveCount(0);
  const name = unique.getByRole("textbox", { name: "Name of unique constraint uq_notes_id" });
  await name.fill("uq_notes_key");
  await name.press("Enter");
  await expect(page.getByTestId("part-row-unique-uq_notes_key")).toBeVisible();
  await expect.poll(async () => ((await fileOf(page, "notes"))?.uniques as { name?: string }[] | undefined)?.map((u) => u.name)).toEqual(["uq_notes_key"]);
  await page.getByRole("button", { name: "Delete unique constraint uq_notes_key" }).click();
  await expect(page.getByTestId("keys-uniques")).toHaveCount(0);
  await undo(page);
  await expect(page.getByTestId("part-row-unique-uq_notes_key")).toBeVisible();
  await undo(page);
  await expect(page.getByTestId("part-row-unique-uq_notes_id")).toBeVisible();
  await undo(page);
  await expect(page.getByTestId("keys-uniques")).toHaveCount(0);

  // Indexes: the existing one keeps its convention name; a new one sorts a column descending; delete and undo.
  await tab("Indexes").click();
  await expect(page.getByTestId("keys-indexes").locator("tbody tr")).toHaveCount(1);
  await page.getByTestId("table-add-index").click();
  const index = page.getByTestId("part-row-index-ix_notes_id");
  await expect(index).toHaveAttribute("aria-selected", "true");
  await index.getByRole("button", { name: "Ascending: sort id descending" }).click();
  await expect(index.getByRole("button", { name: "Descending: sort id ascending" })).toBeVisible();
  const indexOf = async () =>
    ((await fileOf(page, "notes"))?.indexes as { name?: string; columns: { descending?: boolean }[] }[]).find((i) => i.name === "ix_notes_id");
  await expect.poll(async () => (await indexOf())?.columns[0].descending).toBe(true);
  await index.getByLabel("Filter of index ix_notes_id").fill("body IS NOT NULL");
  await index.getByLabel("Filter of index ix_notes_id").press("Enter");
  await expect.poll(async () => ((await indexOf()) as { where?: string } | undefined)?.where).toBe("body IS NOT NULL");
  await page.getByRole("button", { name: "Delete index ix_notes_id" }).click();
  await expect(index).toHaveCount(0);
  await undo(page);
  await expect(index).toBeVisible();

  // Foreign keys: Add opens the foreign key dialog (nothing chosen yet); the key references another table's primary key;
  // On delete; delete and undo.
  await tab("Foreign keys").click();
  await page.getByTestId("table-add-foreign-key").click();
  const dialog = page.getByTestId("fk-dialog");
  await expect(page.getByRole("dialog", { name: "New foreign key on notes" })).toBeVisible();
  await expect(dialog.getByLabel("References table")).toHaveValue("");
  await expect(page.getByTestId("fk-save")).toBeDisabled();
  await dialog.getByLabel("References table").selectOption({ label: "billing.invoices" });
  await dialog.getByLabel("Column 1", { exact: true }).selectOption({ label: "entity_id (uuid)" });
  await expect(dialog.getByLabel("Name")).toHaveValue("fk_notes_entity_id");
  await page.getByTestId("fk-save").click();
  await expect(dialog).toHaveCount(0);
  const fk = page.getByTestId("part-row-foreign-key-fk_notes_entity_id");
  await expect(fk).toHaveAttribute("aria-selected", "true");
  await fk.getByLabel("On delete of fk_notes_entity_id").selectOption("cascade");
  await expect.poll(async () => ((await fileOf(page, "notes"))?.foreignKeys as { onDelete?: string }[] | undefined)?.[0]?.onDelete).toBe("cascade");
  await page.getByRole("button", { name: "Delete foreign key fk_notes_entity_id" }).click();
  await expect(fk).toHaveCount(0);
  await undo(page);
  await expect(fk).toBeVisible();

  // Checks: an expression for the dialect and one for any dialect; delete and undo.
  await tab("Checks").click();
  await page.getByTestId("table-add-check").click();
  const check = page.getByTestId("part-row-check-ck_notes_id");
  await expect(check.getByLabel("Expression of ck_notes_id for postgresql")).toHaveValue("id IS NOT NULL");
  await check.getByLabel("Expression of ck_notes_id for any dialect").fill("length(body) > 0");
  await check.getByLabel("Expression of ck_notes_id for any dialect").press("Enter");
  await expect
    .poll(async () => ((await fileOf(page, "notes"))?.checks as { expression?: Record<string, string> }[] | undefined)?.[0]?.expression)
    .toEqual({ postgresql: "id IS NOT NULL", "*": "length(body) > 0" });
  await page.getByRole("button", { name: "Delete check ck_notes_id" }).click();
  await expect(check).toHaveCount(0);
  await undo(page);
  await expect(check).toBeVisible();

  // Primary key: delete and undo.
  await tab("Primary key").click();
  await page.getByRole("button", { name: /^Delete primary key/ }).click();
  await expect(page.getByTestId("keys-primary")).toHaveCount(0);
  await undo(page);
  await expect(page.getByTestId("keys-primary")).toBeVisible();

  // The breadcrumb's table goes back to the table.
  await tab("Checks").click();
  await page.getByTestId("part-row-check-ck_notes_id").getByLabel("Name of check ck_notes_id").click();
  await expect(inspector(page).getByTestId("inspector-breadcrumb")).toHaveText("billing.notes›ck_notes_id");
  await inspector(page).getByTestId("inspector-back-to-table").click();
  await expect(inspector(page).getByTestId("table-inspector-table")).toBeVisible();

  // DDL: the table's create script; References: what points at it.
  await tab("DDL").click();
  await expect(page.getByTestId("table-ddl")).toContainText("CREATE TABLE");
  await tab("References").click();
  await expect(page.getByTestId("table-references")).toContainText("Referenced by");

  // Storage: a storage parameter with a name offered as it is typed, and partitioning with a partition.
  await tab("Storage").click();
  const storage = page.getByTestId("table-storage");
  await storage.getByTestId("property-bag-add").click();
  await storage.getByLabel("Key of the new parameter").fill("fillfactor");
  // Moving to the value saves the key, which renames the row ("Value of fillfactor") while it keeps the focus and the
  // typed text; so wait for the new name, and press Enter where the focus is rather than by the old name.
  await storage.getByRole("textbox", { name: "Value of the new parameter" }).fill("90");
  await expect(storage.getByRole("textbox", { name: "Value of fillfactor" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await fileOf(page, "notes"))?.storage).toEqual({ postgresql: { fillfactor: 90 } });

  await storage.getByLabel("Partitioned by").selectOption("list");
  // Partitioned by its first column, id, which the primary key holds: nothing to say.
  await expect.poll(async () => (await fileOf(page, "notes"))?.partitionBy).toEqual({ strategy: "list", columns: ["01K6BND0000000000000000002"] });
  await expect(page.getByTestId("partition-key-problem")).toHaveCount(0);
  await page.getByTestId("partition-add").click();
  await expect.poll(async () => ((await fileOf(page, "notes"))?.partitions as { name: string }[] | undefined)?.map((p) => p.name)).toEqual(["notes_p1"]);
  const bounds = page.getByRole("textbox", { name: "Bounds of partition 1" });
  await bounds.fill("IN ('invoice')");
  await bounds.press("Enter");
  await expect.poll(async () => ((await fileOf(page, "notes"))?.partitions as { bounds?: string }[] | undefined)?.[0]?.bounds).toBe("IN ('invoice')");

  // Exclusions: an exclusion constraint with two elements.
  await tab("Exclusions").click();
  await page.getByTestId("exclusion-add").click();
  const exclusion = page.getByTestId("exclusion-0");
  await expect(exclusion).toBeVisible();
  await exclusion.getByRole("button", { name: "Add column" }).click();
  await exclusion.getByRole("textbox", { name: "Operator of element 2" }).fill("<>");
  await exclusion.getByRole("textbox", { name: "Operator of element 2" }).press("Enter");
  await expect(page.getByTestId("exclusion-0-sql")).toContainText("WITH <>");
  await expect
    .poll(async () =>
      (((await fileOf(page, "notes"))?.exclusions as { elements: { operator: string }[] }[] | undefined)?.[0]?.elements ?? []).map((e) => e.operator),
    )
    .toEqual(["=", "<>"]);
});

test("the explorer's table folders open the editor on their tab with the part picked, and offer New and Delete", async ({ page }) => {
  await openEditor(page, "/");
  await expandTable(page, "customers");
  for (const folder of ["Columns", "Primary key", "Unique constraints", "Indexes", "Foreign keys", "Checks", "Referenced by"])
    await expect(tree(page).getByTestId(`explorer-folder-${folder}`).first()).toBeVisible();

  // A click on a part shows it alone in the inspector; Enter opens the table editor on its tab with it picked.
  const uniques = tree(page).getByTestId("explorer-folder-Unique constraints").first();
  await chevron(uniques).click();
  const item = tree(page).getByTestId("explorer-item-uq_customers_email");
  await item.click();
  await expect(inspector(page).getByTestId("inspector-breadcrumb")).toHaveText("billing.customers›uq_customers_email");
  await item.press("Enter");
  await expect(editor(page)).toHaveAttribute("data-kind", "table");
  await expect(editor(page).getByRole("tab", { name: "Unique constraints" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("part-row-unique-uq_customers_email")).toHaveAttribute("aria-selected", "true");

  // A folder's Open shows its tab.
  const indexes = tree(page).getByTestId("explorer-folder-Indexes").first();
  await indexes.click({ button: "right" });
  await page.getByTestId("row-menu").getByRole("menuitem", { name: "Open", exact: true }).click();
  await expect(editor(page).getByRole("tab", { name: "Indexes" })).toHaveAttribute("aria-selected", "true");

  // The table's New index adds the index to its file and opens it picked.
  const table = tree(page).locator('[role="treeitem"][data-testid$="-customers"]').first();
  await table.click({ button: "right" });
  const menu = page.getByTestId("row-menu");
  for (const action of ["New column", "New unique constraint", "New index", "New foreign key", "New check", "Rename"])
    await expect(menu.getByRole("menuitem", { name: action })).toBeVisible();
  // New foreign key asks for what it references: the foreign key dialog, nothing written yet.
  await menu.getByRole("menuitem", { name: "New foreign key" }).click();
  await expect(page.getByRole("dialog", { name: "New foreign key on customers" })).toBeVisible();
  await expect(page.getByTestId("fk-dialog").getByLabel("References table")).toHaveValue("");
  await page.keyboard.press("Escape");
  await table.click({ button: "right" });
  await menu.getByRole("menuitem", { name: "New index" }).click();
  await expect(editor(page).getByRole("tab", { name: "Indexes" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("part-row-index-ix_customers_id")).toHaveAttribute("aria-selected", "true");
  await expect
    .poll(async () => ((await fileOf(page, "customers"))?.indexes as { name?: string }[] | undefined)?.map((i) => i.name))
    .toContain("ix_customers_id");

  // Delete on a part's row: one change of the file, one undo step.
  const stored = await expandTable(page, "customers");
  await expect(stored).toBeVisible();
  const storedUniques = tree(page).getByTestId("explorer-folder-Unique constraints").first();
  if ((await storedUniques.getAttribute("aria-expanded")) !== "true") await chevron(storedUniques).click();
  await tree(page).getByTestId("explorer-item-uq_customers_email").click({ button: "right" });
  await page.getByTestId("row-menu").getByRole("menuitem", { name: "Delete" }).click();
  await expect.poll(async () => (await fileOf(page, "customers"))?.uniques).toBeUndefined();
  await undo(page);
  await expect.poll(async () => ((await fileOf(page, "customers"))?.uniques as unknown[] | undefined)?.length).toBe(1);
});

test("favorites and recents clear from their headers, and each row removes itself", async ({ page }) => {
  await openEditor(page);
  const side = page.getByRole("complementary", { name: "Explorer" });
  await chevron(side.getByTestId("explorer-domain-Billing")).click();
  await chevron(tree(page).getByTestId("explorer-folder-Entities").first()).click();
  for (const name of ["Customer", "Invoice"]) {
    const row = tree(page).getByTestId(`explorer-row-${name}`);
    await row.click({ button: "right" });
    await page.getByTestId("row-menu").getByRole("menuitem", { name: "Add to favorites" }).click();
    // Opening makes it a recent one.
    await row.dblclick();
    await expect(editor(page).getByTestId("editor-title")).toHaveText(name);
  }
  const strip = side.getByTestId("explorer-strip");
  await expect(strip.getByTestId("explorer-favorite-Customer")).toBeVisible();
  await expect(strip.getByTestId("explorer-recent-Invoice")).toBeVisible();

  // A recent row opens its element, in another domain too: Invoice's editor is pinned in front, a click on Product in the
  // strip shows Product's editor, not only selects it.
  const catalog = side.getByTestId("explorer-domain-Catalog");
  if ((await catalog.getAttribute("aria-expanded")) !== "true") await chevron(catalog).click();
  const catalogEntities = tree(page).getByTestId("explorer-folder-Entities").first();
  if ((await catalogEntities.getAttribute("aria-expanded")) !== "true") await chevron(catalogEntities).click();
  await tree(page).getByTestId("explorer-row-Product").dblclick();
  await expect(editor(page).getByTestId("editor-title")).toHaveText("Product");
  await strip.getByTestId("explorer-recent-Invoice").click();
  await expect(editor(page).getByTestId("editor-title")).toHaveText("Invoice");
  await strip.getByTestId("explorer-recent-Product").click();
  await expect(editor(page).getByTestId("editor-title")).toHaveText("Product");

  // A row's Remove (a tooltip names it).
  const remove = strip.getByTestId("explorer-recent-remove-Invoice");
  await expect(remove).toHaveAttribute("title", "Remove Invoice from the recent list");
  await remove.click();
  await expect(strip.getByTestId("explorer-recent-Invoice")).toHaveCount(0);
  await expect(strip.getByTestId("explorer-recent-Customer")).toBeVisible();

  // Clear the recents: no question asked.
  await expect(strip.getByTestId("explorer-recent-clear")).toHaveAttribute("title", "Clear the recent elements listed here");
  await strip.getByTestId("explorer-recent-clear").click();
  await expect(strip.getByTestId("explorer-recent-Customer")).toHaveCount(0);

  // Clear the favorites: asked first; dismissing keeps them.
  page.once("dialog", (d) => void d.dismiss());
  await strip.getByTestId("explorer-favorites-clear").click();
  await expect(strip.getByTestId("explorer-favorite-Customer")).toBeVisible();
  page.once("dialog", (d) => void d.accept());
  await strip.getByTestId("explorer-favorites-clear").click();
  await expect(side.getByTestId("explorer-strip")).toHaveCount(0);
});

test("nothing on the database side names an entity, a projection or an overlay", async ({ page }) => {
  await page.goto("/database");
  await page.getByTestId("database-table-invoices").click();
  await page.getByTestId("column-grid").getByTestId("column-row-customer_id").locator('[data-column="name"]').click();
  await expect(inspector(page).getByTestId("table-inspector-column")).toBeVisible();
  await expandTable(page, "invoices");
  await chevron(tree(page).getByTestId("explorer-folder-Columns").first()).click();
  // The words, in any case; the entity names as the model spells them (a table's own comment may say "invoice").
  const words = /\b(entity|entities|projected|projection|overlay|mapped|mappings?|derived from)\b/i;
  const names = /\b(Customer|Invoice|InvoiceLine|Payment|Product|CustomerNote|InvoiceNote|RevenueMonth)\b(?! register)/;
  const named = (text: string) => (text.match(words) ?? text.match(names))?.[0] ?? null;
  // The DDL preview is the generated script (its comments are the model's descriptions), not the editor's words.
  const text = async (locator: Locator) =>
    locator.evaluate((el) => {
      const copy = el.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('[data-testid="ddl-preview"]').forEach((n) => n.remove());
      return copy.innerText;
    });
  for (const region of [page.getByTestId("database-workspace"), inspector(page), page.getByRole("complementary", { name: "Explorer" })]) {
    const shown = await text(region);
    expect(named(shown)).toBeNull();
  }
  // The table's editor too.
  await inspector(page).getByTestId("table-inspector-edit").click();
  expect(named(await text(editor(page)))).toBeNull();
});
