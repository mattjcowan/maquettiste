# Bulk editing in the editor

Status: built (2026-12-11), released in 0.31.0. Step 3 of the "Bulk changes and editor speed" track; the owner approved it ("go ahead with step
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

## 9a. Grids (the attribute grid and the column grid)

Step 4 of the track. Both grids select rows, copy, paste from a spreadsheet, move, duplicate and delete as the reference data
grid does, through one shared module (`grids/gridOps.ts`: paste reading and mapping, yes/no text, unique names, moving, the range
selection, the notices). The attribute grid's edits are pure functions in `inspector/attributeEdits.ts`; the column grid's in
`workspaces/database/columnBulk.ts` and `columnDelete.ts`. Each user action is one call of the grid's own write path (the
element's draft, or one write of the table's file), so one undo step. Decisions:

1. **Selection** has one anchor; a click, Shift+click, Ctrl/Cmd+click (on any cell, the Type cell included; F12 goes to the
   type), Shift+Up/Down and Escape. Moving sideways keeps it. The active row alone shows no highlight; two or more do. The
   column grid keeps the selection and the active cell as column keys, so they stay on their columns when rows move; while a
   bulk action's write is not yet read back, further bulk keys are ignored (they would act on rows no longer where the grid
   shows them).
2. **Header detection**: the first line is a header only when every filled cell is a visible column's label or field name (any
   case), no two name the same column, there are at least two of them (one when the whole paste is one column wide), and at
   least one more line follows. So a data row such as `description`, `string` is data. Otherwise cells go by position from the
   focused column. Blank lines are skipped.
3. **Commas**: text without tabs is read as comma-separated when its first line is a header or it has several lines with the
   same number of cells (a column copied from a spreadsheet is several one-cell lines); else it is one cell, so a sentence with
   commas pasted into a description stays whole.
4. **Cells left out** are counted: an unknown type name, `maybe` in a yes/no column, a number that is not a whole number, a
   description kept in a file, and a filled cell no column takes (past the last column). An empty yes/no cell is no; an empty name or type cell leaves the cell as it was.
5. **Type names** are resolved by the type picker's own search (`typePicker.ts`), taking only an exact match of a label or
   name (any case); `[]` after a name means many and `→` before one is allowed, so a copy pastes back. No shorthand.
6. **The column grid never renames by paste**: a name over an existing column is left out, because a rename also rewrites views,
   queries and bindings that use it (`columnRename.ts`). Names of new columns are taken.
7. **Read-only rows**: a column the table's file has no entry for stays as it is under paste, move, duplicate, delete and
   toggle, and the notice says how many. The attribute grid shows only the entity's own attributes, so none is read-only there
   (a description kept in a file is the one read-only cell).
8. **Deleting columns**: one column goes through the existing delete plan dialog. Several are planned one after the other on
   the table as the earlier ones leave it and written in one batch. What else goes from the table (keys, indexes, checks,
   foreign keys) and what to check by hand is listed in a confirm first; a delete that takes nothing else goes at once. If any
   plan reaches beyond the table (another table's foreign key, a query, a view, a routine, a binding) or is blocked, nothing
   is deleted and the notice says why and to delete them one at a time.
9. **Duplicate** puts the copies after the last selected row; a copy loses what belongs to the original alone: a column's
   default constraint name, a description kept in a file, and the import's source.
10. **Copy and paste onto itself changes nothing**: a pasted cell equal to what the row shows writes nothing, and Ctrl+C copies
    Native and Comment only as the file holds them (the grid shows the type map's native type and the description fallback). A
    new column from a paste is a nullable string, as Add column makes it.
11. **Drag**: the handle drags the selected rows (or the dragged row alone when it is not selected) to where the target row is.
12. **Add column** is added at the end and opens its name for typing, as Add attribute does.

## 10. Later

- Adding and deleting rows in the table view.
- Names instead of ids in reference cells (rows-design.md section 8), which would let the panel offer more references.
- Undo that sends only what a bulk change touched, to stay under the request limit on very large changes.
- Regular expressions in find and replace.
