// Bulk editing (bulk-editing-design.md): the selection rule, the panel's three-state marks and shared fields, the table view's
// pending changes, find and replace, Fix all, and the mock's paged rows, row sets and batch dry run.
import { describe, expect, it } from "vitest";
import { rangeKeys, toggleSelected } from "@/explorer/selectionRules";
import { canClearField, fieldSets, fieldState, kindCounts, leftOut, markChips, markSets, sharedFields, stereotypeBlock, typedFieldChange } from "@/bulk/panel";
import {
  afterModelChange,
  appendPage,
  cellValue,
  columnType,
  editCell,
  fillDown,
  parseCell,
  parseTableTabId,
  pasteEdits,
  pendingCells,
  pendingSets,
  readTablePage,
  refreshIds,
  rereadRows,
  rowKey,
  tableCursor,
  tableScope,
  tableTabId,
  type Pending,
} from "@/bulk/table";
import { KIND_FIELDS } from "@/bulk/kindFields";
import { confirmCloseTable, setTableState } from "@/bulk/tableStore";
import { findInSet, parseColumns, replaceText, replacementSets } from "@/bulk/findReplace";
import { domainsUnder } from "@/bulk/FindReplaceDialog";
import { batchOf, canFixAll, planFixAll, ruleTitle, unreadIds } from "@/problems/fixAll";
import { readUnread } from "@/problems/FixAllDialog";
import type { QuickFix } from "@/problems/quickFix";
import type { ElementDocument } from "@/api/types";
import { fixAllRules } from "@/problems/ProblemsPanel";
import type { Diagnostic, ModelJson, RowImportResult } from "@/api/types";
import type { RowSetJson } from "@/bulk/rows";
import { applySets, previewSets, readAllRows } from "@/bulk/rows";
import { MockBackend } from "@/mocks/backend";
import { exportRows, importRowSets, RowsError } from "@/mocks/model/rows";
import { validatorAt } from "@/mocks/contract";
import { IDS, useMockApi } from "./harness";

describe("selection across kinds", () => {
  it("toggles one element in and out", () => {
    expect(toggleSelected(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleSelected(["a", "b"], "a")).toEqual(["b"]);
  });

  it("selects a range of element rows of any kind, never the folders between them", () => {
    const rows = [
      { key: "e1", type: "element" },
      { key: "f", type: "folder" },
      { key: "e2", type: "element" },
      { key: "e3", type: "element" },
    ];
    expect(rangeKeys(rows, 0, 3, (r) => r.type)).toEqual(["e1", "e2", "e3"]);
    expect(rangeKeys(rows, 3, 1, (r) => r.type)).toEqual(["f"]);
    expect(rangeKeys(rows, 0, 9, (r) => r.type)).toEqual([]);
  });
});

describe("the panel for many elements", () => {
  const rows = [
    { id: "1", kind: "entity", tags: ["pii", "core"], stereotypes: [] },
    { id: "2", kind: "entity", tags: ["pii"], stereotypes: [] },
    { id: "3", kind: "enum", tags: ["pii"], stereotypes: [] },
    { id: "4", kind: "locale-shard", tags: [], stereotypes: [] },
  ] as never[];

  it("offers to add a stereotype to all only when it applies to every selected kind, and says which kind it does not", () => {
    expect(stereotypeBlock("audited", ["entity"], ["entity", "enum"])).toBe("«audited» does not apply to Enum.");
    expect(stereotypeBlock("audited", ["entity", "enum"], ["entity", "enum"])).toBeNull();
    expect(stereotypeBlock("note", [], ["entity", "enum"])).toBeNull();
  });

  it("shows each mark as on all or on some of the elements that can carry it, and counts the others", () => {
    expect(markChips(rows, "tags")).toEqual([
      { key: "pii", count: 3, of: 3, state: "all" },
      { key: "core", count: 1, of: 3, state: "some" },
    ]);
    expect(leftOut(rows, "tags")).toBe(1);
    expect(kindCounts(rows).map((k) => k.count)).toEqual([2, 1, 1]);
  });

  it("offers the plain fields every kind has, the category among references, and says Mixed when values differ", () => {
    const names = sharedFields(["entity", "enum"]).map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(["description", "status", "category"]));
    expect(names).not.toContain("abstract");
    expect(names).not.toContain("base");
    expect(sharedFields([])).toEqual([]);
    expect(fieldState(["a", "a"])).toEqual({ mixed: false, value: "a" });
    expect(fieldState(["a", undefined])).toEqual({ mixed: true, value: undefined });
    expect(fieldState([])).toEqual({ mixed: false, value: undefined });
  });

  it("leaves mixed values as they are when the input is emptied; Clear for all is the way to remove them", () => {
    const mixed = { mixed: true, value: undefined };
    expect(typedFieldChange(mixed, "", "")).toBeNull();
    expect(typedFieldChange(mixed, "", "Draft")).toBe("Draft");
    const shared = { mixed: false, value: "Draft" };
    expect(typedFieldChange(shared, "Draft", "Draft")).toBeNull();
    expect(typedFieldChange(shared, "Draft", "")).toBe("");
    expect(typedFieldChange(null, "", "x")).toBeNull();
    expect(canClearField(mixed)).toBe(true);
    expect(canClearField(shared)).toBe(true);
    expect(canClearField({ mixed: false, value: undefined })).toBe(false);
  });

  it("sends only the rows that change, with their hash, and an emptied list as no value", () => {
    const current: RowSetJson[] = [
      {
        kind: "entity",
        columns: ["@id", "@hash", "tags"],
        rows: [
          { "@id": "1", "@hash": "h1", tags: ["pii"] },
          { "@id": "2", "@hash": "h2", tags: ["core"] },
        ],
      },
      { kind: "locale-shard", columns: ["@id", "@hash"], rows: [{ "@id": "4", "@hash": "h4" }] },
    ];
    expect(markSets(current, "tags", "pii", true)).toEqual([
      { kind: "entity", columns: ["@id", "@hash", "tags"], rows: [{ "@id": "2", "@hash": "h2", tags: ["core", "pii"] }] },
    ]);
    expect(markSets(current, "tags", "pii", false)[0].rows).toEqual([{ "@id": "1", "@hash": "h1" }]);
    expect(fieldSets([{ kind: "entity", columns: [], rows: [{ "@id": "1", "@hash": "h", status: "draft" }] }], "status", "draft")).toEqual([]);
    expect(fieldSets([{ kind: "entity", columns: [], rows: [{ "@id": "1", "@hash": "h", status: "draft" }] }], "status", "")[0].rows).toEqual([
      { "@id": "1", "@hash": "h" },
    ]);
  });
});

describe("the table view", () => {
  const rows = [
    { "@id": "A", "@hash": "ha", name: "Invoice", description: "Bill", abstract: false, order: 1 },
    { "@id": "B", "@hash": "hb", name: "Payment", order: 2 },
    { "@id": "C", "@hash": "hc", name: "Refund", order: 3 },
  ];

  it("names its tab by domain, kind and list", () => {
    const id = tableTabId({ domain: null, kind: "custom:risk", list: "" });
    expect(parseTableTabId(id)).toEqual({ domain: null, kind: "custom:risk", list: "" });
    expect(parseTableTabId("01J92P0V0FJ23CGSNKM7P1W5V7")).toBeNull();
  });

  it("keeps edits as pending changes, drops an edit back to the value read, and sends only changed rows with their hash", () => {
    let pending: Pending = new Map();
    pending = editCell(pending, rows[0], "A", "description", "Invoice of a sale");
    pending = editCell(pending, rows[1], "B", "order", 5);
    pending = editCell(pending, rows[2], "C", "name", "Refund");
    expect(pendingCells(pending)).toBe(2);
    expect(cellValue(pending, rows[0], "A", "description")).toBe("Invoice of a sale");
    // Each row sends only the columns it edited; rows that edited other columns go in another set of the same import.
    expect(pendingSets("entity", "", rows, pending)).toEqual([
      { kind: "entity", columns: ["@id", "@hash", "description"], rows: [{ "@id": "A", "@hash": "ha", description: "Invoice of a sale" }] },
      { kind: "entity", columns: ["@id", "@hash", "order"], rows: [{ "@id": "B", "@hash": "hb", order: 5 }] },
    ]);
    pending = editCell(pending, rows[0], "A", "description", "Bill");
    expect(pending.has("A")).toBe(false);
  });

  it("never sends a column a row did not edit, so a description held in a file stays", () => {
    const shown = [
      { "@id": "C", "@hash": "hc", description: "Someone we bill." },
      { "@id": "I", "@hash": "hi", "description.file": "invoice.md", tags: ["billing"] },
    ];
    let pending: Pending = editCell(new Map(), shown[0], "C", "description", "A buyer.");
    pending = editCell(pending, shown[1], "I", "tags", ["billing", "pii"]);
    const sets = pendingSets("entity", "", shown, pending);
    expect(sets.map((s) => s.columns)).toEqual([
      ["@id", "@hash", "description"],
      ["@id", "@hash", "tags"],
    ]);
    expect(sets[1].rows).toEqual([{ "@id": "I", "@hash": "hi", tags: ["billing", "pii"] }]);
    expect(sets.flatMap((s) => s.rows).some((r) => r["@id"] === "I" && "description" in r)).toBe(false);
  });

  it("keeps edits made while a page was read, and reads rows again under the edits", () => {
    const state = { rows: rows.slice(0, 1), next: "c1", pending: editCell(new Map(), rows[0], "A", "name", "Bill") as Pending };
    const appended = appendPage(state, { rows: rows.slice(1), next: null }, "c1");
    expect(appended.pending.get("A")).toEqual({ name: "Bill" });
    expect(appended.rows).toHaveLength(3);
    expect(appended.next).toBeNull();
    // A page for a cursor the table no longer waits on is ignored.
    expect(appendPage(appended, { rows: rows.slice(1), next: null }, "c1")).toBe(appended);
    const fresh = [{ ...rows[0], "@hash": "new" }];
    const pending = editCell(editCell(new Map(), rows[0], "A", "name", "Bill"), rows[1], "B", "name", "Pay");
    const again = rereadRows(fresh, pending, "");
    expect(again.rows[0]["@hash"]).toBe("new");
    expect([...again.pending.keys()]).toEqual(["A"]);
    expect(again.dropped).toBe(1);
  });

  it("reads a domain's rows and then those of every domain under it, past a domain with none", async () => {
    const pages: Record<string, { rows: { "@id": string }[]; next?: string }> = {
      "parent:": { rows: [] },
      "a:": { rows: [{ "@id": "A1" }, { "@id": "A2" }], next: "a2" },
      "a:a2": { rows: [{ "@id": "A3" }] },
      "b:": { rows: [{ "@id": "B1" }] },
    };
    const read = async (domain: string | null, cursor: string | null) => pages[`${domain}:${cursor ?? ""}`];
    const first = await readTablePage(["parent", "a", "b"], tableCursor(0, null), 200, read);
    expect(first.rows.map((r) => r["@id"])).toEqual(["A1", "A2"]);
    const second = await readTablePage(["parent", "a", "b"], first.next!, 200, read);
    expect(second.rows.map((r) => r["@id"])).toEqual(["A3", "B1"]);
    expect(second.next).toBeNull();
  });

  it("reads its rows again when the model changes, unless edits are pending: then it says so", () => {
    expect(afterModelChange("s1", "s1", 0, false)).toBeNull();
    expect(afterModelChange("s1", "s2", 0, false)).toBe("read");
    expect(afterModelChange("s1", "s2", 3, false)).toBe("note");
    // Its own Apply reads the rows itself.
    expect(afterModelChange("s1", "s2", 3, true)).toBeNull();
  });

  it("follows saves, creates and deletes of its elements, and the domains under its domain", () => {
    const index = [
      { id: "billing", kind: "package", package: null, hash: "1" },
      { id: "catalog", kind: "package", package: "billing", hash: "1" },
      { id: "Invoice", kind: "entity", package: "billing", hash: "1" },
      { id: "Product", kind: "entity", package: "catalog", hash: "1" },
      { id: "Elsewhere", kind: "entity", package: null, hash: "1" },
    ];
    const entities = (r: { kind: string }) => r.kind === "entity";
    const before = tableScope(index, "billing", entities);
    expect(before.owners).toEqual(["Invoice", "Product"]);
    expect(tableScope(index, "billing", entities).signature).toBe(before.signature);
    expect(tableScope([...index.slice(0, 3), { ...index[3], hash: "2" }, index[4]], "billing", entities).signature).not.toBe(before.signature);
    expect(tableScope([...index, { id: "shop", kind: "package", package: "billing", hash: "1" }], "billing", entities).signature).not.toBe(before.signature);
    expect(tableScope([...index, { id: "Other", kind: "entity", package: null, hash: "1" }], "billing", entities).signature).toBe(before.signature);
  });

  it("reads the loaded rows again in place: removed ones go, added ones come, and a later page never shows one twice", () => {
    // A, B loaded of A, B, C; B deleted and D added since.
    expect(refreshIds(["A", "B"], ["A", "B", "C"], ["A", "C", "D"])).toEqual(["A", "D"]);
    const table = { rows: [{ "@id": "A" }, { "@id": "D" }], next: "c1" };
    expect(appendPage(table, { rows: [{ "@id": "C" }, { "@id": "D" }], next: null }, "c1").rows.map((r) => r["@id"])).toEqual(["A", "D", "C"]);
  });

  it("asks before a table with changes not applied closes", () => {
    setTableState("t1", { id: "x", allColumns: [], columns: [], rows: [], next: null, pending: editCell(new Map(), rows[0], "A", "name", "Bill") });
    const asked: string[] = [];
    expect(confirmCloseTable("t1", (m) => (asked.push(m), false))).toBe(false);
    expect(asked[0]).toContain("1 changed cell is not applied");
    setTableState("t1", null);
    expect(confirmCloseTable("t1", () => false)).toBe(true);
  });

  it("keys list rows by their element and item, and writes @parent", () => {
    const item = { "@id": "i1", "@parent": "A", "@hash": "h", name: "total" };
    expect(rowKey(item, "attributes")).toBe("A/i1");
    const [set] = pendingSets("entity", "attributes", [item], editCell(new Map(), item, "A/i1", "name", "amount"));
    expect(set).toEqual({
      kind: "entity",
      list: "attributes",
      columns: ["@id", "@parent", "@hash", "name"],
      rows: [{ "@id": "i1", "@parent": "A", "@hash": "h", name: "amount" }],
    });
  });

  it("reads typed text as the cell's type, fills down and pastes within the rows it has", () => {
    expect(parseCell("12", 3)).toBe(12);
    expect(parseCell("yes", false)).toBe(true);
    expect(parseCell("12", "x")).toBe("12");
    expect(parseCell("", "x")).toBeNull();
    expect(parseCell('["a"]', undefined)).toEqual(["a"]);
    // The column's type decides: a text column keeps 2024 and true as text, even in an empty cell.
    const fields = KIND_FIELDS.entity.fields;
    expect(columnType("description", fields, [])).toBe("text");
    expect(parseCell("2024", undefined, columnType("description", fields, []))).toBe("2024");
    expect(parseCell("true", undefined, columnType("displayName", fields, []))).toBe("true");
    expect(parseCell("yes", undefined, columnType("abstract", fields, []))).toBe(true);
    // A column the schema does not list takes the type of a value read in another row.
    expect(columnType("length", undefined, [{ length: 20 }])).toBe("number");
    expect(parseCell("12", undefined, columnType("length", undefined, [{ length: 20 }]))).toBe(12);
    expect(columnType("label", undefined, [{ label: "x" }])).toBe("text");
    expect(columnType("tags", fields, [])).toBe("json");
    const value = (r: Record<string, unknown>, c: string) => r[c];
    expect(fillDown(rows, value, ["order"], 0, 2)).toEqual([
      { row: 1, column: "order", value: 1 },
      { row: 2, column: "order", value: 1 },
    ]);
    const edits = pasteEdits(
      rows,
      ["name", "order"],
      { row: 1, col: 0 },
      [
        ["P", "7", "extra"],
        ["R", "8"],
        ["dropped", "9"],
      ],
      (text, row, column) => parseCell(text, row[column]),
    );
    expect(edits).toEqual([
      { row: 1, column: "name", value: "P" },
      { row: 1, column: "order", value: 7 },
      { row: 2, column: "name", value: "R" },
      { row: 2, column: "order", value: 8 },
    ]);
  });
});

describe("find and replace", () => {
  const o = (find: string, replace: string, matchCase = false, wholeWord = false) => ({ find, replace, matchCase, wholeWord });

  it("matches any case unless asked, whole words only when asked, and replaces literally", () => {
    expect(replaceText("Customer and customers", o("customer", "client"))).toBe("client and clients");
    expect(replaceText("Customer and customers", o("customer", "client", true))).toBe("Customer and clients");
    expect(replaceText("Customer and customers", o("customer", "client", false, true))).toBe("client and customers");
    expect(replaceText("price (net)", o("(net)", "$1"))).toBe("price $1");
    expect(replaceText("nothing", o("x", "y"))).toBeNull();
    expect(replaceText("élan", o("lan", "x", false, true))).toBeNull();
  });

  it("never touches @ columns, ids or references, and sends back only the changed cells with their hash", () => {
    const set: RowSetJson = {
      kind: "entity",
      columns: ["@id", "@hash", "name", "description", "base"],
      rows: [
        { "@id": "01J92P0V0FJ23CGSNKM7P1W5V7", "@hash": "h1", name: "Customer", description: "A customer.", base: "01J92P0V0FJ23CGSNKM7P1W5V7" },
        { "@id": "B", "@hash": "h2", name: "Order", description: "@entity:Sales.Customer" },
      ],
    };
    const found = findInSet(set, ["name", "description", "base", "@id"], o("customer", "client"));
    expect(found.map((r) => [r.column, r.after])).toEqual([
      ["name", "client"],
      ["description", "A client."],
    ]);
    expect(findInSet(set, ["@id"], o("01J", "X"))).toEqual([]);
    expect(findInSet(set, ["base"], o("01J", "X"))).toEqual([]);
    expect(replacementSets(set, found)).toEqual([
      {
        kind: "entity",
        columns: ["@id", "@hash", "name", "description"],
        rows: [{ "@id": "01J92P0V0FJ23CGSNKM7P1W5V7", "@hash": "h1", name: "client", description: "A client." }],
      },
    ]);
    expect(parseColumns(" label, @id, label ,, comment")).toEqual(["label", "comment"]);
  });

  it("sends each row only the columns it changes, so a description held in a file stays", () => {
    const set: RowSetJson = {
      kind: "entity",
      columns: ["@id", "@hash", "name", "description", "description.file"],
      rows: [
        { "@id": "C", "@hash": "hc", name: "Customer", description: "A Customer." },
        { "@id": "I", "@hash": "hi", name: "CustomerInvoice", "description.file": "invoice.md" },
      ],
    };
    const sets = replacementSets(set, findInSet(set, ["name", "description"], o("Customer", "Client", true)));
    expect(sets).toEqual([
      { kind: "entity", columns: ["@id", "@hash", "name", "description"], rows: [{ "@id": "C", "@hash": "hc", name: "Client", description: "A Client." }] },
      { kind: "entity", columns: ["@id", "@hash", "name"], rows: [{ "@id": "I", "@hash": "hi", name: "ClientInvoice" }] },
    ]);
  });

  it("searches a domain with every domain under it", () => {
    const rows = [
      { id: "d1", kind: "package", package: null },
      { id: "d2", kind: "package", package: "d1" },
      { id: "d3", kind: "package", package: "d2" },
      { id: "x", kind: "package", package: null },
    ] as never[];
    expect(domainsUnder(rows, "d1")).toEqual(["d1", "d2", "d3"]);
  });
});

describe("Fix all", () => {
  const actor = (memberOf: string[]): ModelJson => ({ kind: "actor", id: "A1", name: "Clerk", type: "person", memberOf }) as never;
  const finding = (pointer: string, elementId = "A1"): Diagnostic =>
    ({ rule: "MQ9601", severity: "warning", message: `bad member at ${pointer}`, elementId, jsonPointer: pointer }) as never;

  it("offers only rules whose fix needs no choice and no dialog", () => {
    expect(canFixAll("MQ9601", null)).toBe(true);
    expect(canFixAll("MQ9701", null)).toBe(false);
    expect(canFixAll("MQ4009", null)).toBe(false);
    expect(canFixAll("MQ9026", null)).toBe(false);
    expect(canFixAll("MQ2210", "sync-enum")).toBe(false);
    expect(canFixAll("MQ0000", null)).toBe(false);
  });

  it("derives a second fix on one document from the first one's result, last pointer first", () => {
    const docs = new Map<string, ModelJson>([["A1", actor(["G1", "G2", "G3"])]]);
    const plan = planFixAll([finding("/memberOf/0"), finding("/memberOf/2")], null, (id) => docs.get(id));
    expect(plan.fixed).toBe(2);
    expect(plan.skipped).toBe(0);
    expect((plan.updates.get("A1") as { memberOf: string[] }).memberOf).toEqual(["G2"]);
    expect(batchOf(plan, () => "hash")).toEqual([{ op: "update", id: "A1", expectedHash: "hash", element: plan.updates.get("A1") }]);
  });

  it("skips and counts what cannot be derived", () => {
    const docs = new Map<string, ModelJson>([["A1", actor(["G1"])]]);
    const plan = planFixAll([finding("/memberOf/0"), finding("/type"), finding("/memberOf/0", "gone")], null, (id) => docs.get(id));
    expect(plan.fixed).toBe(1);
    expect(plan.skipped).toBe(2);
    expect(plan.ids).toEqual(["A1"]);
  });

  it("counts every finding of a dropped operation as skipped, not one per operation", () => {
    const doc = { kind: "process", id: "P", name: "Flow" } as never as ModelJson;
    const derive = (d: Diagnostic): QuickFix =>
      d.jsonPointer === "/a"
        ? { kind: "update", id: "P", json: doc, label: "Fix" }
        : { kind: "operation", op: "use-subjects", id: "P", label: "Convert", ids: ["P"] };
    const plan = planFixAll([finding("/a", "P"), finding("/b", "P"), finding("/c", "P")], null, () => doc, undefined, derive);
    expect(plan.operations).toEqual([]);
    expect(plan.fixed).toBe(1);
    expect(plan.skipped).toBe(2);
  });

  it("names the rule in plain words on its button", () => {
    expect(ruleTitle("An allow right in a lifecycle that allows by default: each lifecycle answers on its own.", "MQ9904")).toBe(
      "An allow right in a lifecycle that allows by default",
    );
    expect(ruleTitle("", "MQ1")).toBe("MQ1");
    expect(ruleTitle("x".repeat(80), "MQ1")).toHaveLength(60);
  });

  it("lists a rule once it has two saved findings", () => {
    const fixes = new Map<string, string | null>([["MQ9601", null]]);
    const groups = [
      { diagnostics: [finding("/memberOf/0")] },
      { diagnostics: [finding("/memberOf/1", "A2")] },
      { unsaved: true, diagnostics: [finding("/memberOf/0", "A3")] },
    ];
    expect(fixAllRules(groups, fixes).map((r) => [r.rule, r.findings.length])).toEqual([["MQ9601", 2]]);
    expect(fixAllRules(groups.slice(0, 1), fixes)).toEqual([]);
  });
});

describe("the mock's paged rows, row sets and batch dry run", () => {
  const q = (kind: string, list?: string) => ({ kind, list, fields: undefined, ids: null, filter: {} });

  it("pages a JSON export by elements, with next until the last page, and refuses paging a CSV", () => {
    const model = new MockBackend().model;
    const all = model.index().filter((r) => r.kind === "entity").length;
    const first = exportRows(model, q("entity"), "json", { cursor: null, limit: 1 }) as RowSetJson;
    expect(first.rows).toHaveLength(1);
    expect(typeof first.next).toBe("string");
    let seen = 1;
    for (let next = first.next; next;) {
      const page = exportRows(model, q("entity"), "json", { cursor: next, limit: 1 }) as RowSetJson;
      expect(page.columns).toEqual(first.columns);
      seen += page.rows.length;
      next = page.next;
    }
    expect(seen).toBe(all);
    expect(() => exportRows(model, q("entity"), "csv", { cursor: null, limit: 1 })).toThrow(RowsError);
  });

  it("imports several sets as one batch, each answer row naming its set, and names a refused set", () => {
    const model = new MockBackend().model;
    const invoice = model.entries.get(IDS.invoice)!;
    const payment = model.entries.get(IDS.payment)!;
    const answer = importRowSets(
      model,
      [
        { kind: "entity", columns: ["@id", "@hash", "description"], rows: [{ "@id": IDS.invoice, "@hash": invoice.hash, description: "One." }] },
        { kind: "entity", columns: ["@id", "@hash", "description"], rows: [{ "@id": IDS.payment, "@hash": payment.hash, description: "Two." }] },
      ],
      false,
    ).body as RowImportResult;
    expect(answer.outcome).toBe("saved");
    expect(answer.rows.map((r) => (r as { set?: number }).set)).toEqual([0, 1]);
    expect(model.entries.get(IDS.payment)!.json.description).toBe("Two.");
    expect(() => importRowSets(model, [{ kind: "seed", columns: ["@id"], rows: [] }], true)).toThrow(/^sets\[0\]/);
    expect(() => importRowSets(model, [], true)).toThrow(RowsError);
  });
});

describe("bulk changes through the app", () => {
  const api = useMockApi();

  it("reads every page, previews row sets and applies them as one undo step", async () => {
    const all = await readAllRows("entity", { fields: ["description"] }, { pageSize: 1 });
    expect(all.rows.length).toBe(api.backend.model.index().filter((r) => r.kind === "entity").length);
    const invoice = all.rows.find((r) => r["@id"] === IDS.invoice)!;
    const payment = all.rows.find((r) => r["@id"] === IDS.payment)!;
    const sets: RowSetJson[] = [
      { kind: "entity", columns: ["@id", "@hash", "description"], rows: [{ "@id": IDS.invoice, "@hash": invoice["@hash"], description: "Bulk one." }] },
      { kind: "entity", columns: ["@id", "@hash", "description"], rows: [{ "@id": IDS.payment, "@hash": payment["@hash"], description: "Bulk two." }] },
    ];
    const preview = await previewSets(sets);
    expect(preview.answer.changed).toBe(2);
    expect(preview.changing.sort()).toEqual([IDS.invoice, IDS.payment].sort());
    const done = await applySets(api.services, "Bulk", sets, preview.changing);
    expect(done.ok).toBe(true);
    const undo = api.services.store.getState().undo;
    expect(undo.at(-1)!.ids.sort()).toEqual([IDS.invoice, IDS.payment].sort());
    expect((await api.services.undo.undo()).ok).toBe(true);
    expect(api.backend.model.entries.get(IDS.payment)!.json.description).not.toBe("Bulk two.");
  });

  it("reads every document a Fix all plan changes before it applies, so undo never deletes one", async () => {
    const plan = { updates: new Map(), operations: [], ids: [IDS.invoice, IDS.payment], fixed: 1, skipped: 0 };
    const docs = new Map<string, ElementDocument>();
    expect(unreadIds(plan, (id) => docs.has(id))).toEqual([IDS.invoice, IDS.payment]);
    const flushed: string[] = [];
    await readUnread(plan, docs, async (id) => void flushed.push(id));
    expect(flushed).toEqual([IDS.invoice, IDS.payment]);
    expect([...docs.keys()].sort()).toEqual([IDS.invoice, IDS.payment].sort());
  });

  it("refuses a stale row: an element changed since it was read", async () => {
    const sets: RowSetJson[] = [
      { kind: "entity", columns: ["@id", "@hash", "description"], rows: [{ "@id": IDS.invoice, "@hash": "0".repeat(64), description: "x" }] },
    ];
    const done = await applySets(api.services, "Bulk", sets, [IDS.invoice]);
    expect(done.ok).toBe(false);
  });

  it("answers a paged export, a sets import and a batch dry run as the contract says", async () => {
    const page = await (await fetch(api.url("/api/model/rows?kind=entity&format=json&limit=1"))).json();
    expect(page.next).toBeTruthy();
    const get = validatorAt("/paths/~1api~1model~1rows/get/responses/200/content/application~1json/schema");
    expect(get(page), JSON.stringify(get.errors?.slice(0, 3))).toBe(true);
    const entry = api.backend.model.entries.get(IDS.invoice)!;
    const response = await fetch(api.url("/api/model/rows"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sets: [{ kind: "entity", columns: ["@id", "@hash", "description"], rows: [{ "@id": IDS.invoice, "@hash": entry.hash, description: "Sets." }] }],
      }),
    });
    expect(response.status).toBe(200);
    const post = validatorAt("/paths/~1api~1model~1rows/post/responses/200/content/application~1json/schema");
    const body = await response.json();
    expect(post(body), JSON.stringify(post.errors?.slice(0, 3))).toBe(true);
    const json = { ...entry.json, description: "Dry." };
    const dry = await fetch(api.url("/api/model/batch?dryRun=true"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operations: [{ op: "update", id: IDS.invoice, expectedHash: entry.hash, element: json }] }),
    });
    expect(dry.status).toBe(200);
    const preview = await dry.json();
    const batch = validatorAt("/paths/~1api~1model~1batch/post/responses/200/content/application~1json/schema");
    expect(batch(preview), JSON.stringify(batch.errors?.slice(0, 3))).toBe(true);
    expect(preview.files.length).toBe(1);
    // A preview that would not save answers with the status its outcome gives, as the rows import's dry run does.
    const stale = await fetch(api.url("/api/model/batch?dryRun=true"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operations: [{ op: "update", id: IDS.invoice, expectedHash: "0".repeat(64), element: json }] }),
    });
    expect(stale.status).toBe(409);
    const staleBody = await stale.json();
    expect(staleBody.outcome).toBe("conflict");
    const conflict = validatorAt("/paths/~1api~1model~1batch/post/responses/409/content/application~1json/schema");
    expect(conflict(staleBody), JSON.stringify(conflict.errors?.slice(0, 3))).toBe(true);
    expect(api.backend.model.entries.get(IDS.invoice)!.json.description).not.toBe("Dry.");
  });
});
