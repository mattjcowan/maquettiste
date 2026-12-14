// Rows (rows-design.md): the mock's export and import of element rows and list rows, and the explorer menu entries.
import { describe, expect, it } from "vitest";
import { MockBackend } from "@/mocks/backend";
import { exportRows, importRows, RowsError } from "@/mocks/model/rows";
import { menuFor } from "@/explorer/menus";
import { validatorAt } from "@/mocks/contract";
import { IDS, useMockApi } from "./harness";
import { applyRows, countsText, existingOf, listsOf, MAX_IMPORT_BYTES, previewRows, requestBytes, rowsFileName, sizeText } from "@/explorer/rows";
import type { RowImportResult } from "@/api/types";

const backend = () => new MockBackend();
const q = (kind: string, list?: string, fields?: string) => ({ kind, list, fields, ids: null, filter: {} });

describe("export rows", () => {
  it("writes element rows with @id and @hash first and leaves ids, kinds and lists out", () => {
    const model = backend().model;
    const csv = exportRows(model, q("entity"), "csv") as string;
    const [header, ...lines] = csv.trimEnd().split("\n");
    expect(header.startsWith("@id,@hash,")).toBe(true);
    expect(header).toContain("name");
    expect(header.split(",")).not.toContain("kind");
    expect(header.split(",")).not.toContain("attributes");
    expect(lines.length).toBe(model.index().filter((r) => r.kind === "entity").length);
    expect(csv.endsWith("\n")).toBe(true);
  });

  it("writes list rows with the holding element as @parent", () => {
    const model = backend().model;
    const json = exportRows(model, q("entity", "attributes"), "json") as { columns: string[]; rows: Record<string, unknown>[] };
    expect(json.columns.slice(0, 3)).toEqual(["@id", "@parent", "@hash"]);
    expect(json.rows.length).toBeGreaterThan(0);
    expect(json.rows.every((r) => typeof r["@parent"] === "string")).toBe(true);
  });

  it("limits the rows to a domain and refuses a list the kind does not have", () => {
    const model = backend().model;
    const none = exportRows(model, { ...q("entity"), filter: { package: "01ZZZZZZZZZZZZZZZZZZZZZZZZ" } }, "csv") as string;
    expect(none.trimEnd().split("\n").length).toBe(1);
    expect(() => exportRows(model, q("entity", "nothing"), "csv")).toThrow(RowsError);
  });

  it("takes the domains under a domain too when asked (nested), and only the domain's own elements otherwise", () => {
    const model = backend().model;
    const names = (nested: boolean) =>
      (
        exportRows(model, { ...q("entity", undefined, "name"), filter: { package: "Billing" }, nested }, "json") as { rows: Record<string, unknown>[] }
      ).rows.map((r) => r.name);
    expect(names(false)).toContain("Customer");
    expect(names(false)).not.toContain("Product");
    expect(names(true)).toEqual(expect.arrayContaining([...names(false), "Product"]));
  });
});

describe("import rows", () => {
  const first = (model: ReturnType<typeof backend>["model"]) => model.index().find((r) => r.kind === "entity")!;

  it("previews a changed description, then applies it as one batch", () => {
    const model = backend().model;
    const row = first(model);
    const csv = `@id,@hash,description\n${row.id},${row.hash},Changed by a row.\n`;
    const dry = importRows(model, { content: csv }, q("entity"), true);
    expect(dry.status).toBe(200);
    expect(dry.body).toMatchObject({ outcome: "saved", changed: 1, added: 0, unchanged: 0, refused: 0 });
    expect(model.entries.get(row.id)!.json.description).not.toBe("Changed by a row.");
    const applied = importRows(model, { content: csv }, q("entity"), false);
    expect(applied.status).toBe(200);
    expect(model.entries.get(row.id)!.json.description).toBe("Changed by a row.");
  });

  it("counts an unchanged file as unchanged and refuses a stale hash", () => {
    const model = backend().model;
    const csv = exportRows(model, q("entity"), "csv") as string;
    expect(importRows(model, { content: csv }, q("entity"), true).body).toMatchObject({ changed: 0, added: 0, refused: 0 });
    const row = first(model);
    const stale = importRows(model, { content: `@id,@hash,description\n${row.id},${"0".repeat(64)},x\n` }, q("entity"), true);
    expect(stale.status).toBe(409);
    expect(stale.body.rows).toMatchObject([{ outcome: "refused", code: "conflict" }]);
  });

  it("refuses a parent that is not an element of the kind, and an id of another kind", () => {
    const model = backend().model;
    const row = first(model);
    const other = model.index().find((r) => r.kind !== "entity")!;
    const lost = importRows(model, { content: `@id,@parent,name\n,${other.id},Extra\n` }, q("entity", "attributes"), true);
    expect(lost.status).toBe(422);
    expect(lost.body.rows).toMatchObject([{ code: "not-found" }]);
    const wrong = importRows(model, { content: `@id,description\n${other.id},x\n` }, q("entity"), true);
    expect(wrong.body.rows).toMatchObject([{ code: "invalid" }]);
    expect(row.id).toBeTruthy();
  });

  it("adds an item to a list and refuses a bad header", () => {
    const model = backend().model;
    const row = first(model);
    const before = (model.entries.get(row.id)!.json.attributes as unknown[]).length;
    const added = importRows(model, { content: `@id,@parent,name,type\n,${row.id},Extra,string\n` }, q("entity", "attributes"), true);
    expect(added.body).toMatchObject({ added: 1, changed: 0 });
    const done = importRows(model, { content: `@id,@parent,name,type\n,${row.id},Extra,string\n` }, q("entity", "attributes"), false);
    expect(done.status).toBe(200);
    expect((model.entries.get(row.id)!.json.attributes as unknown[]).length).toBe(before + 1);
    expect(() => importRows(model, { content: "name\nx\n" }, q("entity"), true)).toThrow(/@id/);
  });
});

describe("the explorer's entries", () => {
  it("offers Export rows… and Import rows… on a domain and on the domain model's root", () => {
    const domain = menuFor([{ type: "domain", kind: "package", element: true }]).map((i) => i.label);
    expect(domain).toEqual(expect.arrayContaining(["Export rows…", "Import rows…"]));
    const root = menuFor([{ type: "root", element: false, home: "domain-model" }]).map((i) => i.label);
    expect(root).toEqual(["Expand all", "Find and replace…", "Export rows…", "Import rows…"]);
    expect(menuFor([{ type: "root", element: false, home: "databases" }]).map((i) => i.label)).toEqual(["Expand all"]);
  });

  it("names the file and the lists", () => {
    expect(rowsFileName("entity", "")).toBe("entity.csv");
    expect(rowsFileName("entity", "attributes")).toBe("entity-attributes.csv");
    expect(listsOf("enum")).toEqual(["members"]);
    expect(listsOf("package")).toEqual([]);
    expect(countsText({ changed: 2, added: 1, unchanged: 3, refused: 0 })).toBe("2 rows changed, 1 added, 3 unchanged");
    expect(sizeText(812)).toBe("812 bytes");
    expect(sizeText(5.2 * 1024 * 1024)).toBe("5.2 MB");
    // The request carries the text inside JSON, so quotes and line breaks count twice.
    expect(requestBytes('a"\n')).toBe('{"content":"a\\"\\n"}'.length);
    expect(requestBytes("x".repeat(MAX_IMPORT_BYTES))).toBeGreaterThan(MAX_IMPORT_BYTES);
  });
});

describe("applying rows in the app", () => {
  const api = useMockApi();

  it("takes the elements before from the rows, so undo after a rename puts the old name back", async () => {
    const entry = api.backend.model.entries.get(IDS.invoice)!;
    const csv = `@id,@hash,name\n${IDS.invoice},${entry.hash},Bill\n`;
    const preview = await previewRows("entity", "", csv);
    expect(preview.answer.rows).toMatchObject([{ outcome: "changed", id: IDS.invoice }]);
    // The rename moves the file: no file is "changed", yet the element exists and undo must put it back.
    expect(preview.answer.preview?.files.map((f) => f.action).sort()).toEqual(["created", "deleted"]);
    expect(preview.changing).toEqual([IDS.invoice]);
    const done = await applyRows(api.services, "entity", "", csv, preview);
    expect(done.ok).toBe(true);
    expect(api.backend.model.entries.get(IDS.invoice)!.json.name).toBe("Bill");
    const step = api.services.store.getState().undo.at(-1)!;
    expect(step.ids).toEqual([IDS.invoice]);
    expect(step.before[0]).not.toBeNull();
    expect((await api.services.undo.undo()).ok).toBe(true);
    expect(api.backend.model.entries.get(IDS.invoice)!.json.name).toBe("Invoice");
  });

  it("counts the holding element of an added list row as existing, and only an added element row as new", () => {
    const rows = [
      { row: 2, id: "A", outcome: "added", paths: [], parent: "P" },
      { row: 3, id: "B", outcome: "changed", paths: ["name"], parent: "Q" },
      { row: 4, id: "C", outcome: "unchanged", paths: [], parent: "R" },
    ] as RowImportResult["rows"];
    expect(existingOf({ rows }, "attributes")).toEqual(["P", "Q"]);
    expect(existingOf({ rows }, "")).toEqual(["B"]);
  });
});

describe("the mock's HTTP answers match the contract", () => {
  const mock = useMockApi();
  const check = (status: number, json: unknown) => {
    const validate = validatorAt(`/paths/~1api~1model~1rows/post/responses/${status}/content/application~1json/schema`);
    expect(validate(json), JSON.stringify(validate.errors?.slice(0, 3))).toBe(true);
  };

  it("answers a dry run, an apply and a refusal as RowImportResult, and the JSON export as a RowSet", async () => {
    const post = async (query: string, content: string) => {
      const response = await fetch(mock.url(`/api/model/rows?${query}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      return { status: response.status, json: (await response.json()) as unknown };
    };
    const csv = `@id,description\n${IDS.invoice},Rows mock.\n`;
    const dry = await post("kind=entity", csv);
    expect(dry.status).toBe(200);
    check(200, dry.json);
    const applied = await post("kind=entity&dryRun=false", csv);
    expect(applied.status).toBe(200);
    check(200, applied.json);
    const refused = await post("kind=entity", `@id,@hash,description\n${IDS.invoice},${"0".repeat(64)},x\n`);
    expect(refused.status).toBe(409);
    check(409, refused.json);
    const set = await (await fetch(mock.url("/api/model/rows?kind=entity&list=attributes&format=json"))).json();
    const validate = validatorAt("/paths/~1api~1model~1rows/get/responses/200/content/application~1json/schema");
    expect(validate(set), JSON.stringify(validate.errors?.slice(0, 3))).toBe(true);
    expect((await fetch(mock.url("/api/model/rows?kind=entity&list=nope"))).status).toBe(400);
  });
});
