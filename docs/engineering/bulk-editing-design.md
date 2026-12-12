# Bulk editing in the editor

Status: built (2026-12-11). Step 3 of the "Bulk changes and editor speed" track; the owner approved it ("go ahead with step
3"). It builds on the rows of [rows-design.md](rows-design.md). Section 9 records what the build decided.

## 1. Why

Teams change many elements the same way: tag forty entities, set a status on every enum of a domain, rename a word in a
hundred descriptions, clear one kind of warning everywhere. Before this step the editor changed one element at a time (or a
mark on a selection of one kind), and anything bigger went out to a spreadsheet as rows and back.

Every bulk screen here uses the same rows: it reads them in pages or by ids in chunks, builds row sets with each row's `@hash`
as read, previews them with the rows import's dry run, and applies them as one batch and one undo step. Nothing reads the
whole model on its own: models hold thousands of elements.

## 2. Selection across kinds

The explorer's multi-selection (explorer-redesign.md §1.8) took rows of one kind only. It now takes rows of any kind:

- Ctrl or Cmd+click and Space add or remove an element of any kind.
- Shift+click and Shift+arrows select the rows of a range that are the same type of row as the row clicked: element rows of
  every kind mix, but a range never takes the domains, folders or databases between them.
- The menu offers what every selected row offers (the intersection, as before), and **Find and replace in these…** when every
  selected row is an element whose kind has rows.

Code: `src/editor/src/explorer/selectionRules.ts`, `menus.ts` (`menuFor`, `ROW_KINDS`).

## 3. The panel for many elements

With two or more elements selected, the inspector shows one panel (it replaces the old one that showed shared marks of one
kind):

- **Counts per kind** ("Entity 8 · Enum 4").
- **Stereotypes and tags** as chips in three states: on all of the elements that can carry it (solid), on some (dashed, with
  "3/8" and Add to all), and absent. Remove from all on each chip; a picker adds one to all. A kind whose schema has no
  `tags` or `stereotypes` is left out of that change, and the panel says how many elements that is.
- **Shared fields**: the plain top-level fields every selected kind has, with the same type and choices, taken from the
  schemas (`scripts/gen-kind-fields.mjs` writes `src/bulk/kindFields.json` from `schemas/v1`). Text and numbers are inputs,
  yes or no and choices are lists. Of the references by id only the category is offered (it has a picker). "Mixed" shows when
  the values differ; the values are read as rows by ids, in chunks.
- **Export rows of these**: one CSV file per kind, the rows of the selected elements.
- **Delete N**: the existing delete plan dialog.

A change flushes the drafts, reads fresh rows of the changed column by ids (chunks of 200), builds one row set per kind with
only the rows that change, and applies them through the rows import (section 7) as one batch and one undo step.

Code: `src/editor/src/bulk/panel.ts` (pure), `BulkPanel.tsx`.

## 4. The table view

**Open as table** on a kind folder (its kind in its domain) or a domain (its most common kind) opens an editor tab. The tab's id
is `rows|<domain or *>|<kind>|<list>`, not an element id; the tab bar names it "Entities in Billing", marks pending changes
with the unsaved dot, and the inspector and assistant ignore it (they follow the selection).

- A **Kind** and a **List** picker change what the tab shows (not while changes are pending).
- The rows come in pages of 200 elements as the table scrolls (JSON rows with `limit` and `cursor`).
- **Columns** picks the columns; the reads then name them in `fields`. The first view shows the first six columns of the row
  set, leaving out `package` (the table's own domain).
- Cells are edited by typing (Enter or F2 or a double-click), by pasting a block from a spreadsheet (tab separated), or with
  Ctrl+D, which fills the selected range down from its first row. Delete clears cells. Ctrl+C copies.
- Typed text takes the column's type: the schema's type for a top-level member, else the type of a value read in that
  column. A text column keeps `2024` or `true` as text.
- Edited cells wait as pending changes (shown in the accent colour, counted in the bar). **Discard** drops them; **Review
  changes** runs the rows import's dry run on the changed rows only, with `@hash` as read; **Apply** runs it. Each row sends
  only the columns it edited: rows that edited the same columns share a row set, and the sets go in one import (up to 100).
  A column a row did not edit is never sent, since an empty cell there would remove what lies below it (a description held
  in a file, say). Find and replace sends its changes the same way.
- A row whose element changed since it was read is refused. **Read again** reads the rows shown again (new values and
  `@hash`) and keeps each pending edit over them; edits of rows that are gone are dropped and counted.
- A page read while cells are edited keeps the edits. Closing a table tab with pending changes asks first; reloading the
  page while any table has them warns.

Code: `src/editor/src/bulk/table.ts` (pure), `TableView.tsx`, `tableStore.ts`; tab plumbing in `editors/tabs.ts` (`TabKind`,
`retargetTab`) and `EditorTabs.tsx`. The grid reuses the reference data grid's key map, paste parser and copy text
(`rowsModel.ts`); it is no new grid framework.

## 5. Find and replace

From the Domain model root (the whole model), a domain (and the domains under it) or a selection (**Find and replace in
these…**):

- **Find** and **Replace with**, **Match case**, **Whole word** (no letter, digit or underscore of any script around the match).
  The replacement is literal.
- **Columns**: name and description, plus any other text columns typed in.
- **Kinds**: the kinds present in the scope, each with its count; **Also their lists** searches their lists too.
- **Find** reads the rows in pages (per domain) or by ids, finds in the chosen columns, lists every change (element, column,
  before and after; the first 500, the rest counted), and runs the import's dry run. **Replace all** applies them as one batch.

Only text cells change: `@` columns, ids (ULIDs) and references written as `@kind:Name` are never touched. Renaming is safe
because elements point at each other by id.

Code: `src/editor/src/bulk/findReplace.ts` (pure), `FindReplaceDialog.tsx`.

## 6. Fix all

The Problems panel shows a **Fix all** bar with one button per rule that has two or more saved findings whose quick fix needs no
choice and no dialog: plain updates, and batch operations without choices. Left out: sync enum and sync codes (they show a dry
run in a dialog), the verbs' fixes, the storage fixes (several ways), MQ9026 (opens a tab) and MQ9206 (no fix).

The dialog reads the findings' documents (a finding on a part, such as a right, is mapped to its file through the index) and
what their fixes read, in chunks. It derives each fix with the panel's own derivation; a second finding on one document is
derived from the first one's result, last pointer first, so removals do not shift later ones. Two findings at one place are
one fix. A finding whose fix cannot be derived, or needs a choice, is skipped and counted. An operation is kept once, and one on
a document an update also changes waits for the next Fix all, and every finding it would have fixed is counted as skipped.
Every document the plan changes is read before the preview (an operation such as set-lifecycle also changes the former
lifecycle or the other subjects), so undo restores each one as it was. The batch's dry run shows the files that change and
the findings it adds and removes; Apply runs it as one undo step. The button names the rule in plain words (the start of its
description) with the count; the rule id is in the tooltip.

Code: `src/editor/src/problems/fixAll.ts` (pure), `FixAllDialog.tsx`, `ProblemsPanel.tsx`.

## 7. API, MCP and mock additions

All optional; existing calls answer as before.

- `GET /api/model/rows`: `limit` and `cursor` page a JSON export by elements; the answer ends with `next` (null on the last page).
  Paging a CSV export is refused: a CSV is whole. MCP `export_rows` takes `limit` and `cursor` too.
- `POST /api/model/rows`: a body `{ "sets": [ ... ] }` of 1 to 100 row sets (each with its `kind`, optional `list`, and the
  JSON or CSV form) compared in order against one working copy, every `@hash` against the model before the import, applied as
  one batch. Each answer row carries `set`. MCP `import_rows` takes `sets` too.
- `POST /api/model/batch?dryRun=true`: the batch's preview (files with diffs, findings added and removed, impact) without
  writing, as MCP `apply_batch` already offered. It answers 200 when the batch would save, else 409, 404 or 422 by outcome,
  with the same preview body.

The mock (`src/editor/src/mocks`) answers all three as the engine does.

## 8. Limits

- The table view never adds or deletes rows; rows still never delete (rows-design.md section 8).
- Delete from the panel takes up to 200 elements (the delete plan's limit).
- One import holds up to 100 row sets.
- Undo of a bulk change puts whole documents back in one batch. A change over very many large documents can exceed the 4 MB
  request limit; the undo then fails and says so, and the change stays.
- Find and replace reads every row of the chosen kinds in the scope (in pages). On a large model, narrow the scope or the
  kinds.

## 9. Decisions made during the build

1. **Kinds mix in a selection** (the owner, 2026-12-11). A range keeps one type of row (element rows of any kind); explorer-redesign
   §1.8 carries a dated revision note.
2. **Every bulk change goes through the rows import**, not whole-document batches: small bodies, the stale-row check by `@hash`,
   and one preview format for the panel, the table and find and replace.
3. **Several row sets in one import** (`sets`), so a change over several kinds is one batch and one undo step. It also lets a
   script import an element row set and a list row set from one export, which a second import refused (the first changed the
   hashes).
4. **Shared fields come from the schemas**, generated into `kindFields.json` and checked by `npm run check:generated`. A
   stereotype's `key` is never offered (it is its identity), and of the id references only `category`.
5. **Paging is by elements.** A page of list rows holds the items of up to `limit` elements; without `fields`, every page has
   the columns of the whole row set, so pages line up. The engine works those columns out once per model snapshot and query
   (kept with the snapshot), not once per page; the cursor format is unchanged.
6. **The batch dry run over HTTP answers by outcome**, as the rows import's dry run does: 200 when the batch would save, 409
   (conflict), 404 (not found) or 422 (invalid) otherwise, each with the full preview in the body. One rule for both previews;
   a caller reads the status as "would this save". Fix all uses it to show what goes away before applying.
7. **Export rows of more than 200 elements of one kind** reads their JSON rows first for the column union, then exports CSV in
   chunks of 200 ids under those columns, and keeps one header line.
8. **The table tab is not an element editor**: its kind (`rows`) is outside `EDITOR_KINDS`, so it never follows the selection,
   joins the recent elements or feeds the inspector; it closes when its domain is deleted.
9. **Fix all is offered per rule**, in a bar above the list (the list itself is grouped by element), for two or more saved
   findings; findings in unsaved drafts wait for the save.

## 10. Later

- Adding and deleting rows in the table view.
- Names instead of ids in reference cells (rows-design.md section 8), which would let the panel offer more references.
- Undo that sends only what a bulk change touched, to stay under the request limit on very large changes.
- Regular expressions in find and replace.
