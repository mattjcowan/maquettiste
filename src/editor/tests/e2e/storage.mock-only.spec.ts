// The entity side's storage (erratum E43; the owner: "do the mapping on the entity side completely"): the Storage tab binds an
// entity to the shared notes table with a constant, Map by name, Ignore, a read-only write, each one undo step; Create a table
// for this entity; New entities from tables; a relationship's foreign key; Remove bindings and Auto-map in bulk; the domain
// only filter; and the Mappings screen is gone.
import type { Locator, Page } from "@playwright/test";
import { expect, openEditor, test } from "./fixtures";

const BILLING = "01J92P0V01KDRN8GX5PGYCNKSX";
const explorer = (page: Page) => page.getByRole("complementary", { name: "Explorer" });

async function openEntity(page: Page, name: string): Promise<Locator> {
  const side = explorer(page);
  await side.getByLabel("Search the model").fill(name);
  await side.getByTestId(`explorer-row-${name}`).dblclick();
  const editor = page.getByRole("region", { name: `Editor: ${name}` });
  await expect(editor).toBeVisible();
  return editor;
}

async function storage(page: Page, name: string): Promise<Locator> {
  const editor = await openEntity(page, name);
  await editor.getByRole("tab", { name: "Storage" }).click();
  return editor.getByTestId("storage-tab");
}

const undo = (page: Page) => page.getByRole("button", { name: "Undo" }).click();

/** Two entities with a relation between them, bound to nothing: a Ticket, and its many TicketNotes. */
async function createTickets(page: Page) {
  const outcome = await page.evaluate(async (pkg) => {
    const entity = (id: string, name: string, key: string) => ({
      kind: "entity",
      id,
      name,
      package: pkg,
      key: { attributes: [key], strategy: "uuid-v7" },
      attributes: [
        { id: key, name: "id", type: "uuid", required: true },
        { id: key.replace(/.$/, "9"), name: "title", type: "string", length: 60 },
      ],
    });
    const operations = [
      entity("01K7TKT0000000000000000010", "Ticket", "01K7TKT0000000000000000011"),
      entity("01K7TKT0000000000000000020", "TicketNote", "01K7TKT0000000000000000021"),
      {
        kind: "relation",
        id: "01K7TKT0000000000000000030",
        name: "ticket has notes",
        package: pkg,
        ends: [
          { id: "01K7TKT0000000000000000031", entity: "01K7TKT0000000000000000010", role: "ticket", navigation: "ticket", min: 1, max: 1 },
          { id: "01K7TKT0000000000000000032", entity: "01K7TKT0000000000000000020", role: "notes", navigation: "notes", min: 0, max: "*" },
        ],
      },
    ].map((element) => ({ op: "create", element }));
    const res = await fetch("/api/model/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operations }) });
    return ((await res.json()) as { outcome: string }).outcome;
  }, BILLING);
  expect(outcome).toBe("saved");
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("binds an entity to the shared notes table: constant, Map by name, Ignore, read-only, each one undo step", async ({ page }) => {
  await openEditor(page);
  // A note entity of its own, saved elsewhere (the server tells the editor).
  const saved = await page.evaluate(async (pkg) => {
    const res = await fetch("/api/model/elements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "entity",
        id: "01K7STR0000000000000000001",
        name: "ProductNote",
        package: pkg,
        key: { attributes: ["01K7STR0000000000000000002"], strategy: "uuid-v7" },
        attributes: [
          { id: "01K7STR0000000000000000002", name: "id", type: "uuid", required: true },
          { id: "01K7STR0000000000000000003", name: "entityId", type: "uuid", required: true },
          { id: "01K7STR0000000000000000004", name: "body", type: "text", required: true },
        ],
      }),
    });
    return ((await res.json()) as { outcome: string }).outcome;
  }, BILLING);
  expect(saved).toBe("saved");
  const tab = await storage(page, "ProductNote");
  await expect(tab.getByTestId("storage-domain-only")).toContainText("Domain only: not stored in any database.");

  // Add binding: main, the notes table.
  await tab.getByTestId("storage-add-binding").click();
  const add = page.getByTestId("add-binding-dialog");
  await add.getByLabel("Source").selectOption({ label: "billing.notes" });
  await add.getByTestId("add-binding-apply").click();
  const card = tab.getByTestId("binding-card");
  await expect(card).toHaveAttribute("data-database", "main");
  await expect(tab.getByTestId("storage-domain-only")).toHaveCount(0);
  await expect(card.getByTestId("field-row-id")).toHaveAttribute("data-status", "unmapped");
  await expect(card.getByTestId("binding-problems").locator('[data-rule="MQ4046"]')).toBeVisible();

  // Map by name: a review list, then one save.
  await card.getByTestId("binding-map-by-name").click();
  const review = page.getByTestId("map-by-name-dialog");
  await expect(review.getByText("entityId → entity_id")).toBeVisible();
  await review.getByTestId("map-by-name-apply").click();
  for (const name of ["id", "entityId", "body"]) await expect(card.getByTestId(`field-row-${name}`)).toHaveAttribute("data-status", "mapped");
  await expect(card.getByTestId("column-row-entity_type")).toHaveAttribute("data-status", "unaccounted");
  await expect(card.getByTestId("binding-problems").locator('[data-rule="MQ4047"]')).toBeVisible();

  // Ignore a column, then take it back.
  await card.getByTestId("column-row-entity_type").getByTestId("column-ignore").click();
  await expect(card.getByTestId("column-row-entity_type")).toHaveAttribute("data-status", "ignored");
  await expect(card.getByTestId("binding-problems")).toHaveCount(0);
  await undo(page);
  await expect(card.getByTestId("column-row-entity_type")).toHaveAttribute("data-status", "unaccounted");

  // A constant: entity_type = 'product'. Nothing is unaccounted then.
  await card.getByTestId("binding-add-constant").click();
  await expect(card.getByTestId("column-row-entity_type")).toHaveAttribute("data-status", "constant");
  await card.getByLabel("Value of constant 1").fill("product");
  await card.getByLabel("Value of constant 1").press("Enter");
  await expect(card.getByTestId("column-row-entity_type")).toContainText('constant "product"');
  await expect(card.getByTestId("binding-problems")).toHaveCount(0);

  // The statements.
  await card.getByTestId("binding-sql").locator("summary").click();
  await expect(card.getByTestId("binding-sql-select")).toContainText("FROM billing.notes t");
  await expect(card.getByTestId("binding-sql-select")).toContainText("t.entity_type = 'product'");

  // Read-only: write none; the delete mode goes with it.
  await card.getByTestId("binding-write").selectOption("none");
  await expect(card.getByTestId("binding-delete")).toBeDisabled();
  await expect(card.getByTestId("binding-sql-insert")).toContainText("None");

  // Undo each step back to domain only.
  await undo(page);
  await expect(card.getByTestId("binding-write")).toHaveValue("source");
  await undo(page);
  await expect(card.getByLabel("Value of constant 1")).toHaveValue("");
  await undo(page);
  await expect(card.getByTestId("constant-row")).toHaveCount(0);
  await undo(page);
  await expect(card.getByTestId("field-row-id")).toHaveAttribute("data-status", "unmapped");
  await undo(page);
  await expect(tab.getByTestId("storage-domain-only")).toBeVisible();
});

test("a bound entity takes attributes for its table's unmapped columns, all at once or one by one, each one undo step", async ({ page }) => {
  await openEditor(page);
  // An entity with its key only, bound to the notes table, id mapped.
  const saved = await page.evaluate(async (pkg) => {
    const res = await fetch("/api/model/elements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "entity",
        id: "01K7ATT0000000000000000001",
        name: "SupplierNote",
        package: pkg,
        key: { attributes: ["01K7ATT0000000000000000002"], strategy: "uuid-v7" },
        attributes: [{ id: "01K7ATT0000000000000000002", name: "id", type: "uuid", required: true }],
        bindings: [
          {
            id: "01K7ATT0000000000000000003",
            database: "01J92P0V1QRN2181XM2ZWE02W4",
            source: "01K6BND0000000000000000001",
            fields: [{ attribute: "01K7ATT0000000000000000002", column: "01K6BND0000000000000000002" }],
          },
        ],
      }),
    });
    return ((await res.json()) as { outcome: string }).outcome;
  }, BILLING);
  expect(saved).toBe("saved");
  const tab = await storage(page, "SupplierNote");
  const card = tab.getByTestId("binding-card");
  await expect(card.getByTestId("column-row-body")).toHaveAttribute("data-status", "unaccounted");

  // All at once: entity_type, entity_id, body and created_at (it has a default) become attributes mapped to them.
  const addAll = card.getByTestId("binding-add-attributes");
  await expect(addAll).toHaveText("Add attributes for the 4 unmapped columns");
  await addAll.click();
  for (const name of ["entityType", "entityId", "body", "createdAt"])
    await expect(card.getByTestId(`field-row-${name}`)).toHaveAttribute("data-status", "mapped");
  for (const name of ["entity_type", "entity_id", "body", "created_at"])
    await expect(card.getByTestId(`column-row-${name}`)).toHaveAttribute("data-status", "field");
  await expect(addAll).toBeDisabled();
  await expect(card.getByTestId("binding-problems").locator('[data-rule="MQ4047"]')).toHaveCount(0);

  // One undo step takes them all back.
  await undo(page);
  await expect(card.getByTestId("field-row-body")).toHaveCount(0);
  await expect(card.getByTestId("column-row-body")).toHaveAttribute("data-status", "unaccounted");

  // One column, from its Account for: only that one.
  await card.getByTestId("column-row-body").getByLabel("What accounts for body").selectOption("attribute");
  await expect(card.getByTestId("field-row-body")).toHaveAttribute("data-status", "mapped");
  await expect(card.getByTestId("column-row-entity_type")).toHaveAttribute("data-status", "unaccounted");
  await expect(addAll).toHaveText("Add attributes for the 3 unmapped columns");
  await expect(
    tab
      .getByRole("button", { name: "Undo" })
      .or(page.getByRole("button", { name: "Undo" }))
      .first(),
  ).toBeEnabled();

  // The other way round: the field map adds table columns for unmapped attributes, all at once or one from its Column.
  // Bound to the notes table with its key mapped: entityId and body have columns of those names already, priority and summary none.
  {
    const saved = await page.evaluate(async (pkg) => {
      const res = await fetch("/api/model/elements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "entity",
          id: "01K7CNM0000000000000000001",
          name: "TaskNote",
          package: pkg,
          key: { attributes: ["01K7CNM0000000000000000002"], strategy: "uuid-v7" },
          attributes: [
            { id: "01K7CNM0000000000000000002", name: "id", type: "uuid", required: true },
            { id: "01K7CNM0000000000000000003", name: "entityId", type: "uuid", required: true },
            { id: "01K7CNM0000000000000000004", name: "body", type: "text", required: true },
            { id: "01K7CNM0000000000000000005", name: "priority", type: "int32", required: true },
            { id: "01K7CNM0000000000000000006", name: "summary", type: "string", length: 200 },
          ],
          bindings: [
            {
              id: "01K7CNM0000000000000000007",
              database: "01J92P0V1QRN2181XM2ZWE02W4",
              source: "01K6BND0000000000000000001",
              fields: [{ attribute: "01K7CNM0000000000000000002", column: "01K6BND0000000000000000002" }],
            },
          ],
        }),
      });
      return ((await res.json()) as { outcome: string }).outcome;
    }, BILLING);
    expect(saved).toBe("saved");
    const tab = await storage(page, "TaskNote");
    const card = tab.getByTestId("binding-card");
    // "Not mapped" is said once, in the status; the column picker offers a new column.
    const priority = card.getByTestId("field-row-priority");
    await expect(priority).toHaveAttribute("data-status", "unmapped");
    await expect(priority.getByLabel("Column of priority").locator("option").first()).toHaveText("—");
    await expect(priority.getByLabel("Column of priority").locator("option", { hasText: "New column in notes" })).toHaveCount(1);

    // All at once: priority and summary get columns; entityId and body are left (notes has columns of those names).
    await card.getByTestId("binding-add-columns").click();
    await expect(priority).toHaveAttribute("data-status", "mapped");
    await expect(card.getByTestId("field-row-summary")).toHaveAttribute("data-status", "mapped");
    await expect(card.getByTestId("column-row-priority")).toHaveAttribute("data-status", "field");
    await expect(card.getByTestId("column-row-summary")).toHaveAttribute("data-status", "field");
    await expect(card.getByTestId("field-row-body")).not.toHaveAttribute("data-status", "mapped");

    // One undo step takes both columns and both fields back.
    await undo(page);
    await expect(card.getByTestId("column-row-priority")).toHaveCount(0);
    await expect(priority).toHaveAttribute("data-status", "unmapped");

    // One from its Column picker.
    await priority.getByLabel("Column of priority").selectOption({ label: "New column in notes" });
    await expect(priority).toHaveAttribute("data-status", "mapped");
    await expect(card.getByTestId("column-row-priority")).toHaveAttribute("data-status", "field");
    await expect(card.getByTestId("column-row-summary")).toHaveCount(0);
  }
});

test("Create a table for this entity binds it to a new table, and undo takes it back", async ({ page }) => {
  await openEditor(page, "/");
  await createTickets(page);
  const tab = await storage(page, "Ticket");
  await expect(tab.getByTestId("storage-domain-only")).toBeVisible();
  await tab.getByTestId("storage-create-table").click();
  const dialog = page.getByTestId("create-tables-dialog");
  await expect(dialog.getByTestId("storage-plan")).toContainText("tickets");
  await dialog.getByTestId("create-tables-apply").click();
  await expect(dialog).toHaveCount(0);
  const card = tab.getByTestId("binding-card");
  await expect(card).toHaveAttribute("data-database", "main");
  await expect(card.getByTestId("binding-source").locator("option:checked")).toHaveText("billing.tickets");
  await expect(card.getByTestId("field-row-id")).toHaveAttribute("data-status", "mapped");
  await expect(card.getByTestId("binding-problems")).toHaveCount(0);
  await undo(page);
  await expect(tab.getByTestId("storage-domain-only")).toBeVisible();
});

test("New entities from tables makes an entity of a view, in one undo step", async ({ page }) => {
  await openEditor(page);
  const side = explorer(page);
  await side.getByTestId("explorer-new").click();
  await page.getByTestId("explorer-new-entities-from-tables").click();
  const dialog = page.getByTestId("entities-from-tables-dialog");
  await dialog.getByLabel("Domain").selectOption({ label: "Billing" });
  await dialog.getByTestId("entities-from-tables-list").getByText("billing.outstanding_invoices").click();
  await expect(dialog.getByTestId("storage-plan")).toContainText("OutstandingInvoice");
  await dialog.getByTestId("entities-from-tables-apply").click();
  await expect(dialog).toHaveCount(0);
  const tab = await storage(page, "OutstandingInvoice");
  await expect(tab.getByTestId("binding-card").getByTestId("field-row-issuedOn")).toHaveAttribute("data-status", "mapped");
  await undo(page);
  await side.getByLabel("Search the model").fill("OutstandingInvoice");
  await expect(side.getByTestId("explorer-row-OutstandingInvoice")).toHaveCount(0);
});

test("a relationship names the foreign key that realizes it, once both its ends are bound", async ({ page }) => {
  await openEditor(page, "/");
  await createTickets(page);
  // Until both ends are bound, the relationship asks for that.
  const unboundSide = explorer(page);
  await unboundSide.getByLabel("Search the model").fill("ticket has notes");
  await unboundSide.getByTestId("explorer-row-ticket has notes").dblclick();
  const unboundEditor = page.getByRole("region", { name: "Editor: ticket has notes" });
  await unboundEditor.getByRole("tab", { name: "Storage" }).click();
  const unbound = unboundEditor.getByTestId("relation-storage-database").filter({ hasText: "main" });
  await expect(unbound.getByTestId("relation-storage-unbound")).toHaveText(/^Bind both ends to a table to name the foreign key\./);
  // Nothing to pick until both ends are bound.
  await expect(unbound.getByRole("combobox")).toHaveCount(0);

  for (const name of ["Ticket", "TicketNote"]) {
    const tab = await storage(page, name);
    await tab.getByTestId("storage-create-table").click();
    await page.getByTestId("create-tables-apply").click();
    await expect(tab.getByTestId("binding-card")).toBeVisible();
    // The field map names where an attribute comes from after its name, only when it is not the entity's own.
    const fields = tab.getByTestId("binding-fields");
    await expect(fields.getByRole("columnheader", { name: "From" })).toHaveCount(0);
  }
  const side = explorer(page);
  await side.getByLabel("Search the model").fill("ticket has notes");
  await side.getByTestId("explorer-row-ticket has notes").dblclick();
  const editor = page.getByRole("region", { name: "Editor: ticket has notes" });
  await editor.getByRole("tab", { name: "Storage" }).click();
  const main = editor.getByTestId("relation-storage-database").filter({ hasText: "main" });
  const picker = main.getByTestId("relation-foreign-key");
  // Create tables named it already; take it away, then pick it.
  await expect(picker.locator("option:checked")).toContainText("fk_ticket_notes");
  await picker.selectOption("");
  await expect(main.getByTestId("relation-storage-problems")).toContainText("MQ4011");
  await picker.selectOption({ index: 1 });
  await expect(picker.locator("option:checked")).toContainText("→ tickets");
  await expect(main.getByTestId("relation-storage-problems")).toHaveCount(0);
});

test("Remove bindings and Auto-map work in bulk from the Domain model, and the storage filter tells them apart", async ({ page }) => {
  await openEditor(page);
  const side = explorer(page);
  await side.getByLabel("Search the model").fill("InvoiceNote");
  await side.getByTestId("explorer-row-InvoiceNote").click({ button: "right" });
  await page.getByTestId("row-menu").getByRole("menuitem", { name: "Remove bindings…" }).click();
  const remove = page.getByTestId("remove-bindings-dialog");
  await expect(remove.getByTestId("remove-bindings-list")).toContainText("InvoiceNote");
  await remove.getByTestId("remove-bindings-apply").click();
  await expect(remove).toHaveCount(0);

  // Domain only now: the filter keeps it; Bound to a database does not.
  await side.getByTestId("explorer-filters").click();
  await page.getByTestId("filter-storage-domain-only").click();
  await page.keyboard.press("Escape");
  await expect(side.getByTestId("explorer-row-InvoiceNote")).toBeVisible();
  await side.getByTestId("explorer-filters").click();
  await page.getByTestId("filter-storage-bound").click();
  await page.keyboard.press("Escape");
  await expect(side.getByTestId("explorer-row-InvoiceNote")).toHaveCount(0);
  await side.getByTestId("explorer-filters").click();
  await page.getByTestId("filter-storage-bound").click();
  await page.keyboard.press("Escape");

  // Auto-map: no table by its name, so pick notes; the attributes map by name.
  await side.getByTestId("explorer-row-InvoiceNote").click({ button: "right" });
  await page.getByTestId("row-menu").getByRole("menuitem", { name: "Auto-map to existing tables…" }).click();
  const dialog = page.getByTestId("auto-map-dialog");
  const row = dialog.getByTestId("auto-map-row-InvoiceNote");
  await expect(row).toHaveAttribute("data-outcome", "miss");
  await row.getByLabel("Source of InvoiceNote").selectOption({ label: "notes" });
  await expect(row).toHaveAttribute("data-outcome", "partial");
  await expect(row).toContainText("not found: invoiceId");
  await dialog.getByTestId("auto-map-apply").click();
  await expect(dialog).toHaveCount(0);
  const tab = await storage(page, "InvoiceNote");
  await expect(tab.getByTestId("binding-card").getByTestId("field-row-body")).toHaveAttribute("data-status", "mapped");
  await expect(tab.getByTestId("binding-card").getByTestId("field-row-invoiceId")).toHaveAttribute("data-status", "unmapped");
});

test("the Mappings screen is gone", async ({ page }) => {
  await openEditor(page, "/mappings");
  await expect(page).toHaveURL(/\/entities/);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("screen Mappings");
  await expect(page.getByRole("option", { name: "Mappings", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "Explorers" }).getByRole("button", { name: "Mappings" })).toHaveCount(0);
});
