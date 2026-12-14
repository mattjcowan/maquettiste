# Rows: export the model as rows, edit them anywhere, import them back

Status: built (2026-12-11), released in 0.31.0. Owner approved the direction ("steps 1 and 2 together"). Section 9 records what the build decided
beyond this design.

## 1. Why

Teams with large models make bulk changes outside Maquettiste: they copy reference types, entities and processes
into a spreadsheet or a separate database with its own web screens, edit there, and write scripts that merge the
changes back into the model files. The scripts skip validation, and every team writes its own.

Rows give one flat, documented form of the model's elements that any outside tool can hold, and one safe way back:
the import compares each row with the model, shows what would change, and applies every change at once as one
batch (all or nothing, with the usual checks). The same row form will later back the editor's bulk table view and
paste into grids (later steps), so there is one format and one path for every bulk change.

This is optional: nothing else depends on it, and the model files stay the record.

## 2. A row set

A row set is the rows of one kind, optionally one list inside that kind's documents:

- **Element rows** (`kind` only): one row per element of the kind.
- **List rows** (`kind` and `list`): one row per item of `list`, a top-level member of the kind's documents whose
  value is an array of objects that each carry an `id` (for example entity `attributes`, reference-type `attributes`,
  value-object `attributes`, enum members). Any other `list` is refused (`bad-request`, naming the members that work
  for that kind in the model as loaded).

Which elements: the same filters as the element pages (`GET /api/model/elements`): `kind` (including `custom` /
`custom:<type>`), `package`, `tag`, `category`, `stereotype`, `query`, `ids`. Order: as the element pages (kind,
name, id, ordinal); list rows follow their element's order, then the list's own order.

`nested` (rows only, default false): with `package`, also the elements in the packages under it, at any depth (the domain
and its sub-domains, as the editor's "Open as table" reads them). Without `package` it changes nothing. The `package`
filter of the element pages keeps its meaning: the package's own elements only. CLI `--nested`, MCP `nested`.

Seed rows are not part of this: seeds already have their own CSV (`/api/seeds/{id}/csv`).

## 3. Columns

System columns start with `@` (as the seed CSV's `@id`):

| Column | Element rows | List rows |
|---|---|---|
| `@id` | the element id; empty for a new element | the item id; empty for a new item |
| `@parent` | — | the id of the element that holds the item (required) |
| `@hash` | the element's hash when exported | the holding element's hash (repeated per item) |

Field columns are paths into the element (element rows) or the item (list rows), segments joined by `.`:
`name`, `description`, `key.strategy`, `properties.owner`. A path never goes through an array.

Columns exported when the caller names none (`fields` absent): the leaves of every exported document or item,
where a leaf is a member whose value is not a plain object (objects are walked: `properties.owner`; an object keyed by
ids is a leaf, section 9 decision 21), and arrays of objects with ids (lists) are left out because they have row sets of
their own. `kind`, `id` and `$schema` are never
columns. Order: top-level members in the kind's schema `x-order` (unknown members after, ordinal), nested members
ordinal under their parent. With `fields`, exactly those paths in that order.

## 4. Cells

CSV cells follow the seed CSV rules exactly (one encoder, shared with `SeedCsv`): UTF-8 without BOM on write (a BOM
is accepted on read), LF on write, comma separated, RFC 4180 quoting; a quoted cell is always text; an unquoted cell
is a JSON number, `true`, `false`, an array or an object when it parses as one, else text; an empty unquoted cell is
"no value". The writer quotes text whenever its unquoted form would read back as something else, so export then
import of an unchanged file changes nothing, byte for byte.

JSON form (for scripts): `{ "kind", "list", "columns": [...], "rows": [ { "@id": ..., "@hash": ..., "<path>": <JSON value> } ] }`.
A path missing from a row object, or `null`, is "no value".

## 5. Import

Input: the row set's `kind` (and `list`), a CSV or JSON body, and `dryRun` (default `true`).

Header checks (whole import refused, `bad-request`, with the reason): `@id` missing; `@parent` missing on list rows;
a column `id`, `kind` or `$schema`; a path through an array; a path that is a list of the kind (it has its own row
set); a duplicated column.

Per row:

1. **Find the target.** Element rows: `@id` names an element of this kind, or is empty (new element), or is a valid id
   not used anywhere (new element with that id, so an outside tool may mint ids). `@id` naming an element of another
   kind is refused. List rows: `@parent` must name an element of the kind; `@id` names an item of its list, or is empty
   / an unused valid id (new item, appended at the end of the list in row order).
2. **Check the hash.** When `@hash` is present and not empty and differs from the element's current hash, the row is
   refused as `conflict` (the element changed since the export). When `@hash` is absent or empty, nothing is checked.
3. **Compare cells.** For each field column: "no value" removes the member if present; a value sets it, creating
   plain objects on the way. A cell equal to the current value (JSON equality) changes nothing.

Rows that change nothing are `unchanged`. The same element in two element rows, or the same item in two list rows,
is refused. Rows never delete elements or items: a row missing from the file leaves its element untouched (deleting
by row is later work, see section 8).

All changed and new elements go into one batch: an `update` per changed element (its whole new document, with
`expectedHash` its current hash) and a `create` per new one. The batch runs exactly as `POST /api/model/batch` and
`apply_batch` run it: with `dryRun` true it is previewed (files with diffs, diagnostics added and removed, impact);
with `dryRun` false it is applied all or nothing, and refused for the same reasons a batch is refused. If any row was
refused, nothing is applied and the answer lists the refused rows.

Answer: `added`, `changed`, `unchanged` counts; per refused or changed row its row number (1 = first data row),
`@id`, outcome (`added`, `changed`, `refused`), the changed paths, and for a refusal the code (`conflict`, `not-found`,
`invalid`, `duplicate`) and a message; then the batch's own preview or result.

## 6. Surfaces

- **HTTP API**: `GET /api/model/rows?kind=&list=&fields=&format=csv|json` plus the element-page filters (viewer role;
  `format` default `csv`, `text/csv`); `POST /api/model/rows?kind=&list=&dryRun=` with an `application/json` body: `{ "content":
  "<CSV text>" }` or the JSON row set itself (editor role; see section 9, decision 1). Both in `docs/api/openapi.yaml` with examples from the billing fixture.
- **CLI**: `maquettiste model export-rows --kind K [--list L] [--fields a,b] [--format csv|json] [filters] [--out F]` and
  `maquettiste model import-rows --kind K [--list L] FILE [--apply]` (preview unless `--apply`), in the style of the
  existing `model` verbs.
- **MCP**: `export_rows` and `import_rows` (`dryRun` default true), described like `apply_batch`.
- **Editor**: in the Domain model explorer, the menu of the root and of a domain gets **Export rows…** and **Import
  rows…**. Export: pick the kind (kinds present), an optional list, download `<kind>.csv` or `<kind>-<list>.csv`
  (the domain's filter applied). Import: pick the kind and list, paste or choose a file, **Preview** (counts, a table of
  changed and refused rows with the element's name and changed columns, diagnostics added), then **Apply** as one
  change that undo reverts, as Import CSV on seeds does.
- **Docs**: a user guide section "Bulk changes as rows" (what a row set is, the columns, cells, how import compares,
  that rows never delete, a billing example: export entity attributes, change two descriptions, import), the API,
  MCP and CLI references, `docs/releases.md` under the next version (unreleased), and the roadmap list
  `docs/engineering/next.md`.

## 7. Limits

- Export is an explicit action over the filtered elements, like Generate; nothing previews rows on its own.
- An import is one batch, under the batch's existing limits.
- Cells hold ids for references (package, category, types). Names instead of ids are later work.

## 8. Later (not in this build)

- Deleting by row (an `@delete` column).
- Names instead of ids in reference cells.
- Creating elements and their lists in one import (a new entity with its key attributes, say), which today takes the
  editor or a batch first.
- The editor's bulk table view, paste into grids and find-and-replace, built on the same row form (built 2026-12-11:
  [bulk-editing-design.md](bulk-editing-design.md)).

## 9. Decisions made during the build

1. **The import body is JSON.** The editor API refuses a write whose body is not `application/json` (415, the sign-in gate's
   guard against cross-site posts), so `POST /api/model/rows` takes `{ "content": "<CSV text>" }` (as the seed CSV import does) or
   the JSON row set itself, told apart by `content` or `columns`. The MCP tool and the CLI take the text directly.
2. **No id is ever a column.** Besides the top-level `id`, an `id` at any depth is left out of the default columns (a nested object
   with an id is a sub-element, such as a reference type's `code` and `label`), and a path ending in `id` is refused as a header.
3. **A member that is an object in one document and a value in another** (an attribute's `type`: `uuid`, or `{ "ref": ... }`) gets
   both columns (`type`, `type.ref`). An object at a path that has columns below it exports as no value. On import, a no-value cell
   does not remove a member while a cell below it holds a value; values are set parents before children; a non-object value at a
   path together with a value below it refuses the row (`invalid`).
4. **No empty objects are left behind.** A no-value cell that removes the last member of an object removes that object too.
5. **Quoted text that reads as JSON.** The seed rule reads a quoted cell starting with `[` or `{` that parses as JSON as that array or
   object. For round trips, such a cell is the text it holds when the member already holds that same text.
6. **Lists come from the schema.** The lists of a kind are its top-level arrays whose items the schema gives an id. Nested arrays of
   objects that each carry an id are left out of the default columns too (they can still be named in `fields`, as JSON cells).
7. **JSON rows need `columns`.** A JSON import must list `columns` (so a missing path can mean "no value"); a row member that
   `columns` does not list, or a `kind` or `list` that differs from the request's, refuses the file.
8. **Malformed files are refused whole**, as the seed CSV is: a line with the wrong number of cells, a file that ends inside a quote.
9. **Empty rows are skipped.** A line whose cells are all empty (spreadsheets often save trailing ones) is skipped; it still counts
   in the row numbers, so a row number is the data line's position.
10. **Outcomes.** Any refused row means no batch runs. The answer's outcome is `conflict` (409) when a refused row is stale, else
    `invalid` (422); when every row is accepted it is the batch's own (and `saved` when nothing changes, with no batch run).
11. **The answer adds** a `refused` count and, per row, the element's or item's `name` and, for list rows, the `@parent`. After an
    apply, an added row's `id` is the id the batch minted.
12. **Duplicates.** The later row naming an element or item already named is the one refused. An `@id` naming a sub-element, or
    text that is not an id (a ULID), is refused as `invalid`.
13. **Custom kinds.** A new element of `custom:<type>` gets `kind: custom` and its `type`; with `kind=custom` (every custom kind) a
    new row must set the `type` cell.
14. **Export details.** Ids in `ids` that match nothing are ignored. The JSON form is indented with two spaces, LF line ends and a
    final line feed, and each row object holds only the cells that have a value. A path cannot name a member whose name holds a dot.
15. **Previews carry diffs, not texts.** A dry run's files carry their unified diff without the texts before and after, as
    `apply_batch` answers.
16. **Surfaces.** `export_rows` and `import_rows` are tools of the MCP server's own (not of the catalog the editor's assistant shares);
    the editor's import is one change that undo reverts, made of the batch's updates and creates.
17. **The editor's list choices** come from a fixed map of kinds to their lists (`ROW_LISTS` in `src/editor/src/explorer/rows.ts`,
    taken from the schemas), since no endpoint lists a kind's lists; the server refuses a list a kind does not have, naming the
    ones it has. A domain's dialogs offer the kinds of the elements directly in that domain, as the `package` filter reads them.
18. **Undo after an import takes "before" from the rows, not the files.** A rename moves the element's file, so the preview shows
    it as one file created and one deleted. The editor reads the documents that exist before the import from the answer's rows:
    the element of a `changed` element row, the holding element of a `changed` or `added` list row. It reads them in chunks of the
    element read's limit just before applying. Only an `added` element row has no document before (undo deletes it).
19. **A `null` member stays.** A member holding an explicit `null` exports as no value, and a no-value cell leaves it as it is, so
    the row reads back unchanged.
20. **An unused `@id` with a `@hash` is `not-found`.** The row came from an export, so its element was deleted since. Only a row
    with an empty or absent `@hash` creates an element with an unused id.
21. **Objects keyed by ids are one column.** In the default columns, an object any of whose member names is an id (or ids
    joined by dots, as a binding's `provenance.columns`) is one JSON cell, not a column per id. A member whose own name holds a
    dot is left out of the default columns (a path cannot name it, and the import leaves it alone); a requested path is still
    split on dots.
22. **Row numbers count every line after the header.** A blank line and a line of empty cells are both skipped and both counted,
    so a row number is the line's position among the data lines (decision 9).
23. **Ids are checked as the API checks them**: 26 Crockford base-32 characters, the first at most `7`.
24. **Seeds are refused** (`kind=seed`, a bad request): they have their own CSV, one file per seed. The editor's dialogs leave
    seeds out of the kinds.
25. **Semicolons.** A header with no `@id` that is one cell holding a `;` is refused with a message that the file looks
    semicolon-separated and must be comma-separated.
26. **Sizes.** The editor API reads at most 4 MB per request body, as for every write; the rows import keeps that limit. The
    editor keeps a picked file's text out of the text box (it shows the name and size), and says before any request when the
    request would pass the limit. Bigger files go through the CLI or the MCP tool, or are split by domain.
27. **Rows change; they rarely create.** An element row creates an element only when one row makes a valid element (an enum,
    say); an entity with a key needs its attributes, which are another row set. New keyed entities are made in the editor or
    with a batch, then filled in with rows (section 8 lists creating elements and their lists in one import as later work).
