// The attribute grid's and the column grid's many-row actions, pure: reading pasted text (header or position, tabs or commas, cells
// left out), reorder, duplicate names, the yes/no rule and the edits of attributes and columns (docs/engineering/bulk-editing-design.md, "Grids").
import { describe, expect, it } from "vitest";
import type { AttributeDoc, ElementSummary, EntityDoc, ModelJson } from "@/api/types";
import type { ColumnView } from "@/api/types";
import {
  dragMove,
  mapPaste,
  moveSelected,
  pasteNotice,
  selectOne,
  selectRange,
  selectedRows,
  toggleRow,
  toggleTarget,
  uniqueName,
  parsePasteText,
} from "@/grids/gridOps";
import {
  deleteAttributes,
  dragAttributes,
  duplicateAttributes,
  moveAttributes,
  pasteAttributes,
  resolveTypeName,
  setAttributeFlags,
} from "@/inspector/attributeEdits";
import { copiedCell, dragColumns, duplicateColumns, moveColumns, pasteColumns, setNullable } from "@/workspaces/database/columnBulk";

const COLUMNS = [
  { key: "name", label: "Name" },
  { key: "type", label: "Type" },
  { key: "required", label: "Req" },
  { key: "displayName", label: "Display name" },
];

describe("paste text", () => {
  it("maps by name when the first line names the columns, in any order and case", () => {
    const paste = mapPaste("Type\tNAME\t\nint32\tage\tx", COLUMNS, 1);
    expect(paste.header).toBe(true);
    expect(paste.keys).toEqual(["type", "name", null]);
    expect(paste.rows).toEqual([["int32", "age", "x"]]);
  });

  it("maps by position from the focused column when there is no header", () => {
    const paste = mapPaste("int32\tyes\nstring\tno", COLUMNS, 1);
    expect(paste.header).toBe(false);
    expect(paste.keys).toEqual(["type", "required"]);
    expect(paste.rows).toHaveLength(2);
  });

  it("takes the field name as a header too", () => {
    expect(mapPaste("displayName\tname\nA\ta", COLUMNS, 0).keys).toEqual(["displayName", "name"]);
  });

  it("reads comma-separated text when there are no tabs and several lines", () => {
    expect(parsePasteText("a,b\nc,d\n", COLUMNS)).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(mapPaste("name,type\nage,int32", COLUMNS, 0).keys).toEqual(["name", "type"]);
  });

  it("keeps one line with a comma and no header as one cell", () => {
    expect(parsePasteText("Hello, world", COLUMNS)).toEqual([["Hello, world"]]);
  });

  it("quotes: a cell may hold a tab or a line break", () => {
    expect(parsePasteText('"a\tb"\tc\n', COLUMNS)).toEqual([["a\tb", "c"]]);
  });

  it("says what was left out and what is read-only", () => {
    expect(pasteNotice({ changed: 2, added: 1, leftOut: 2, readOnly: 0 })).toEqual({ text: "Pasted 3 rows, 1 new. 2 cells were left out.", error: true });
    expect(pasteNotice({ changed: 1, added: 0, leftOut: 0, readOnly: 0 }).error).toBe(false);
  });
});

describe("row helpers", () => {
  it("names a copy name2, name3 and skips used names", () => {
    expect(uniqueName("total", ["id"])).toBe("total");
    expect(uniqueName("total", ["total"])).toBe("total2");
    expect(uniqueName("total", ["Total", "total2"])).toBe("total3");
    expect(uniqueName("line2", ["line2"])).toBe("line3");
  });

  it("sets all to yes unless every row is yes already", () => {
    expect(toggleTarget([true, false])).toBe(true);
    expect(toggleTarget([false, false])).toBe(true);
    expect(toggleTarget([true, true])).toBe(false);
  });

  it("moves selected items one place and stops at the edge", () => {
    const list = ["a", "b", "c", "d"];
    expect(moveSelected(list, (x) => x === "b" || x === "c", 1)).toEqual(["a", "d", "b", "c"]);
    expect(moveSelected(list, (x) => x === "b", -1)).toEqual(["b", "a", "c", "d"]);
    expect(moveSelected(list, (x) => x === "a", -1)).toBeNull();
    expect(moveSelected(list, (x) => x === "d", 1)).toBeNull();
  });

  it("drags selected items to the target row, below it when they come from above", () => {
    const list = ["a", "b", "c", "d"];
    expect(dragMove(list, (x) => x === "a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(dragMove(list, (x) => x === "d", 1)).toEqual(["a", "d", "b", "c"]);
    expect(dragMove(list, (x) => x === "a", 0)).toBeNull();
  });

  it("selects a range, adds and removes rows, and falls back to the active row", () => {
    const r = selectRange(selectOne(1), 3);
    expect([...r.rows]).toEqual([1, 2, 3]);
    expect([...toggleRow(r, 5).rows].sort()).toEqual([1, 2, 3, 5]);
    expect([...toggleRow(r, 2).rows]).toEqual([1, 3]);
    expect(selectedRows({ anchor: 9, rows: new Set([9]) }, 3, 1)).toEqual([1]);
  });
});

const attrs = (): ModelJson =>
  ({
    name: "Invoice",
    attributes: [
      { id: "A1", name: "id", type: "uuid" },
      { id: "A2", name: "number", type: "string", length: 20, required: true },
      { id: "A3", name: "total", type: "decimal", precision: 12, scale: 2 },
    ],
    key: { attributes: ["A1"] },
  }) as unknown as ModelJson;

const names = (json: ModelJson) => ((json as EntityDoc).attributes ?? []).map((a) => a.name);
const options: ElementSummary[] = [
  { id: "T1", kind: "scalar-type", name: "Money" },
  { id: "T2", kind: "reference-type", name: "Country", displayName: "Country" },
] as ElementSummary[];
let n = 0;
const newId = () => `N${++n}`;

describe("type names", () => {
  it("resolves a built-in, a custom type, a reference type and many, as the picker does", () => {
    expect(resolveTypeName("INT32", [])).toEqual({ value: "int32", collection: false });
    expect(resolveTypeName("Money[]", options)).toEqual({ value: "ref:T1", collection: true });
    expect(resolveTypeName("→ Country", options)).toEqual({ value: "ref:T2", collection: false });
    expect(resolveTypeName("str(100)", options)).toBeNull();
    expect(resolveTypeName("nonsense", options)).toBeNull();
  });
});

describe("pasting attributes", () => {
  it("writes over rows from the focused one and adds the rest, leaving out what does not fit", () => {
    const json = attrs();
    const paste = mapPaste(
      "Name\tType\tReq\nnumber2\tint32\tmaybe\nextra\tMoney\tyes\nlast\tbogus\tno",
      [
        { key: "name", label: "Name" },
        { key: "type", label: "Type" },
        { key: "required", label: "Req" },
      ],
      0,
    );
    const outcome = pasteAttributes(json, 1, paste, options, newId);
    expect(outcome).toEqual({ changed: 2, added: 1, leftOut: 2, readOnly: 0 });
    const list = (json as EntityDoc).attributes as AttributeDoc[];
    expect(list.map((a) => a.name)).toEqual(["id", "number2", "extra", "last"]);
    // int32 replaced string and dropped its length; "maybe" left Req as it was (yes).
    expect(list[1]).toMatchObject({ type: "int32", required: true });
    expect(list[1].length).toBeUndefined();
    expect(list[2]).toMatchObject({ type: { ref: "T1" }, required: true });
    expect(list[3]).toMatchObject({ type: "string" });
  });

  it("names a new row after its position when the paste gives no name", () => {
    const json = attrs();
    pasteAttributes(json, 3, mapPaste("int32", [{ key: "type", label: "Type" }], 0), options, newId);
    expect(names(json)[3]).toBe("attribute4");
  });
});

describe("attribute edits", () => {
  it("duplicates below the last selected row with new ids and unique names", () => {
    const json = attrs();
    const ids = duplicateAttributes(json, new Set(["A2", "A3"]), newId);
    expect(names(json)).toEqual(["id", "number", "total", "number2", "total2"]);
    expect(ids).toHaveLength(2);
    expect(new Set(((json as EntityDoc).attributes ?? []).map((a) => a.id)).size).toBe(5);
  });

  it("deletes several and takes them out of the key", () => {
    const json = attrs();
    deleteAttributes(json, new Set(["A1", "A3"]));
    expect(names(json)).toEqual(["number"]);
    expect((json as EntityDoc).key).toBeUndefined();
  });

  it("moves and drags", () => {
    const json = attrs();
    expect(moveAttributes(json, new Set(["A2"]), 1)).toBe(true);
    expect(names(json)).toEqual(["id", "total", "number"]);
    expect(moveAttributes(json, new Set(["A1"]), -1)).toBe(false);
    expect(dragAttributes(json, new Set(["A1"]), 2)).toBe(true);
    expect(names(json)).toEqual(["total", "number", "id"]);
  });

  it("sets a flag on every selected row", () => {
    const json = attrs();
    setAttributeFlags(json, new Set(["A1", "A3"]), "required", true);
    expect(((json as EntityDoc).attributes ?? []).map((a) => a.required === true)).toEqual([true, true, true]);
    setAttributeFlags(json, new Set(["A1", "A2"]), "key", true);
    expect((json as EntityDoc).key?.attributes).toEqual(["A1", "A2"]);
  });
});

type Json = Record<string, unknown>;
const table = (): Json => ({
  kind: "table",
  id: "T",
  name: "ledger",
  columns: [
    { id: "C1", name: "id", type: "int64" },
    { id: "C2", name: "note", type: "string", length: 50 },
    { id: "C3", name: "amount", type: "decimal", nullable: true },
  ],
  primaryKey: { name: "pk", columns: ["C1"] },
});
const view = (id: string, name: string, type: string): ColumnView => ({ key: id, name, type, nullable: false, default: null }) as ColumnView;
const resolved = [view("C1", "id", "int64"), view("C2", "note", "string"), view("C3", "amount", "decimal"), view("X9", "inherited", "string")];
const columnNames = (doc: Json) => (doc.columns as { name: string }[]).map((c) => c.name);

describe("column edits", () => {
  const keys = [
    { key: "name", label: "Name" },
    { key: "type", label: "Type" },
    { key: "length", label: "Length" },
    { key: "nullable", label: "Null" },
  ];

  it("pastes over columns, adds new ones, and counts cells left out and read-only rows", () => {
    const doc = table();
    const paste = mapPaste(
      "Name\tType\tLength\tNull\nnote\ttext\t\tyes\namount\tdecimal\tabc\tmaybe\nshould-skip\tint32\t\tno\nnew1\tint32\t\tno\nnew2\tSTRING\t80\tyes",
      keys,
      0,
    );
    // From row 1: note, amount, then the read-only 'inherited' (no entry in the file), then two new rows.
    const out = pasteColumns(doc, resolved, 1, paste, newId);
    expect(out).toMatchObject({ changed: 2, added: 2, leftOut: 2, readOnly: 1 });
    const list = doc.columns as Json[];
    expect(list[1]).toMatchObject({ name: "note", type: "text", nullable: true });
    expect(list[2].length).toBeUndefined();
    expect(list.slice(3).map((c) => [c.name, c.type, c.length])).toEqual([
      ["new1", "int32", undefined],
      ["new2", "string", 80],
    ]);
  });

  it("leaves an existing column's name alone (a rename rewrites what uses it) and counts it", () => {
    const doc = table();
    const out = pasteColumns(doc, resolved, 0, mapPaste("renamed", [{ key: "name", label: "Name" }], 0), newId);
    expect(out.leftOut).toBe(1);
    expect(columnNames(doc)[0]).toBe("id");
  });

  it("duplicates after the last selected, moves, drags and sets Null", () => {
    const doc = table();
    duplicateColumns(doc, new Set(["C1", "C2"]), newId);
    expect(columnNames(doc)).toEqual(["id", "note", "id2", "note2", "amount"]);
    expect(moveColumns(doc, new Set(["C3"]), -1)).toBe(true);
    expect(columnNames(doc)).toEqual(["id", "note", "id2", "amount", "note2"]);
    expect(dragColumns(doc, new Set(["C3"]), "C1")).toBe(true);
    expect(columnNames(doc)[0]).toBe("amount");
    expect(setNullable(doc, resolved.slice(0, 3), true)).toBe(0);
    expect((doc.columns as Json[]).filter((c) => c.nullable === true).map((c) => c.id)).toEqual(expect.arrayContaining(["C1", "C2", "C3"]));
    expect(setNullable(doc, [resolved[3]], true)).toBe(1);
  });
});

describe("review fixes", () => {
  const FIELDS = [
    { key: "name", label: "Name" },
    { key: "type", label: "Type" },
    { key: "description", label: "Description" },
  ];

  it("reads a data row that has one cell naming a column as data, not as a header", () => {
    const paste = mapPaste("description\tstring\namount\tdecimal", FIELDS, 0);
    expect(paste.header).toBe(false);
    expect(paste.rows).toHaveLength(2);
    expect(paste.keys).toEqual(["name", "type"]);
  });

  it("takes a header only when every filled cell names a different column", () => {
    expect(mapPaste("Name\tName\na\tb", FIELDS, 0).header).toBe(false);
    expect(mapPaste("Name\tType\na\tb", FIELDS, 0).header).toBe(true);
    // One column wide: a one-cell first line is a header.
    expect(mapPaste("Name\nalpha\nbeta", FIELDS, 1)).toMatchObject({ header: true, keys: ["name"], rows: [["alpha"], ["beta"]] });
  });

  it("keeps multi-line text with commas as one cell, and reads a column copied without tabs as rows", () => {
    expect(parsePasteText("First, do x\nThen y", FIELDS)).toEqual([["First, do x\nThen y"]]);
    expect(parsePasteText("alpha\nbeta\n", FIELDS)).toEqual([["alpha"], ["beta"]]);
  });

  it("skips blank lines", () => {
    expect(parsePasteText("a\tb\n\n\t\nc\td\n", FIELDS)).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("counts cells no column takes (unknown header name, past the last column)", () => {
    const json = attrs();
    const paste = mapPaste("x\tred\ny\t", [{ key: "name", label: "Name" }], 0);
    expect(pasteAttributes(json, 0, paste, options, newId).leftOut).toBe(1);
    const doc = table();
    const out = pasteColumns(doc, resolved, 4, mapPaste("a\tb\tc", [{ key: "name", label: "Name" }], 0), newId);
    expect(out.leftOut).toBe(2);
  });

  it("duplicates without a description kept in a file, nor the import's source", () => {
    const json = {
      attributes: [{ id: "A1", name: "notes", type: "string", description: { file: "x.md" }, source: { fingerprint: "f" } }],
    } as unknown as ModelJson;
    duplicateAttributes(json, new Set(["A1"]), newId);
    const copy = (json as EntityDoc).attributes?.[1] as unknown as Record<string, unknown>;
    expect(copy.description).toBeUndefined();
    expect(copy.source).toBeUndefined();
    const doc = table();
    (doc.columns as Json[])[1].description = { file: "y.md" };
    (doc.columns as Json[])[1].source = { fingerprint: "f" };
    duplicateColumns(doc, new Set(["C2"]), newId);
    expect((doc.columns as Json[])[2]).not.toHaveProperty("description");
    expect((doc.columns as Json[])[2]).not.toHaveProperty("source");
  });

  it("copy then paste of a column pins nothing in the file", () => {
    const doc = table();
    // The grid shows a native type and a comment that the file does not hold.
    const shown = [
      { ...view("C1", "id", "int64"), nativeType: "bigint", comment: "from the description", description: "from the description" },
      { ...view("C2", "note", "string"), length: 50, nativeType: "varchar(50)", nullable: false },
    ] as ColumnView[];
    const fields = ["name", "type", "length", "precision", "scale", "nativeType", "nullable", "default", "comment", "description"] as const;
    const rows = shown.map((c, i) => fields.map((f) => copiedCell(c, f, (doc.columns as Json[])[i])));
    expect(rows[0][5]).toBe("");
    expect(rows[0][8]).toBe("");
    const text = [fields.join("\t"), ...rows.map((r) => r.join("\t"))].join("\n");
    const before = JSON.stringify(doc);
    const out = pasteColumns(
      doc,
      shown,
      0,
      mapPaste(
        text,
        fields.map((f) => ({ key: f, label: f })),
        0,
      ),
      newId,
    );
    expect(out.leftOut).toBe(0);
    expect(JSON.stringify(doc)).toBe(before);
  });

  it("a pasted new column is nullable like Add column's, and writes only what differs", () => {
    const doc = table();
    pasteColumns(
      doc,
      resolved,
      4,
      mapPaste(
        "a\tstring\tyes\nb\tint32\tno",
        [
          { key: "name", label: "Name" },
          { key: "type", label: "Type" },
          { key: "nullable", label: "Null" },
        ],
        0,
      ),
      newId,
    );
    const [a, b] = (doc.columns as Json[]).slice(3);
    expect(a).toEqual({ id: expect.any(String), name: "a", type: "string" });
    expect(b).toMatchObject({ name: "b", type: "int32", nullable: false });
  });
});
