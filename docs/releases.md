# Releases

What each version added, newest first. Every version is a tag on the repository, an image
(`mattjcowan/maquettiste:<version>`) and the `Maquettiste.Cli` and `Maquettiste.Engine` packages of the same number. The
[getting started](getting-started.md) page and the [update steps](getting-started.md#updating) say how to move to a new
one.

## 0.33.1 (not released yet)

- **A wrong password keeps you on the sign-in page.** A failed sign-in, sign-up request, one-time link or password change
  now goes back to its page with the reason, instead of leaving `/api/session` (or another API address) in the address bar.
- **A blocked person's open editor goes to the sign-in page.** On a hosted server, when an account is blocked or deleted,
  its password changes or its session ends, the open editor now goes to the sign-in page instead of showing the model. With
  unsaved changes it stays and offers **Sign in again** in a new tab, so they can be saved after.
- **Daily backups on a day the clocks change.** A backup time the clocks skip now runs when the gap ends (02:30 on a day
  02:00 jumps to 03:00 runs at 03:00, not 03:30). A time that comes twice runs once, the first time.
- **Snapshots and backups wait for a save in progress.** A snapshot or backup taken while a batch or a pack is being saved
  now holds all of that save or none of it.

## 0.33.0 (2026-12-15)

- **Hosted mode: one server for a whole company.** Set `MAQUETTISTE_MODE=hosted` (see `docker/compose.hosted.yaml`) and
  people sign in with a user name and password. There are three roles: viewers browse and ask the assistant, editors
  change the model and packs, and admins also manage users in **Settings › Users** (one-time links or temporary passwords,
  roles, block, delete). An admin can let people request an account from the sign-in page and approve them. Everyone
  can change their password and make personal API keys from the account menu. The first admin's password comes from
  `MAQUETTISTE_ADMIN_PASSWORD`, or is generated, written to the log and must be changed at first sign-in. Viewers see the
  editor read-only, with a Viewer badge. Avatars show people's names, and the conflict screen says who saved an element
  first. Admins choose whether viewers can use the assistant (on by default) and whether the server writes generated
  files (off by default). Local mode is unchanged.
- **Move a local model to a hosted server.** `maquettiste snapshot export --current --packs --out model.zip` writes the
  working model and its packs as one zip, without saving a snapshot in the project. On an empty hosted server, an admin
  sees **Set up this server's model**: upload that zip (it stays in the Snapshots list), or start an empty model with a
  name. Other people read that an administrator sets it up.
- **Backups on a hosted server.** Admins set them up in **Settings › Backups**: daily at a chosen time or off, keep the
  last 30 (or another number), **Back up now**, and **Download** or **Restore** each one (with its packs, after a safety
  snapshot). Each backup can also be copied to any S3-compatible bucket, with **Test connection**; the secret key is
  stored encrypted and never shown again. Backups show in Snapshots marked **Backup**. An empty server can restore a
  bucket backup from its first screen.
- **Claude Desktop on a hosted server.** The account menu's **Use with Claude Desktop** gives the server's MCP address
  (`/mcp`) and makes an API key. Claude gets the same tools as `maquettiste mcp`, limited by your role, and what it saves
  shows in open editors under your name. A public server connects as a custom connector; a server on a company network
  goes through `maquettiste mcp --url <address>` (key in `MAQUETTISTE_KEY` or `--key`), which passes every message
  through.
- **Pull a hosted model into a repository.** `maquettiste pull --url <address>` (key in `MAQUETTISTE_KEY` or `--key`;
  the address can sit in `MAQUETTISTE_URL`) replaces the repository's model and packs with the server's and says what
  changed. What generation recorded stays, so CI can run `maquettiste pull && maquettiste generate`. `maquettiste push
  --packs` sends pack files changed since the pull back to the server, and refuses (naming it) a file someone changed
  on the server since then. The model itself is never pushed: change it in the browser or through Claude.
- **A hosting guide and a load test.** [Hosting for a team](hosting.md) walks through the hosted compose file, the two admin
  accounts, roles, backups, an optional git export job, Claude Desktop and pull. `Maquettiste.Bench load-test` simulates 50 people
  browsing and 10 editing against a running server and reports read and save times; on a 1,369-element model, saves took 44 ms
  at the 95th percentile (target 300 ms). It is run by hand before a release, not in CI.
- **Roles.** The maintainer level is gone: editors now also change packs, templates and generation settings. It only
  mattered for hosted mode, which had no accounts before.

## 0.32.0 (2026-12-13)

- **Quieter first load.** The inspector and the bottom panel start closed. The inspector opens the first time you select
  something. Problems opens once if the first check finds anything; a clean model leaves it closed, and a later problem only
  shows on the badge. Once you open or close a panel, or open it by a tab, References or a diff, it stays as you left it.
  Reset layout brings this first-load state back: the inspector then waits for your next selection.
- **Panel clicks.** On the folded bottom panel, a click on any tab opens it on that tab, the selected one too. A click on
  the rail icon of the explorer you are on folds the explorer away; another click brings it back.
- **Right-click menus on the Domain model diagram.** A card has Open editor, Used, Remove from diagram (on a diagram you
  built yourself) and Delete. A relation line has Open editor, Used and Delete. The empty canvas has New entity, Fit view
  and Auto-layout.
- **Recent elements in Ctrl+K.** With nothing typed, the palette lists the elements you opened last, then the commands.
  The element you are on comes last, so Ctrl+K then Enter goes back to the one before.
- **A grouped domain menu.** The right-click menu of a domain is in groups: Open, New, Rename and Move, storage, rows and
  seed data, then Delete. The New items are in one **New** submenu, so the menu fits a short window. The mouse or the
  Right arrow opens it; Left or Escape closes it.
- **Right-click menus on the Databases diagram.** A table card has Open editor, Used and Delete. The empty canvas has New
  table (placed where you clicked), Fit view and Auto-layout.
- **An inspector button in the top bar.** Next to Assistant, it shows or hides the inspector (Alt+Shift+P). The thin strip
  on the right edge still works too.
- **Export rows on a domain includes the domains under it**, as Open as table and Find and replace do. The command line
  (`model export-rows --nested`), the agent server (`export_rows` with `nested`) and the API (`nested=true` on
  `GET /api/model/rows`) have the same choice. It is off unless you ask for it, so `--package` alone still takes only the
  domain's own elements.
- **Layout fixes.**
  - A tall editor header scrolls inside its own area, so the tabs and the grid below stay in view in a short window.
  - The editor tab strip is no longer clipped by its scrollbar.
  - The planned files list on Generate has more room for the file path. In a narrow window the file column keeps a
    readable width and the list scrolls sideways.
  - An editor's view tabs (Attributes … Code generation) get scroll arrows when they do not all fit, as the open editors
    strip has.
  - The explorer header shows the first count and puts all the totals in a tooltip.
  - The inspector hides Open editor when that element's editor is already showing.
  - A double click on a table card on the Databases diagram opens its table editor.
  - Before a plan, Explain on Generate offers the project's packs.
  - Delete on a diagram (the Delete key on the Databases diagram, Delete… in the new menus) works while the explorer is
    folded away. Before, nothing happened until the explorer was shown again.
  - The delete dialog says "them" and "Keep them" when you delete more than one element.

## 0.31.0 (2026-12-12)

- **Bulk changes as rows.** Take the elements of one kind, or the items of one list inside them (an entity's attributes, an
  enum's members, a table's columns), out of the model as rows; edit them in a spreadsheet, a script or another tool; and
  bring them back. The import compares every row with the model, shows what would change, and applies it all as one change,
  with the usual checks, or nothing. Rows never delete, and a row whose element changed since the export is refused. See
  the [user guide](user-guide.md#bulk-changes-as-rows).
  - **In the editor.** The Domain model explorer's root and domain menus have **Export rows…** and **Import rows…**
    (preview, then apply as one change that Undo takes back).
  - **Command line:** `maquettiste model export-rows` and `model import-rows` (a preview unless `--apply`).
  - **Agents:** the MCP tools `export_rows` and `import_rows`.
  - **API:** `GET` and `POST /api/model/rows`.
  - Rows use the seed CSV file's cell rules (now shared code); seed CSV files are written and read exactly as before.
- **Bulk editing.** The editor changes many elements at once through the same rows; each change is previewed and applied as
  one change that Undo takes back. See the [user guide](user-guide.md#bulk-editing-in-the-editor).
  - **Select across kinds** in the explorer (Ctrl or Cmd+click, Shift+click, Shift+arrows); the menu offers what every
    selected element offers.
  - **A full panel for many selected elements**: counts per kind, stereotypes and tags on all or some of them (add to all,
    remove from all), the fields every selected kind shares, Export rows of these, and Delete.
  - **Open as table** on a kind folder or a domain: the elements of one kind, or one of their lists, as rows in an editor
    tab, read in pages; pick the columns, type, paste from a spreadsheet, fill down, then Review changes and Apply.
  - **Find and replace** in the whole model, a domain or a selection, over names, descriptions and other text columns; ids
    and references never change, so renaming breaks no link.
  - **Fix all** in the Problems panel: every finding of one rule whose quick fix needs no choice, fixed together after a
    preview.
  - **API and agents:** the JSON rows export reads in pages (`limit`, `cursor`, `next`; MCP `export_rows` too), one rows import
    carries several row sets (`sets`; MCP `import_rows` too), and `POST /api/model/batch?dryRun=true` previews a batch: 200
    when it would save, else 409, 404 or 422 with the same preview, as the rows import's dry run answers.
- **Faster attribute and column grids.** The attribute grid and the column grid now work on many rows at once, like the
  reference data grid: select a range (Shift+click, Shift+arrows, Ctrl or Cmd+click), copy it, paste from a spreadsheet (by
  column names in the first line, or by position), move rows (Alt+Up, Alt+Down, a handle), copy rows below (Ctrl+D), delete
  them (Ctrl+Delete), and flip a yes/no column on all of them with Space. The column grid gains **Add column**
  (Ctrl+Enter). Cells that do not fit are left out and counted. Each action is one change that Undo takes back.

Smaller editor fixes:

- **One click toggles a yes/no cell** in the attribute grid (Key, Req, Uniq, Idx) and the column grid (Null). Space and
  Enter still do.
- **A double-click on an entity card or a relation line** on the domain diagram opens its editor.
- **The path above the screen follows every screen**: Databases shows the database and table, Generate the pack,
  Settings the tab.
- **No "(not found)" flash** on an entity's Storage tab while its database loads.
- **Screens load ahead** (when the rail button is pointed at, and once the editor is idle), so switching screens shows no
  full-screen spinner.
- **Process diagrams** show a state's name once; the shortcut hints moved behind a **Shortcuts** button so they never run
  off the edge; a process's code generation hints no longer show two headings.
- **Explain** (Generate) finds the element by name instead of asking for its id; **generation hints** offer the
  project's packs and "every pack".
- **Ctrl+S (Cmd+S)** saves any pending edit at once and says "All changes saved" (the browser's save dialog no longer
  opens).
- **The type picker and other pop-up lists stay against their field** when something above it on the page changes size,
  such as a warning badge appearing in the editor's header. Before, the list could be left 24 pixels away.

Fixes to the bulk changes and the grids:

- **Undo works after Fix all**, and after any change that cleared an error: putting back an element that had an error
  before is no longer refused. Undo and redo send `POST /api/model/batch?restore=true`, which reports errors on the elements
  it puts back, and their duplicate names with other elements, without refusing; any other error still refuses it.
- **Undo after a bad paste** in a grid drops the open element's unsaved, refused edit first ("Discarded the unsaved change to …") and
  keeps your last saved change.
- **Add to all** on a stereotype is turned off, with the reason, when the stereotype does not apply to every selected kind.
- **Open as table** on a domain includes the domains under it, as Find and replace does.
- **An open table follows the model**: after Undo, Redo or another change it reads its rows again in place, keeping the
  pages read and the scroll; when it has edits not applied yet, it keeps them and says the model changed.
- **The table's toolbar wraps** instead of squeezing the Kind and List lists, and its first view leaves out the second
  name column.
- **Export rows…, Import rows… and Find and replace… for the whole model** are in the Domain model explorer's "…" menu and
  in Ctrl+K.
- **Export rows and Import rows start on Entity**, and lists show plain names ("Alternate keys").
- **The panel for many elements** shows plain field names, and Export rows of these says how many files it downloaded.
- **Fix all lists the elements** it will change.
- **The attribute grid's hint line** names Space and Ctrl+C/V; the column grid marks its selected rows for screen readers.

Other editor fixes:

- **The path above the screen** names Databases or Reference data when nothing is picked there, instead of the element
  picked on another screen.
- **Opening the editor's address after Generate** shows the Domain model explorer again, not the Generate sidebar.

## 0.30.0 (2026-11-28)

Edits in a large model cost much less in a host that stays running: the editor, `maquettiste watch` and the agent server
(MCP). Nothing a model produces changes: the same model gives the same findings, plan and generated files, which tests
compare against the full check on every change. Measured on a 5,000-entity model (100,000 generated files), one entity
edited:

| One edit | 0.29.0 | 0.30.0 |
|---|---:|---:|
| Memory allocated | about 2.7 GB | about 1.2 GB |
| Garbage-collection pauses | 1.2 to 1.5 s | none |
| Time to regenerate | 3.6 to 4.1 s | about 1.9 to 2.0 s |
| Memory held until the next edit | about 2.1 GB | about 1.6 GB |

- **The previous model is let go as soon as an edit is read**, instead of staying in memory while the next one is built.
- **Validation after an edit checks what the edit reaches**: the changed elements and the ones whose findings can depend on
  them. Some changes, such as to settings, scripts or custom kinds, or more than 512 files at once, still validate the
  whole model.
- **The check for out-of-date files skips by key**: a unit none of whose inputs changed is not hashed again. Generated
  files are still checked for hand edits in every unit, as before.
- **The rescan after an edit is cheaper**, and manifests and unit states stay in memory, read again only when their file
  changes on disk.
- **Building the model needs about a third less temporary memory**, and each id, pointer and path is held once in memory.
- **Previews.** The database view and the query and binding SQL previews no longer validate and build the whole model on
  every call; they share the host's model. A preview that arrives while a generation run builds the model waits for that
  run instead of building it a second time.
- **One-off commands** (`maquettiste validate` or `generate` run once) still read, check and build the whole model each
  time; they gain the smaller memory use. Reading a model is about 0.15 s slower on a cold start, the price of holding each
  id once.
- **For hosts using the engine package:** `EngineJson.Options` now carries one string converter. It reads and writes strings
  as before; a JSON schema exported from these options describes string properties as any value, and a copy given a
  `DictionaryKeyPolicy` does not apply it to string keys.

## 0.29.0 (2026-11-27)

- **The reference sample and the test fixtures use designed tables and bindings.** Each was converted once with "Create
  tables…": designed tables, a binding per entity and a relation mapping per relation, with `byConvention` set to `none`.
  The generated DDL is the same, except that a reference type's lookup table and the constraints on its code columns now
  come from the schema and table scripts, not seed.sql. The `csharp-dapper` pack no longer redeclares, in a derived
  entity's class, relation keys its base class already declares.
- **Converting to designed tables changes the generated repositories.** An entity that was mapped and is now bound gets the
  `csharp-dapper` pack's bound repository: its UPDATE leaves out read-only attributes (such as the `audited` stereotype's
  `createdAt`), and its list method's paging parameters are named `mq_skip` and `mq_take` instead of `skip` and `take`.
  Hand-written code that names the old parameters, or the old `Columns` constant, needs a small change.
- **A table per type.** A derived entity can keep its own attributes in a table of its own, joined to its base's table.
  Its binding names that table's foreign key to the base's table in `baseForeignKey` and maps only the entity's own
  attributes. The key is the foreign key's columns. Reads join the base's table, up the chain for several levels. An insert
  writes the base's row first, with the entity's type code, and the key the database makes there flows into the entity's
  own row. Updates write each table; a delete removes the entity's row first; a soft delete is the base's. Reading the base
  returns every row, and a new `exists` statement tells whether a base row has the entity's row when there is no type
  column. Entities in their own tables count among a type column's members, and a relationship with several types reads
  "shares the base's rows" from `baseForeignKey`.
- **New rules MQ4128 to MQ4136** check the foreign key, the key, the base, writes, fields, the table, the delete and the
  checks of such a binding. MQ4136 warns when the foreign key does not cascade on delete while the base deletes by key,
  since a delete through the base then fails for those subtypes. Under a base that deletes softly, every binding below it
  reads without the marked rows, whatever its own delete.
- **Templates.** A binding has `base_foreign_key` and `bases` (each with `binding`, `foreign_key` and
  `discriminator_column`); `binding_sql` takes one of the bases to render that table's insert, update or delete for the
  entity, and renders `exists`. `preview_binding_sql` and the binding SQL endpoint also return `exists` and, per level,
  the bases' statements. In the resolved model a binding has `baseForeignKey`, `key` and `bases`. The
  `csharp-dapper` pack's bound repository reads joined, inserts root first with the generated key, updates every table and
  deletes from the bottom up, in the caller's transaction or one it opens; its update is true only when every table had
  the row.
- **A relationship's own attributes on its foreign key.** A relation mapping's `attributes[].column` now works on the
  foreign-key shape too, naming columns of the table that holds the foreign key. Naming `foreignKey` makes a relationship
  with attributes a foreign key. The entity binding of that table counts the column as the relationship's (status
  `relation`).
- **An attribute in a table of its own.** A binding can keep a list attribute (one row per item) or a single value object
  (at most one row) in a child table: a `childTables` entry names the attribute, the table, the table's foreign key to the
  owner's table (`ownerForeignKey`, on its primary key or a unique key), fields whose paths start with the attribute (a list
  of single values maps the attribute itself), an integer `orderColumn` for a list, constants and columns. Each entry renders
  three statements: the rows of one owner, in order; delete the rows of one owner; insert one row. Writes replace the rows,
  after the owner's insert; a delete removes them first unless the foreign key cascades; a soft delete leaves them; a
  read-only binding reads them only. Inherited attributes work with a table per type and with one table per hierarchy. A
  copy carries the rows unless the attribute's `onCopy` is `clear` or `reset`.
- **Field paths of any depth.** A field can walk value objects nested in value objects (`attributeId.memberId.memberId`),
  and a path that ends at a nested value object or a list maps a JSON column. Map by name and "Create tables…" bindings
  follow such paths too.
- **New rules MQ4137 to MQ4144** check a child table's attribute, table and owner foreign key, the owner's columns, the
  fields, constants and order column (MQ4137 to MQ4141); two entries in one table with no constant telling their rows apart
  (MQ4142); an owner key on a unique key whose field changes without `onUpdate: cascade` (MQ4143, a warning); and a single
  value object's table that lets an owner have several rows (MQ4144, a warning). MQ4047 also covers a child table's columns.
  MQ4058 now counts the members of nested value objects; a field on a whole value object (a JSON column) stores it. A path
  that ends at a nested value object or a list must map a JSON column, and a value object is never mapped both whole and
  member by member (MQ4045).
- **Table per type and child tables.** A derived binding's `bases` carry the bases' child tables (`child_tables`, each with
  the derived entity's own merged `on_copy`), and the `csharp-dapper` pack loads, writes and deletes them with the entity.
- **Templates.** A binding has `child_tables` (each with `attribute`, `is_list`, `table`, `owner_foreign_key`, `owner`,
  `fields`, `order_column`, `constants`, `columns`, `writes` and `on_copy`), and a field has `members`, the value object
  members its path walks. `binding_sql` takes an entry to render its `select`, `insert` or `delete`. `preview_binding_sql`
  and the binding SQL endpoint return each entry's statements, labelled by its attribute. In the resolved model a binding
  has `childTables`, and a field of a nested path has `memberPath`. The `csharp-dapper` pack's bound repository loads each
  list in order and each single value object, and writes them again in the same transaction. Its delete reads the row
  through the binding's own filters first and deletes nothing, child rows included, when there is none.
- **Binding never changes storage.** None of this changes a table, its DDL, a migration snapshot or a fact.
- **"Create tables…" makes every shape.** `materialize-tables` now proposes the tables itself, only when you ask, and
  stores a hierarchy too. Name a base with every entity derived from it, and pick the shape with `hierarchy`: `one-table`
  (a type column the base's binding names), `per-concrete` (a table per concrete entity, every attribute in it) or
  `per-type` (each derived table keyed by its base's, its binding naming `baseForeignKey`). An older mapping's
  `discriminatorValue` moves into the binding. A list goes to a table of its own with a `childTables` entry, or to a JSON
  column with `listStorage: "json"`. A many-to-many relationship between entities you store gets a junction table, and its
  relation mapping names it with each end's foreign key; a one-to-many relationship's mapping names its foreign key. An
  attribute's default expression becomes the column's SQL default, and a list of a reference type gets a table of its own.
  Each parameter takes one value for all, or one per hierarchy or attribute id. The preview answers `choices` with what it
  used and the defaults, also when it refuses. The defaults keep the shape the older format gave, so storing changes no
  schema: the next run writes one migration holding only the write's `rekey` fact (its ledger rows and what it adopted), whose `adopted` list
  takes over what the pack had created outside the snapshot. On the command line: `--hierarchy` and `--list-storage`. The editor's **Create tables…** dialog asks once per
  hierarchy and once per list.
- **The migration of "Create tables…" creates what it takes over.** A lookup table or a list's table that seed.sql used to
  create, and the foreign keys or checks it put on code columns, are now made by the migration that holds the `rekey` fact,
  only where they are missing (in every dialect). A lookup table gets its rows right after it is created (inserted when
  missing), so the foreign keys added next accept the codes a table already stores. A database built from the migrations
  alone then runs the new seed.sql; one that already has them is left as it is. "Create tables…" also sets the reference
  type's seed to `apply: converge` and `delete: true` (with one seed), so seed.sql still updates its rows by code and deletes
  retired codes, as it did while the pack owned the lookup table.
- **Entity seeds through bindings.** The `sql-ddl` pack writes a bound entity's seed rows through its binding: a table per
  type writes the base's row first, with the entity's type code; each child table gets a row per list item. A relationship's
  seed between bound entities writes its junction table rows, or sets the foreign key on the rows the entity seeds wrote.

**When you update:**

- Bindings without `baseForeignKey` keep their records, statements and generated code.
- A relationship with several types between bound entities that relied on `conventions.inheritance: "tpt"` to treat a
  derived entity's rows as its base's now needs `baseForeignKey` on the derived bindings. Resolution no longer reads that
  convention for bound entities.
- A relationship with attributes whose mapping names `foreignKey` is now the foreign-key shape, where it was refused before.
- The Storage tab has a Base table section (`baseForeignKey`), a Child tables section (`childTables`), deep field paths and the
  new column statuses in the field map, and a SQL preview with the probe, the tables above and each child table; a
  relationship's Storage tab has a column for each attribute on its foreign key. The JSON tab still edits the same keys.
- A binding that maps a value object attribute whole to a JSON column no longer gets MQ4058 for its members. One whose value
  object holds nested value objects now gets MQ4058 for their members when no field maps them.
- A field `attributeId.memberId` that names a nested value object or a list, refused before (MQ4045), now maps a JSON column;
  a column of another type is MQ4045.
- `materialize-tables` no longer refuses a hierarchy or an abstract entity (MQ4055). Name the whole hierarchy instead: a part
  of one is refused, and so is a hierarchy with an entity already bound. It now also writes junction tables, child tables and
  relation mappings, where it left them out before.
- A projected column that held a reference type's codes becomes a plain column of the code's type, and its table declares the
  constraint the database has, under the pack's name: a foreign key into the type's table, or a CHECK with today's codes. The
  lookup table of a type under `lookup-table` becomes a designed table, and the type gets a binding to it, so its rows are
  written as a bound type's rows (inserted when missing; `apply: converge` with `delete: true` keeps labels and retired codes in step). After
  "Create tables…" the table owns a CHECK it declares: adding or retiring a code no longer edits it. Use a lookup table for
  codes that change. A PostgreSQL enum column needs a database type of that name; without one, the operation is refused.
- Converted entity seeds are written in the table-seed form in seed.sql: the same rows, through other statements.
- For teams whose bound entities seed today: a relationship's seed through a designed junction table is written in the
  table-seed form (inserted when missing); a relationship's seed on a foreign key now writes an `UPDATE` of the rows the
  entity seeds wrote; and the cells of value object members, to any depth, are now written.
- "Create tables…" never guesses a pack's setting: a reference type with no storage strategy, or a strategy key of the
  project's own, is refused naming the type; set `conventions.referenceStorage` (or the type's storage) to `lookup-table`,
  `check` or `native`. A relationship to an abstract base stored as a table per concrete entity is refused too.
- A rekey fact may list `adopted` objects (a table, a constraint, a column's default): the next schema diff reads them as
  already there, once. `validate --against` a baseline reads them the same way, and folding keeps them on the kept fact.
- Undo "Create tables…" before the next generation run to leave the database as it was. Once a run has recorded the change,
  undoing it is a real change: the next migration drops what the designed tables declared (lookup tables, list tables,
  constraints), and seed.sql makes the older format's objects again.
- On SQLite, the triggers earlier seed runs made for a reference column's check or foreign key stay in the database: after
  "Create tables…" seed.sql no longer manages them.
- "Create tables…" refuses, naming the attribute, a list attribute of a relationship kept in a table, a list of a reference
  type kept in a PostgreSQL enum array, and a table inside a child table: these shapes have no binding form yet.

**Projection is removed (pull request 3 of 3).**

- **Tables are no longer laid out from entities.** Every table is a designed table, and a database holds only the tables
  written for it. These keys are gone: a database's `byConvention: all|packages` and `packages`; an entity mapping's
  `entity`, `table`, `schema`, `ignore`, `inheritance` (tph, tpt, tpc) and `discriminatorValue`, and an attribute's
  `storage`, `prefix` and `ignore`; a table file's `origin`, `entity`, `attribute` and `relation` (overlays) and a column's
  `attribute`; and the relation shape `promoted` with `promotedName` and the setting `relationsWithAttributes: promoted`.
  Relation mappings stay: `relation`, `shape` (`foreign-key` or `junction`), `foreignKey`, `foreignKeyEnd`,
  `junctionTable`, `ends`, `constants` and `attributes[].column`.
- **What replaces each key.** An entity's binding names the table it reads and writes. One table for a hierarchy is the
  binding's `discriminatorColumn`. A table per type is `baseForeignKey`. A table per concrete entity is each entity
  binding its own table. A list, or a single value object, in a table of its own is `childTables`. Embedded or JSON value
  objects are binding field paths. What an overlay added (renames, native types, indexes, checks, extra columns) is now the
  designed table's own definition. A promoted relation becomes an entity of its own, with a relation to each end. For
  example, a `Billing.InvoiceLine` that links an invoice and a product is an entity with one relation to each.
- **Old files do not load.** A file that still has a removed key is error MQ4145, one per file. It names the key and what
  replaces it. No setting turns it off and it cannot be suppressed. `"byConvention": "none"` is still accepted: the editor
  keeps writing it on new databases and the formatter keeps it.
- **A database with no `byConvention` gets warning MQ4146** while some entity is not bound to that database. Before 0.29.0
  such a database laid out a table for every entity not bound to it, so a model still on an older release would lose those
  tables at the next migration. A database converted with "Create tables…" on 0.28.0 has no key either, so a new entity
  shows the warning until it has a table. It never blocks a save, and its quick fix writes `"byConvention": "none"`. It
  cannot be turned off.
- **Older baselines and snapshots.** A baseline or a model snapshot taken before 0.29.0 is read with the removed keys
  dropped. A baseline whose tables were all designed (every entity bound) still works with `validate --against` and
  `generate --against`. A baseline that laid out tables by convention (an entity mapping, an overlay, `byConvention` other
  than `none`, or no `byConvention` while some entity was not bound) is refused with MQ4145: "This baseline laid out
  tables by convention. Compare it on 0.28.0, or take a new baseline after Create tables." Read without those keys it holds
  none of those tables, so the comparison would create every one of them again. Model comparisons of snapshots
  (`compare_snapshots`) still read old snapshots. Importing an old snapshot still checks its files as they are.
- **Rules removed from the catalog:** MQ4007, MQ4012, MQ4013, MQ4014, MQ4054 and MQ4079. Their ids are not reused. MQ4004,
  MQ4009 and MQ4011 now speak only of relation mappings. A relationship stored in a junction table whose mapping names no
  designed junction table is MQ4011.
- **Template members removed from the resolved model, and what to read instead:**
  - `entity.mappings`: `entity.bindings` (per database: `source_table`, `fields`, `write` and the rest).
  - `entity.is_promoted`, `entity.promoted_from` and `relation_mapping.promoted_entity`: none. A promoted relation is now an
    entity of its own.
  - `key.sequences`: the column's `sequence` on the bound table.
  - On a table: `origin` (every table is designed or imported), `entity` and `attribute` (the entities that bind the table,
    `entity.bindings`), `is_lookup` (a reference type's binding names its table). `is_junction` stays, now derived: it is
    true when a relation mapping names the table as its junction table, and `table.relation` says which relation.
  - On a column: `attribute` and `attribute_path` (a binding's `fields` map attributes to columns; a relationship's own
    attributes on a junction table or foreign key are `relation.mappings[db].attributes`, each with its `column`),
    `is_discriminator` (the binding's `discriminator_column`), `reference_type`, `reference_binding` and `code_type` (the
    column's `bound_type`, and the attribute's type through the binding), `strategy` (the attribute's key strategy).
  - `relation_mapping.template_defined`: none.
  - `database.by_convention` and `database.packages`: none. Every database holds only the tables written for it.
  `relation.mappings` stays. The `sql-ddl` pack no longer reads an attribute's default, or a reference-type list's
  template-defined storage, from the model. A template that reads a removed member must drop that branch.
- **Database view records.** `get_database_view` and the editor's table records no longer have `origin`, `entityId`,
  `isJunction` or `isLookup`. Read `relationId` for a junction table and `boundBy` for the entities that read or write a
  table.
- **`where: { database }` now matches bound entities (a change in output).** A unit `for: each entity` or
  `each attribute` with `where: { database: <name> }` used to match only entities with an entity mapping there. It now
  matches every entity with a binding to that database, and their attributes. A pack that filters this way renders more
  files after the update: one per entity bound there.
- **Editor.** The Settings › Conventions panel "Older projects", the overlay mode of the table screens and the mock
  projection are gone. The materialize status has no `projected` flag. **Go to table** on an entity's menu now follows the
  entity's bindings: it opens the table a binding writes, or else reads. An entity's index row has a new `boundTo` list for
  this (the table each binding writes, else its source), left out when the entity has no binding.

**When you update to 0.29.0:**

- A team whose entities are all bound and whose databases say `"byConvention": "none"` changes nothing.
- Any other team, on 0.28.0: run "Create tables…" (`materialize-tables`) for every entity still projected, in each database.
  It writes designed tables, bindings and relation mappings, folds overlays in and deletes entity mappings. Take a
  snapshot. Then set `"byConvention": "none"` on each database and upgrade to 0.29.0.
- Templates that read `entity.mappings` or the other removed members must drop those branches.
- Refresh the project's copies of the `sql-ddl` and `csharp-dapper` packs. `init` keeps files that exist, so move your
  copy aside (keep any change you made to it), then run `maquettiste init --pack sql-ddl` (and `--pack csharp-dapper`), or
  copy the pack folders from the release's `packs/`. A 0.28.0 copy of `sql-ddl/_reference.scriban` fails with MQ6006 on
  `e.mappings`.
- The project's copy of the JSON schemas (`.maquettiste/.schema/v1/`) gives warning MQ1008 until you run `maquettiste
  init`, which rewrites it.
- **Known: edits of very large models.** After one edit, only the files the edit affects are rendered again, but the steps
  before rendering (reading the model folder, validation, resolve, and checking which outputs changed) still cover the whole
  model. On a model of 5,000 entities one edit takes about 3.6 s and allocates about 2.8 GB; on a few hundred entities it
  stays well under a second. Making those steps cover only what the edit changed is the next piece of work.

## 0.28.0 (2026-11-26)

- **Editor screens for subtypes in one table and for what a copy carries over.** On an entity's Storage tab, each binding of an
  entity in a hierarchy has a Type column section: a base picks the column and its code, a derived entity sees the column read only,
  from its base, sets its own code and sees the codes its reads keep. A new Copy tab edits the entity's `copy` block: a choice for
  each field and each to-one link, and for each kind of part in the tree of parts (all, one chosen by a condition or a state and
  the latest by a field, or none), with entries from a base shown as such. Before, both were edited in the JSON tab only. No change
  to the files, the API or the generated output.
- **A query's `entity` and `collections` are removed.** They were retired in 0.27.0. A query names no entity now: its
  rows have the shape of its own select list, and an entity reads a query through its binding's `source`. A select
  field's `attribute` goes too, since it only filled the query's entity. A query file that still has `entity`,
  `collections` or a field `attribute` does not load: error MQ4127 names what the file has and what to do. No setting
  turns it off.
- **Rules that only judged those keys are gone:** MQ4025, MQ4026, MQ4027, MQ4032, MQ4033, MQ4041 and MQ4116. Their ids
  are not used again, and a `validation.rules` entry that names one is ignored. MQ4028 and MQ4040 keep their other cases.
- **Templates and the editor.** A resolved query has no `entity` or `collections`, and its fields no `attribute`,
  `member`, `navigation` or `foreign_key_column`. The `query_collection_sql` helper is gone. The `csharp-dapper` pack's
  query class always returns its own `<Name>Row`. The editor's query editor loses the retired result entity line and the
  Collections tab, and the SQL preview shows one statement.
- **A column's `typeRef` is removed.** Storage never names the model: a table states its columns' physical types, and
  entities point down at storage through their bindings. A column's type of values now comes from the entity side. When
  a binding maps a column to an attribute typed by an enum, a reference type or a scalar type, that type is the column's
  **bound type**. Every binding that maps the column must agree, or it has none. A column no binding maps has only its
  physical type. Templates read `column.bound_type` (in the resolved model and the database view, `boundType`) in place
  of `column.type_ref`.
- **Binding never changes storage.** A table carries its own definition. The bound type adds no key, no CHECK and no
  facet to the table, changes no migration snapshot and records no migration fact. sql-ddl renders a table's columns
  only from what the table declares; the key or CHECK a column's `typeRef` used to get is gone. Declare a foreign key into
  the type's bound table if the database should check the codes.
- **The checks stay, on the bound type.** MQ4083 (the column's type or facets cannot hold the type's values), MQ4084 (a
  foreign key the table declares from the column does not point at the type's bound table), MQ7014 and MQ7019 (table seed
  cells, the column's default and binding constants must be codes or stored values), `reference_type_usage` and the model
  data code refactors rewrite (defaults and seed cells) all read the bound type. A table's own checks read only the
  columns' physical types, so a binding never makes one valid or invalid.
- **Value maps follow the table.** A code refactor records a value map for a column whose table declares a foreign key into
  the code column of the table that holds the type's rows, as before. A column that only a binding maps to an attribute of
  the type, with no declared key, gets no value map: its stored rows keep the old codes.
- **MQ4082 now means the removed key.** A table or stereotype file whose column still has `typeRef` fails to load with
  MQ4082, which says how to type the column instead. `materialize-tables` and `materialize-columns` write no `typeRef`
  (a scalar type's native type is written out as `nativeType`), and `materialize-entities` types each attribute by its
  column's physical type. A projected column of a reference type that `materialize-tables` stores becomes a plain column:
  the key or CHECK the pack gave it goes, so the write records a change-type that asks how values convert.

**When you update:**

- A query file with `entity`, `collections` or a field `attribute` stops validating (MQ4127). Rewrite it: give each select
  field a `name` in place of its `attribute`, and remove `entity` and `collections`. If an entity should read the rows,
  bind it to the query (its binding's `source` names the query, each field names a column). Read a record's parts through
  composition (`entity.parts`).
- A `validation.rules` entry naming one of the retired rules (MQ4025, MQ4026, MQ4027, MQ4032, MQ4033, MQ4041, MQ4116) is
  ignored. A suppression naming one is now warning MQ5019, and a suppression naming MQ4127 is error MQ5018: remove them.
- `validate --against` a baseline that still has such a query reports that the file did not load (MQ4109), as for any
  file that does not load.
- Remove `typeRef` from every table and stereotype column, then bind the column to an attribute of that type if no binding
  does yet. Validate afterwards: a column bound to an attribute of a reference type, an enum or a scalar type is now
  checked against it (MQ4083, MQ4084, MQ7014).
- Adding or changing a binding never changes DDL or migrations. A column that had `typeRef` loses the key or CHECK sql-ddl
  gave it, and the next migration drops it; declare a foreign key on the table if you want the database to keep checking
  the codes. A column that left a facet out and took it from its type now takes the conventions' default: state the
  length, precision or `nativeType` on the column if you relied on the type's.
- A table check that compared a column typed by `typeRef` with an enum member or a code no longer types (MQ3103): a check
  reads only the physical type. Compare with the stored value instead.
- A binding whose provenance recorded a column that had `typeRef` shows MQ4087 once after the update, since the column's
  shape changed. Re-sync the binding (`resync-binding`) to clear it.

## 0.27.0 (2026-11-26)

A base entity and its subtypes can share one table through their bindings, templates can read the parts of a whole
record and what a copy of it carries over, and a query's `entity` and `collections` are retired.

- **Subtypes in one table.** A base entity's binding names the type column once, with the new optional key
  `discriminatorColumn`. Every derived entity's binding to the same database then uses that column. Its type code is its
  binding's `discriminatorValue`, or its name when there is none, the same code a relation end with several types uses.
  Reading a derived entity returns its own rows and those of the entities derived from it in the same table; its updates
  and deletes find their row by key and the same codes; its insert writes its code. Reading the base returns every row of
  its hierarchy, subtypes included, and never the rows of another entity in the same table; its insert writes its own
  code. A field on the type column is read but never written. Before, such a table needed a constant on every derived
  binding.
- **Five new rules.** MQ4122: the type column is not a column of a binding's source or write table. MQ4123: a binding
  names a type column no derived entity's binding shares in the same table (a warning). MQ4124: a constant or a soft
  delete on the type column. MQ4125: two entities in one table with the same type code, or a code the column cannot hold.
  MQ4126: a derived entity in its base's table names its own type column.
- **Templates see it.** A resolved binding has `discriminator_column` (in the resolved model, `discriminatorColumn`): the
  column, the entity whose binding names it, the code the insert writes and the codes the other statements filter on. A
  column the binding accounts for this way has the status `discriminator`. A table's list of bindings (`boundBy`) shows
  each binding's type column and codes beside its constants.
- **Relation ends with several types use it.** When the targets of such an end share one table and only a type column
  tells their rows apart, a link picks each target's rows by its code, and MQ4118 no longer says the rows are not told
  apart.
- **The parts of a whole record.** Templates read `entity.parts`: an entity's composition parts at every level down, such as an
  invoice's lines and each line's discounts. Each part says its composition, its owner, the part above it and how deep it is, and per
  database the foreign key that links it to its owner. The list is in an order that is safe for foreign keys: an owner before its
  parts, and a part after the parts it points at. Take it backwards to delete. Parts whose links go round in a circle say
  `in_cycle`. A composition whose part end has several types is not listed.
- **What a copy carries over.** An entity may describe a copy of a whole record in a `copy` block: per field, `reset`, `clear` or
  `original` (the id of the record it was copied from, for a "copied from" field or link); per kind of part, `all`, `one` (chosen by
  a condition or a lifecycle state, else the latest by a field) or `none`. Links inside the copy point at the copies; links out stay
  as they were. Templates read `entity.copy`, merged through the bases, and write their own copy statements. New rules MQ3045 to
  MQ3048 check the block. See [the user guide](user-guide.md#the-parts-of-a-record-and-what-a-copy-carries-over).
- **A query's `entity` and `collections` are retired.** A database knows nothing about entities, so a query no longer
  names one. A query that names an `entity` as the shape of its rows, or fills `collections`, gets the new warning MQ4127,
  once per file. It still resolves and generates as before; removal comes in a later version. The way to write it now: the
  query declares only its own columns (a `name` on each select field), the entity reads it through its binding's `source`,
  and a record's parts come through composition (`entity.parts`), each part with its own binding. The `csharp-dapper`
  example pack and the reference sample now work this way; the pack still renders a query that names an entity. See
  "Retired: a query's entity and collections" in [the user guide](user-guide.md#the-explorers-and-screens).
- **The rule family MQ41xx is now labelled "Migrations, bindings and queries"**, since it also holds binding, mapping and
  query rules. Only the label in the rules list changes.

**When you update:**

- Nothing changes until a binding names `discriminatorColumn`. A table whose subtypes are told apart by constants keeps
  working. To move it over, put `discriminatorColumn` on the base's binding and replace each derived binding's constant on
  that column with its `discriminatorValue`.
- The resolved model's entity records gain `parts` for each entity that owns a composition. Generated output stays the
  same until a template reads the new members.
- If MQ4127 appears, rewrite the query: give each select field a `name` in place of its `attribute`, remove `entity` and
  `collections`, and bind the entity to the query (its binding's `source` names the query, each field names a column).
  Read lines and other parts through their own bindings. In the editor, **Remove** on the query's General tab does the
  first step. Until you are ready, set `"MQ4127": "off"` (or another severity) in `validation.rules`; nothing else changes
  for such a query in this version.

## 0.26.1 (2026-11-26)

Two fixes to the SQL the engine writes for an entity's binding. The file format does not change.

- **A column is never written twice.** A binding can both filter on a column with a constant and show the column as a
  field, as the billing notes do when a note also shows its `entity_type`. The insert used to name the column twice,
  once for the field and once for the constant, which PostgreSQL refuses. Now the field is read but never written: the
  insert writes the constant's value once, the update leaves the column alone, and both still find their row by it.
- **MQ4121: a query parameter that shares a field's name.** A binding that reads a query names the query's parameters
  and its fields' parameters the same way. When a parameter had a field's name, the read by key gave both one
  placeholder, so one value filled both. `validate` now reports it as an error on the binding's source.

**When you update:**

- Generated inserts and updates change only for a binding with a field on a constant's column: the column is no longer
  written twice.
- If MQ4121 appears, rename the query's parameter, for example `customerId` to `forCustomerId`, and update the code
  that passes it.

## 0.26.0 (2026-11-25)

How the editor container signs people in and which names it answers at. The engine, the file format and generated output
do not change, so the model needs no work when you update.

- **Sign-in depends only on the token.** With no `MAQUETTISTE_EDITOR_TOKEN`, nobody signs in, from any address. Docker
  Desktop on the Mac and Windows no longer shows a sign-in page. With a token set, everyone signs in, you included: the
  browser on the sign-in page, scripts with `Authorization: Bearer <token>`.
- **The editor opens at `http://localhost:<port>`.** It still answers at `maquettiste.localhost`. To run several
  repositories on one machine, give each container its own port.
- **Host names are settings.** `MAQUETTISTE_EDITOR_HOST` lists the names the editor answers at (default
  `localhost,127.0.0.1`). A name that is not local, such as a public name behind a reverse proxy, needs a token, or the
  container refuses to start. `MAQUETTISTE_TRUST_PROXY=true` lets the proxy's forwarded headers through, so saves work over
  HTTPS. Any other name gets a 404 and never reaches the editor. See
  [Host names](https://github.com/mattjcowan/maquettiste/blob/main/docker/README.md#host-names).
- **The admin app has its own name.** The host's admin app, where the assistant's AI provider is set up, moves from
  `http://localhost:<port>` to `http://maquettiste-admin.localhost:<port>` (`MAQUETTISTE_ADMIN_HOST`). The link in
  **Settings › Assistant** follows it.
- **The image runs static-site-hosting 0.10.2**, up from 0.4.0. The first start no longer stops the host to write its key
  file. An existing volume keeps working.

**When you update:**

- If you had a token set only for Docker Desktop, remove it: there is no sign-in without one.
- `MAQUETTISTE_LOCAL_PEERS` and `MAQUETTISTE_LOCAL_TRUST` are gone and ignored. Remove them from your compose file.
- If you copied the compose file from the README, you can add the three new settings from it. They are optional.

## 0.25.1 (2026-11-21)

Editor fixes. The engine, the file format and generated output do not change.

- **Custom properties whose value is an object.** A property an extension declares as an `object` used to show as
  `[object Object]`, and a keystroke in it left the element unsaveable until a reload. Now an object with declared
  properties shows one field per property, nested as deep as the schema goes. A shape the form cannot draw (a list of
  objects, `oneOf`, an object with no declared properties, or a stored value that does not match its schema) shows as JSON
  text. While that text is not valid JSON, the field says so and nothing is saved. A list of fixed choices or of true/false
  values is a comma-separated field, and a part that is not a valid value is refused the same way.
- **Reference types have Code generation and JSON tabs.** The Reference data screen shows a type's custom properties and
  its document, like the other editors.
- **Finding an element opens it.** **Go to element** in the command palette, a click on a Problems row (as a preview tab)
  and the new **Open editor** button in the inspector open the element's editor, for every kind that has one. Before, they
  only selected it. A table appears once in the palette, not twice.
- **A refused save lists only its own problems.** Notes about other elements no longer appear under the element being
  saved or in its count. When the element has no error of its own, the errors on other elements stay, so the reason for
  the refusal is always shown.
- **Table seeds and mappings point to where they are edited.** A table seed's inspector opens the table's editor on its
  Data tab, and a mapping's inspector opens its relationship's editor on the Storage tab. Table seeds are no longer listed
  under "Not in a domain": a table belongs to a schema, not a domain. You reach a table seed from the table's Data tab or
  the palette.
- **Smaller fixes.**
  - A translation finding with no element, such as an incomplete locale file, opens the Locales settings on that locale.
  - While data loads, an entity's Storage tab says "Loading…" instead of "no such column". The Databases summary shows "…"
    instead of zero counts.
  - In an editor's header, a long domain name gets the row's full width instead of being cut off.
  - Arranging a domain's canvas can no longer make a second diagram for the same domain when the model's list refreshes
    slowly.
  - The address bar follows the selection when a Problems row or the palette goes to a table.

## 0.25.0 (2026-11-11)

- **Hand-written SQL queries and named queries (WITH).** A query can now be written as SQL text, and a built query can start
  with named parts. Maquettiste still never runs SQL and never connects to your database: it states what the query reads and
  returns, and your system runs it.
  - A query written as SQL text holds your own text per dialect, with parameters written `:name`. You declare its `columns`
    (each may be null unless you say `nullable: false`) and the tables it `reads` and `writes`. A query that writes and has no
    columns returns the number of rows changed. Maquettiste reads only the placeholders, the statement's verb, which names
    appear and whether an `ORDER BY` stands outside parentheses. It never reads which tables or columns the SQL uses.
  - A built query's `with` lists named queries that the query, its nested queries and later named queries read as sources.
    An entry may repeat over itself with `recursive` (an anchor, then a repeating part joined by `union`), for trees and chains.
    Maquettiste adds no recursion limit and does not look for cycles; the user guide says how to stop one.
  - Your text is used as written: only the white space at both ends is removed, and a final `;` stays (some statements need
    one, others refuse one). Where a binding wraps the text in its own select, one final `;` and any comments after it are left out.
  - An entity's binding may read a query written as SQL text, as it reads any query that returns rows.
  - A table a query lists in `reads` or `writes` is a reference: changing it lists the query, and deleting it keeps the query
    and warns that the text may still name the table.
  - The [user guide](user-guide.md#the-explorers-and-screens) says, under "Queries written as SQL text" and "Named queries (WITH)", what the model states and what it leaves to your system.
- **In the editor.** **New query** asks whether the query is **Built from parts** or **SQL text**. A query written as SQL
  text has **SQL text**, **Parameters**, **Columns** and **Tables** tabs (with **Find in SQL**); a built query has a **Named
  queries (WITH)** tab with **Repeats** and **Repeating part**.
- **New checks.**
  - MQ4096 (warning): a parameter that no text of a query written as SQL text uses as `:name`.
  - MQ4097 (warning): a binding on SQL Server reads a text that cannot be a derived table there.
  - MQ4098 (warning): a query's text and its declarations disagree, by name and verb only.
  - MQ4099 (error): a named query that does not fit, or a repeating part that does not fit its anchor.
  - MQ3001, MQ4018, MQ4021 to MQ4024, MQ4029, MQ4040 and MQ4044 cover the new cases.
- **A team upgrades together.** An older engine refuses a file that holds `sql` or `with`. The file format version stays 1.
- **Templates: check your own pack copies.** For a query written as SQL text, `query.from` is null and each declared column's
  `expression` is null. A template branches on `query.form` (`"structured"` or `"sql"`), or tests the expression for null, before
  it reads into them. The shipped `csharp-dapper` does. If your team keeps its own copy of an older `csharp-dapper`, update it:
  the older copy stops with MQ6006 on the first query written as SQL text.
- **A project that uses none of this changes nothing.** Its files, findings and generated output stay as they were.

- **Processes linked to operations.** A process now says which operations make its moves, and an operation knows which process
  moves it makes. Maquettiste is still a modeling tool: it states the links and checks them, and your system carries them out.
  - An operation's `fires` now has a written meaning: when its work is done, your system sends those events. A resolved event
    lists the operations that fire it (`fired_by`).
  - An action may have one `call`: the operation it calls, and a value for any of its inputs. A service step may name its
    `operation`. An operation lists its callers (`called_by`, `invoked_by`). The simulator runs no call: its trace says
    "recorded, not run".
  - The [user guide](user-guide.md#operations-and-processes-what-the-model-says-and-what-it-leaves-to-you) lists what the model
    states and what it leaves to your system.
- **In the editor.** The operation screen has a **Fires** list with an **Add event** picker (a process, then its event), where
  you typed ids in JSON before. The Events tab has a **Fired by** column, and a move's side panel has a **Fired by** line. The
  Actions grid has a **Calls** column and dialog. The Invokes grid has an **Operation** column for service steps.
- **New checks.**
  - MQ3032 (warning): an operation and a process it is linked to are about different objects.
  - MQ3044 (warning): an operation fires an event whose payload its input can't supply.
  - MQ9024 (information, off until `validation.rules` gives it a severity): an event that no operation fires.
  - MQ9025 (error): a call or service step that can't be read.
  - MQ9026 (warning): a call leaves a required input ungiven.
  - MQ9020 now also refuses a library action that has a call.
- **A project that already uses `fires` may see new warnings.** MQ3032 and MQ3044 read links that were never checked before.
  Fix them, or set a different severity (or `off`) for either rule in `validation.rules`.
- **A team upgrades together.** An older engine refuses a file that holds a `call` or an invoke's `operation`. The file format
  version stays 1.
- **`csharp-dapper` output is unchanged.** It treats a call-only action as a stub, as before. `process-docs` shows the new links.
- **The chart fits the simulation panel.** Opening the simulation panel below a process chart now fits the whole chart into
  the space left above it. Closing the panel brings back the view you had before, unless you moved the chart meanwhile. Neither
  view is saved in the process diagram.

## 0.24.0 (2026-11-10)

- **A reference for the resolved model.** The resolved model is what code generation sees, and what
  `model export --resolved`, `GET /api/model/resolved` and the MCP tool `get_resolved_model` return. It now has a contract: a
  JSON Schema, `resolved-model.json`, and a page that explains every record and field, [The resolved model](resolved-model.md).
  Both are made from the engine's own types and checked against real answers, so they match the release you run.
  - Every project gets both in `.maquettiste/.schema/v1/`, beside the other schemas. The editor, `maquettiste mcp` and
    `maquettiste init` bring them up to date, so after an update your copy matches your version. Until then, `validate`
    and `generate` warn (MQ1008).
  - Both files hold the version, so they change at every release, even one that changes nothing else. If people or CI run
    different releases in one repository, the files change back and forth and the other side sees MQ1008. Keep one
    Maquettiste version per repository: the local tool manifest (`dotnet tool install --local`) pins it.
  - Every answer says which version it follows. `contract` holds the version, which until version 1 is the release (such as
    `0.24.0`); `schema` names the schema file. Before version 1 the contract is not frozen: any release may change it.
  - To get the schema: `GET /api/model/resolved/schema` (new; add `?scope=entities` for one scope's records), or the MCP
    tool `get_schema` with `resolved-model` or `resolved-model:<scope>`.
- **Changed: the resolved export file.** `model export --resolved` now writes the version too. With `--format json` the file
  is one object, `{ "contract", "schema", "items" }`, not a bare array: read the records from `items`. With
  `--format ndjson` the first line holds the version (`{"contract": ..., "schema": ...}`): skip it, and read one record per
  line after it. The plain `model export` (documents, not `--resolved`) has not changed.
- **Set up other AI tools.** `maquettiste init --agents <names>` sets up AI tools other than Claude Code. Give it names separated
  by commas, or `all`: `claude`, `codex`, `copilot`, `cursor`, `grok`, `kiro`, `junie`, `devin` and `amp`. For each tool named,
  init writes the file the tool reads to find the Maquettiste server, and a copy of the modeling skill in the folder the tool reads
  skills from. It writes nothing for a tool you do not name, and `--agents claude` writes the same files as `--agent-setup`.
  - Files that exist are merged the way `.mcp.json` is: other entries stay, and a `maquettiste` entry you wrote is kept. Codex's
    `.codex/config.toml` only gets a table added at the end, and only when nothing in it could clash.
  - `--docker <image>` works with it: every file then runs the server in the image.
  - The skill copies are the same file Maquettiste owns. `init --skill` now refreshes the copies under `.agents/skills/` and
    `.kiro/skills/` that carry Maquettiste's header, and `init --skill --check` checks them; a copy there without the header is
    your own, and init leaves it alone. `init --skill` creates the `.claude/skills/` copy only when there is no copy yet.
- **Files with comments are kept.** `init --mcp` (and `--agents`) no longer rewrites a JSON file that has comments or trailing
  commas, which a rewrite would lose: it leaves the file alone and prints the entry to add by hand. A merged file keeps its line
  endings and indent.
- **Nothing half written.** init checks every agent setup path before it writes anything. A refused path (for example a folder
  that is a link out of the repository) stops it with exit 4 and nothing written.
  - [Maquettiste over MCP](mcp.md#other-ai-tools-agents) lists the files for each tool.

## 0.23.0 (2026-11-10)

- **Revisions.** An entity may carry one optional `revisions` block. It says what revisions of that type look like and what a revise
  carries over. Until a type has the block, `revise` is only a word that rights and trigger points can name. The model does not say
  where the current revision is kept: the team's system holds it, or the block names an attribute (`boundAttribute`, **Held in**).
  - **Levels.** One to three, from the most significant. A level is `letters` (`A` to `Z`, then `AA`), `numbers` or a list of `values`,
    with optional `name`, `first`, `skip` (letters never used), `width` (zero padding) and `startEmpty`. A `separator` goes between
    two levels that hold a value (`.` unless you say otherwise). Revisions read `A`, `A.1`, `A.2`, `B`.
  - **What a revise does.** The object gets the next value at a level, or a chosen name later in the sequence. The earlier revision stays
    as it was. The new one starts thawed. The block's three lists say what it carries over, each entry with `onRevise`: `lifecycles`
    (`restart`, `keep` or a state), `attributes` (`copy`, `reset` or `clear`) and `links` (`stay`, `move` or `duplicate`). What a list
    does not name takes the fallback: lifecycles start over, values are copied, links are not said. A derived type inherits the block and
    overrides it item by item.
  - **Moves.** A transition may say `nextRevision` (a level, 1 to 3). On a move whose verb is `revise`, it is the level of the revise.
    On any other move, such as a release, it labels the next revision in place: the states, values, freezing and links stay. "May be
    revised in this state" is a right on `revise` with `states`.
  - **Scenarios.** An object may say its `revision`. A verb step that names `revise` may give `revision` as a level or a name; an
    event step may give a name. A step may expect `expect.revision`. A revise the sequence can't give is refused with the new refusal
    `revision`. A scenario follows the latest revision. A revise verb step on an object whose type has `revisions` is now accepted after
    a lifecycle's chart has ended, and starts or keeps its lifecycles as the type says.
- **New names.**
  - In the files: on an entity, `revisions` with `levels` (`name`, `format`, `values`, `first`, `skip`, `width`, `startEmpty`),
    `separator`, `boundAttribute`, `lifecycles` (`lifecycle`, `onRevise`), `attributes` (`attribute`, `onRevise`) and `links`
    (`end`, `onRevise`); on a transition, `nextRevision`; in scenarios, the object key `revision`, the step key `revision`,
    `expect.revision` and the refusal `revision`.
  - Rules: MQ8301, MQ8303, MQ8305, MQ8306, MQ8308, MQ8312 (a new family, "Revisions") and MQ9312.
  - Template members: `entity.revisions` with `levels` (`number`, `name`, `format`, `values`, `first`, `skip`, `width`, `start_empty`,
    `examples`), `separator`, `first_revision`, `bound_attribute`, `lifecycles` (`lifecycle`, `on_revise`, `state`, `from`),
    `attributes` (`attribute`, `on_revise`, `from`) and `links` (`end`, `on_revise`, `from`); `transition.next_revision`.
  - API: `revisions` on the entity document and record, `nextRevision` on the transition document and record, and `revision` (`from`,
    `to`, `level`) in a step's trace.
  - Editor: Revisions, Levels, Values (Letters, Numbers, A list), First, Skip, Width, Starts empty, Separator, Held in, Preview, When
    revised (Start over, Keep; Copied, Reset, Cleared; Stay, Move, Duplicated), Add revisions, Next revision, Revise at, Revision
    (Level, Name) and Expect revision.
  - Engine: `Revisions/RevisionSequence.cs` and `Revisions/RevisionCoverage.cs`; the refusal constant `Refusals.Revision`.
- **Editor.** The entity editor has a **Revisions** tab, with a live **Preview** of the first values. A transition has **Next revision** (**Revise at** on
  a revise move). A scenario object has **Revision**, a step has **Revision** and **Expect revision**, and quick fixes cover the new rules.
- **Pages.** `process-docs` writes a `revisions.md` page, only when some type has a block, and its index links to it. It is the example of
  reading `entity.revisions` and `transition.next_revision`. `csharp-dapper` writes no revision code. It skips its generated test of a
  scenario that revises, since the generated code does not make revisions. Both packs change only when a block exists.
- **A project that adds a block later.** Its existing revise steps start moving revisions and lifecycles, as naming `freeze` began to
  freeze. `verify_scenarios` names the steps whose outcome changes.
- **What changes for every project.** `list_validation_rules` (a new family and longer texts), `get_schema` for entities, processes and
  scenarios, the `tools/list` descriptions, the conventions resource, `get_template_context` (its member lists come from reflection) and
  the entity editor's new tab. Every unit renders again with the same bytes, since the engine version is part of each unit's key.
  `process-docs`' index now reads every entity's revisions, so editing an entity renders it again, with the same bytes. A project with no
  block keeps its files, generated bytes, findings, replays, keys and speed.
- **Upgrading.** Update the schema copies and the `maquettiste-modeling` skill your repository holds (MQ1008 until the schema copies
  refresh). An older engine refuses the new keys, so teams upgrade together. The file format version stays 1.
- **A sequence in use should stay as it is.** Maquettiste does not warn when you change one, and values the team's system holds may
  stop being values of the sequence. Levels are named by number, so reordering a type's levels changes what level 2 means for every
  move that names it.
- **What waits.** Readings in conditions (`is_latest`, `at_revision`), what a copy carries over (`onCopy`), an edit that revises by itself,
  a limit to a letters or numbers level, links on a revise in a run, steps on an earlier revision, and saves (versions inside a revision).
  Each is added later without changing a file.

## 0.22.0 (2026-11-09)

- **Relations with several types at an end, part 2.** A relation mapping can now say, per end, how the team's own tables hold each
  link. Storage stays optional: a team may keep entities and tables as separate models, and a pack can join them its own way. The
  mapping's `ends` entry names exactly one way for an end: `foreignKey` (a key to a table that holds every type's rows),
  `foreignKeys` (a key in each type's table), `types` with `{ entity, foreignKey }` items (a key per type), or `idColumn` with an
  optional `typeColumn` and `referencesColumn` (a type and an id, or an id alone). The engine adds no table, column or check.
- **Several types or any entity at both ends.** Both ends of a two-ended relation may now have several types or be any entity, up to
  any entity at both ends. An n-ary relation still keeps one entity per end. Held in a link table, each end names its own way.
  The editor's form offers the **Type** choice at both ends. The canvas draws one node with a line to each type of either end, and
  **Collapse lines** turns it into one box that lists each end's entries under its role.
- **Fixed values and attribute columns.** `constants` (`{ column, value }`) picks a relation's rows in a link table that several
  relations share. `attributes[].column` names the column of a relation attribute. Both apply to every relation mapping with a designed
  `junctionTable`, a one-type relation too. A mapping that writes neither keeps its bytes.
- **Type codes and binding fields.** An entity binding may write `discriminatorValue`, the entity's type code in that database. The
  code is that value, else the mapping's, else the entity's name. A binding field may map a link's columns as `<endId>`,
  `<endId>.type` and `<endId>.<entityId>`.
- **Rules.** MQ4117 (error: what a mapping names doesn't fit together), MQ4118 (info: what the database can't enforce, with the check
  or unique to copy), MQ4119 (warning: a type code changed since the baseline) and MQ4120 (warning: a mapping states storage and leaves
  a placed type out). MQ4115 stays info and now skips a database whose mapping stores the relation. MQ3041 no longer refuses several
  types at both ends. MQ4116 no longer applies to binding fields; it stays for query fields and query collections. The catalog texts of
  MQ3041, MQ4009, MQ4011, MQ4045, MQ4051, MQ4115 and MQ4116 change.
- **The resolved model.** A relation mapping gains `links`, `constants`, `attributes`, `left_out`, `not_stored` and `type_codes`. A join
  path gains `from_type` and `to_type`, and a join step gains `conditions`. A binding field gains `holds` and `key_of`, and a binding
  gains `discriminator_value`. The database view gains `relationStorage`, with the gaps to copy. `get_binding_drift` names the new fields.
- **Editor.** The relation's **Storage** tab has **Held in** and **Linked by**, with pickers, **Rows of this relation**, the lists
  **Left out** and **Not stored**, and **What the database can't enforce** with **Copy**. Quick fixes: "Remove the key" and "Move it to
  the end's entry" (MQ4009), "Not in this database" and "Open the Storage tab" (MQ4115, MQ4120), "Copy the check" (MQ4118) and "Keep
  the stored code" (MQ4119). A read-only binding's entity is left out of the relation's storage, with no finding.
- **Seeds and pages.** A relation's seed rows into a designed link table now write the mapping's fixed values, and each relation that
  shares the table writes its own keys, in the engine's seed rows and in `sql-ddl`'s seed script. `process-docs` pages now name a right's,
  a trigger point's and a scenario step's link ends by their navigation, else their role; they printed nothing there before ("on links
  through , "), so those pages change.
- **A project that doesn't use it is unchanged:** its files, generated bytes, findings and replays. Three things change for
  everyone: the rule catalog has new entries and longer texts, the schemas of `mapping.json`, `entity.json` and `relation.json` change, and
  the `get_template_context` member lists grow. One invalid file changes its finding: a mapping's `ends` entry with no `foreignKey` now
  reports MQ4009 instead of MQ1002. The `process-docs` fix above changes the pages it touches.
- **Upgrading.** Update the schema copies and the `maquettiste-modeling` skill your repository holds. An older engine refuses the new
  keys, so teams upgrade together.
- **Still waiting.** A link table for each pair of types, one column that points into tables spread over several types, a binding for
  links with its own statements, an engine-made check or column and the "Add to table" button. Seeds and query fields through such an end stay refused (MQ7105, MQ4116).
- **New names, from the design (section 16, part 2) and added while building, confirmed by the owner on 2026-11-09.**
  - Format: in a relation mapping's `ends` entry, `foreignKeys`, `types` (items `{ entity, foreignKey }` or `{ entity, referencesColumn }`,
    schema title "End type storage"), `idColumn`, `typeColumn` and `referencesColumn`; the mapping key `constants` (items
    `{ column, value }`); `attributes[].column` on a relation mapping; the entity binding key `discriminatorValue`; the binding field forms
    `<endId>.type` and `<endId>.<entityId>`. `typeStorage` is not in the format.
  - Field names: the field map, Map by name and the drift report name the new fields `<navigation>Type`, `<navigation>Id` and
    `<navigation><Entity>Id` (the role when the end has no navigation), such as `attachedToType`, `attachedToId` and `attachedToPartId`.
  - Rules: MQ4117, MQ4118, MQ4119 and MQ4120.
  - Template members: on a relation mapping, `links` (each with `table` and `ends`, each end with `end`, `type`, `is_holder`, `columns`,
    `referenced_table`, `referenced_columns`, `foreign_key`, `type_column`, `codes`), `constants` (`column`, `values`), `attributes`
    (`attribute`, `column`), `left_out` and `not_stored` (`end`, `entity`), `type_codes` (`entity`, `code`); `step.conditions` (`column`,
    `values`), `path.from_type`, `path.to_type`, `navigation.type_joins`, `entity_mapping.type_joins`; on a binding field `holds` and
    `key_of`; on a binding `discriminator_value`.
  - API: `RelationMappingRecord.links`, `.constants`, `.attributes`, `.leftOut`, `.notStored`, `.typeCodes`; `BindingFieldRecord.holds` and
    `.keyOf`; `EntityBindingRecord.discriminatorValue`; `DatabaseView.relationStorage` (`relationId`, `relationName`, `mappingId`, `tables`,
    `leftOut`, `notStored`, `gaps` with `endId`, `kind` and `text`). The gap `kind` is `no-foreign-key`, `shared-table`, `id-only`,
    `type-check`, `count-check`, `one-to-one-unique`, `link-unique`, `per-type-duplicates` or `rows-not-told-apart`. The index format stays `e14`.
  - Editor: Held in, The other end's table, Each type's table, A link table, A table per type, Not in this database,
    Linked by, A key, A column per type, A type and an id, An id unique across types, A key to the shared base table, As written, Refers
    to, Rows of this relation, Left out, Not stored, "Nothing is stored in this database.", What the database can't enforce, Copy, "These lists
    show when the model has no errors.", "Not saved yet: …", "Attribute columns, in the other end's table", "*name* (missing)" for a
    column the table no longer has and "(missing column)" when the name is gone too, the quick fixes "Remove the key", "Move it to the
    end's entry", "Open the Storage tab", "Copy the check" and "Keep the stored code", and "*role*: +N not shown" on a both-ends node.
  - `process-docs`: the helper `end_name`.

## 0.21.0 (2026-11-08)

- **Relations with several types at an end, part 1.** One end of a two-ended relation may now list several entities and stereotypes
  (`types`, each entry `{ entity }` or `{ stereotype }`), or say `anyEntity: true`. An end writes exactly one of `entity`, `types` or
  `anyEntity`. A Comment can be attached to a Part, an Assembly or a controlled document in one relation, with no shared base entity.
  An entity entry covers that entity and the entities derived from it. A stereotype entry covers every entity that carries it.
  `anyEntity` covers every entity. Role, cardinality, navigation and delete rule stay one per end.
- **Rules.** MQ3041 (an end with several types where it can't be: on an n-ary relation, on both ends of a relation, or `anyEntity` on a
  composition's part end), MQ3042 (a list of one entity: write `entity`, with a quick fix), MQ3043 (an entry another entry covers),
  MQ4115 (info: no database stores such a relation yet) and MQ4116 (a binding field, a query field or a query collection through such a
  relation). The catalog texts of MQ2003, MQ2020, MQ3016, MQ3116, MQ4009, MQ7105, MQ9211, MQ9305 and MQ9604 grow.
- **Guards, sign-off and scenarios.** A guard path through such an end reads what every type holds under one id. `in_state` through it
  is unknown for an object whose type the lifecycle doesn't govern. Unknown is not "no": a guard reading `in_state(...)` or
  `not in_state(...)` is false for that object, and a signature's "Needed when" treats it as needed. Scenario links and connect
  steps are checked against the end's types (MQ9305). Rights, trigger points and freezing work through such an end.
- **The resolved model.** An end gains `types`, `has_several_types`, `stereotypes`, `any_entity` and `common_base`, and a navigation
  gains `targets`. `end.entity` and `navigation.target` are null for such an end and keep their meaning for every other. The
  `typescript` sample writes the union type (`attachedTo?: Part | Assembly`).
- **Editor.** The relation form has a **Type** choice: **One entity**, **Several types** or **Any entity**. The canvas shows bundled
  lines for two types, a junction node for three or more, and a box for a stereotype or any entity. **Collapse lines** and **Expand
  lines** draw one line to a box that lists the types, and back. The choice is saved in the diagram, with the node's position.
- **Nothing is stored yet.** No database stores such a relation. Storage is part 2 (0.22.0), on the team's designed tables with
  explicit mappings. Until then seeds, query fields and binding fields through such an end are refused (MQ7105, MQ4116).
- **A project that doesn't use it is unchanged:** its files, generated bytes, findings and replays. Two things change for everyone: the
  rule catalog has new entries and longer texts, and the model index format is `e14`, so the index is read again once.
- **Upgrading.** The schema copies (`relation.json` and `diagram.json`) and the `maquettiste-modeling` skill change, so update the copies
  your repository holds. An older engine refuses the new keys, so teams upgrade together.
- **Limits.** Only one end of a two-ended relation may have several types. An n-ary relation can't have one, and a composition's part end
  can't be any entity. A stereotype's own attributes are not read through a navigation. There is no per-type cardinality, role or
  navigation, and a right or trigger point can't be narrowed to one type.
- **New names, from the design (section 16) and added while building, confirmed by the owner on 2026-11-08.** From the design: the end keys `types` and `anyEntity`
  and the end type entry `{ entity }` or `{ stereotype }` (schema title "End type"); the rules MQ3041, MQ3042, MQ3043, MQ4115 and MQ4116;
  the template members `end.types`, `end.has_several_types`, `end.stereotypes`, `end.any_entity`, `end.common_base` and
  `navigation.targets`; the API members `EndRecord.types`, `.hasSeveralTypes`, `.stereotypes`, `.anyEntity` and `.commonBase`,
  `NavigationRecord.targets` and `RelationEndSummary.entities`, `.stereotypes`, `.anyEntity` and `.covers`; the index format `e14`;
  the naming key `et:ends`, and `ec:<end id>` for the types of one end (added in the fixes); in the editor, Type, One entity, Several types, Any entity, Stereotypes, Collapse lines, Expand lines,
  "+N not shown", "through *key* (stereotype)" in an entity's related list, such as "through approvable (stereotype)", and "any entity" in a sentence. Added while building:
  - Engine: `RelationEndType`, `EndCoverage`, `RelationEnd.Types`, `.AnyEntity` and `.SingleEntity`, `REnd.OneEntity`.
  - Diagram: `collapsed`, `x` and `y` on a relation's member also hold the lines' toggle and the node's position.
  - Editor: "N entities" and "1 entity" on a stereotype's box, as the explorer counts them, "Any entity" as a box's title, "(stereotype)" after a stereotype's key, the
    tooltips "Only one end may have several types.", "An n-ary relation's ends name one entity each." and "The part end of a composition
    can't be any entity; list the types it may be.", "An end needs at least one type. Choose One entity or Any entity instead.",
    "Add a type to end N", "Remove X from the types", and the quick fixes "Use entity", "Remove the entry" and "Remove *key* (stereotype)". That last button names the stereotype's key, such as "Remove approvable (stereotype)".
  - The `typescript` sample's `nav_type` function.

## 0.20.0 (2026-11-08)

- **Richer sign-off, part 2: rounds, delegation, reminders and a password check.** An approval may now hold **several stages**. Each stage
  has a `round`: stages of one round run side by side, and rounds run one after another. Completing a round never moves the object;
  only the last round's completion does. If a signature completes a round and every later round is skipped or needs nobody, that
  signature makes the move. A stage may carry `when` (**Skip unless**): it is judged when its round starts, and a stage that is skipped
  asks nobody. A rejection clears every round. In the editor, use the Gates tab: **Add stage**, **Round**, **Skip unless**.
- **Delegation.** A signature's `delegateTo` says it may be handed to people who are one of those actors. A signer answers `delegate` and
  names the person. They are finished on that signature, and the object doesn't move. The person it went to answers **on behalf of** the
  delegator, and counts as the delegator's actor. A delegation can't be passed on or go to the delegator themselves, and a rejection ends it. The audit records `delegated`.
- **Reminders and escalation.** A signature's `remindAfter`, `escalateAfter` and `escalateTo` say when to remind and whom to tell. The model
  states them; the running system sends them. An escalation is a notice only and gives no right to sign. Simulation lists the notices a
  time step passes, and a step may expect them (`expect.notices`).
- **Sign again with a password.** A signature's `reauthenticate` asks for the person's identity to be checked again for every response
  on it. The running system does the check. Simulation takes it as done. Generated code refuses a response without it.
- **Scenarios and simulation.** A step may give the response `delegate` with `delegateTo`, and `onBehalfOf` on a later answer. The
  simulation panel shows rounds, skipped stages, delegations and due notices. New rules: MQ8203 (stages out of round order), MQ8204 (a
  malformed reminder or escalation) and MQ8205 (an escalation no later than its reminder); MQ9311 and MQ9305 grow. `route` still does
  nothing.
- **Output.** `csharp-dapper` writes the part 2 code only for a lifecycle that uses it, and `process-docs` shows rounds, delegation and
  notices in its approval tables. A gate whose signatures may be delegated gains `onBehalfOf` and `delegateTo` among its audit fields, so
  outputs that list them (such as an audit table) show the two. In the editor, a signature's **Details** hold **May be delegated to**, **Remind after**, **Escalate
  after**, **Escalate to** and **Sign again with a password**.
- **A project that uses part 1 only, or no approvals, is unchanged:** its files, generated bytes, findings, replays and keys.
- **Upgrading.** Teams upgrade together: an older engine refuses the new keys (a stage's `round` and `when`, a signature's `delegateTo`,
  `remindAfter`, `escalateAfter`, `escalateTo` and `reauthenticate`, a step's `delegateTo` and `onBehalfOf`, `expect.notices`). The schema
  copies and the `maquettiste-modeling` skill change, so update the copies your repository holds. A `csharp-dapper` team that uses part 2:
  - write the stage condition methods `<Gate><Stage>Stage` in `<Process>ApprovalConditions` (answer true when you can't tell);
  - answer `Is<Actor>` for each delegation actor, in `<Process>Handlers.cs`;
  - call `ApprovalNotices.Due` from your scheduler, send the notices, and drop repeats by their id;
  - pass `Reauthenticated` once you have checked the password.

  The pack's README has the steps.
- **New names. Settled by the design (section 14 and decisions 32 to 36), and confirmed by the owner:** a stage's `round` and `when`; a signature's `delegateTo`,
  `remindAfter`, `escalateAfter`, `escalateTo` and `reauthenticate`; a step's `delegateTo` and `onBehalfOf`; the response `delegate`;
  `expect.notices` with the kinds `remind` and `escalate`; the audit outcome `delegated` and the audit record's `onBehalfOf`; the gate
  state's `round` and `skipped`; the trace's `notices`; the rules MQ8203 to MQ8205. In `csharp-dapper`: `SignatureResponse.Delegate`,
  `ProcessEnvelope.DelegateTo`, `.OnBehalfOf` and `.Reauthenticated`, `GateOutcome.Delegated`, `Refusals.GateReauthenticate`,
  `ApprovalNotice` and `ApprovalNotices.Due`, and the stage methods `<Gate><Stage>Stage`. In the editor: Add stage, Round, Skip unless,
  May be delegated to, Remind after, Escalate after, Escalate to, Sign again with a password. Added while building:
  - Engine: `$defs/notice` in the scenario schema, `ExpectedNotice`, `NoticeKind`, `ApprovalNotice(Signature, Kind, Recipients)`, the audit
    record's `delegateTo`, `ApprovalStageState.round` and `.skipped`, `RExpectedNotice`.
  - Templates: `model.approvals_use_rounds`, `_delegation`, `_notices` and `_reauthenticate`; `signature.remind_after_ms` and `_ticks`, and
    `signature.escalate_after_ms` and `_ticks`.
  - `csharp-dapper`: `IApprovalConditions.StageNeeded`; `ApprovalProgress.Round`, `.Skipped`, `.Delegated` and `.Notices`;
    `SignatureEntry.OnBehalfOf` and `.DelegateTo`; `StageDefinition.Round` and `.When`; `SignatureDefinition.RemindAfter`,
    `.EscalateAfter` and `.EscalateTo`; `NoticeKind`; the refusal text `gate-reauthenticate`; `EventRequest.DelegateTo`, `.OnBehalfOf`
    and `.Reauthenticated`; `StepResult.Notices` and `CommandResult.Notices`; the `Is<Actor>` answers for delegation actors.
  - Editor: Details, Round N, Stage, "waits for round N", "Next notice".
- **Limits.** The model keeps no list of absent people and no standing substitutes. Generated code doesn't send notices, doesn't check a
  password and doesn't remember which notices it handed out: the host drops repeats by id. A stage's `when` in a gate policy is refused
  (MQ8202). Observers, weighted votes and "all", "any" or a share as counts are not offered. Generated code can't tell when an instance that
  was already waiting entered its state, so **Not by** and a round's start miss what was done before the gate got stages.

## 0.19.0 (2026-11-08)

- **Richer sign-off, part 1: approvals.** A gate may now hold **stages**, and a gate with stages is an **approval**. Part 1 allows one
  stage. The stage holds **named signatures**, each with its own `signers`, `required`, `requiredActors` and `allowRepeatSigner`. A signature
  may carry `when`, a condition that says whether it is needed (judged when the object enters the state and again after a rejection; when
  it can't be worked out, the signature is needed), and `notBy`, the verbs and moves whose doer may not give it (counted since the object
  entered the state, including the move that brought it there). One person gives one signature unless the gate sets
  `allowSignerAcrossSignatures`. In the editor, use the Gates tab: **Use named signatures**, **Needed when**, **Not by**.
- **Four responses.** A signer may **sign**, **reject**, **ignore** or **withdraw**. A rejection is a veto: it clears the approval and
  moves nothing, and a move on rejection is an ordinary transition whose verb is `reject`. Ignore finishes that person and leaves the
  count. Withdraw takes back one signature. Rights and trigger points on `reject`, `ignore` and `withdraw` now run at an approval. Two new
  refusals, `gate-excluded` and `gate-not-signed`, and three new audit outcomes, `rejected`, `ignored` and `withdrawn`.
- **Scenarios and simulation.** A step gives a `response` and may name the `signature`. A step may expect `signatures`, the count after
  it (MQ9311). The simulation panel shows each signature: needed, counted, required and who answered. In the engine's rule list, the new
  family "Approvals" (MQ8201, MQ8202) joins the grown MQ9101, MQ9305 and MQ9308.
- **Output.** `csharp-dapper` takes the response and the signature in its envelope, keeps each approval's progress in the snapshot and
  writes a `when` method for each conditional signature. `process-docs` shows the signatures of each approval.
- **A project whose gates use only today's fields is unchanged:** its files, generated bytes, findings, replays and keys. A gate without
  stages takes `sign` only and means what it meant.
- **Upgrading.** Teams upgrade together: an older engine refuses the new keys (`stages`, `allowSignerAcrossSignatures`, a step's
  `response` and `signature`, `expect.signatures`). The schema copies and the `maquettiste-modeling` skill change, so update the copies your
  repository holds. A `csharp-dapper` team with approvals: implement the `when` methods in `<Lifecycle>ApprovalConditions` where the build
  asks (answer true when you can't tell), and pass the envelope's `Response` and `Signature`. The pack's README has the steps.
- **New names.** Settled by the design (section 14): the gate keys `stages` and
  `allowSignerAcrossSignatures`; a stage's `signatures`; a signature's `when` and `notBy`; the part kinds `gate-stage` and
  `named-signature` and the schemas `gateStage` and `namedSignature`; a step's `response` and `signature`; `expect.signatures`; the
  audit outcomes and refusals above, and the audit record's `signature` and `stage`; the gate state's `stages`, the records `GateStage`,
  `NamedSignature`, `ApprovalStageState` and `ApprovalSignatureState`, `GateSignature.signature` and the enabled trigger's `responses`;
  the rule family "Approvals"; the site kind `Approval`, the naming key `ap:approvals`, the index members `approvals` and `signatures`,
  and the template members `model.approval_lifecycles`, `gate.uses_stages`, `gate.all_signatures`, `stage.*` and `signature.*`. In
  `csharp-dapper`: `SignatureResponse`, `ProcessEnvelope.Response` and `.Signature`, `GateDefinition.Stages` and
  `.AllowSignerAcrossSignatures`, `GateOutcome.Rejected`, `.Ignored` and `.Withdrawn`, `Refusals.GateExcluded` and `.GateNotSigned`,
  `GateAuditRecord.Signature` and `.Stage`, `SignatureEntry.Signature` and `.Stage`, `ChartDefinition.RecordsActs`,
  `<Lifecycle>ApprovalConditions`, `ApprovalCall<TContext>` and `IApprovalConditions<TContext>`. In the editor: Use named signatures,
  Back to one list of signers, Needed when, Not by, One person may give several signatures, Response, Signature, Picked by the engine and
  Ignore (abstain). Added while building:
  - Engine: `RNotBy` (kind `not-by`, with `VerbKey`), `RSignatureCount`, `NotByRecord`.
  - `csharp-dapper`: `CommandResult.Approvals`; `ApprovalProgress.Started`, `.Entered`, `.Needed`, `.Signed` and `.Ignored`;
    `ActRecord(Sequence, Signer, Verb, Transition)`; `StageDefinition(Id, Name, Signatures)`; `SignatureDefinition.When`, `.NotByVerbs`
    and `.NotByTransitions`; `EventRequest.Response` and `.Signature`; the `signer` parameter of `Statechart<TContext>.Complete`.
- **Limits.** Generated code can't tell when an instance that was already waiting entered its state, so **Not by** misses what was done
  before the gate got stages. Generated scenario tests don't record verb steps for **Not by**. Part 1 has one stage: rounds, a stage's condition, delegation, reminders, escalation and signing again with a password came in part 2 (0.20.0).

## 0.18.0 (2026-11-08)

- **Trigger points, part 2: named trigger points.** A trigger point may now be its own element, kind `trigger-point`, in
  `model/trigger-points/`. It is for types with no lifecycle (a number on create, an archive on delete) and for one rule shared by many
  types. `subjects` lists the entities and stereotypes it covers, and `exceptEntities` the entities it leaves out. It has the keys of an
  inline point, except `states`, `targets` and `transitions` (MQ8102); read a state with `in_state`. In the editor, use the **Trigger
  points** folder: **Covers**, **Except**, **Never skipped by a bulk load** (`noBypass`) and **Runs for**, the engine's list of the types it
  reaches.
- **The order.** Named points run before a lifecycle's points at each moment. Among them the farthest base comes first; at one depth,
  points that name the type come before points that come through a stereotype, then by name. A named point on a move, signature or task
  verb runs only inside the lifecycle that owns it, for a covered type, never in an orchestration and never in "What happens when" for a
  type alone. Lists of trigger points that name a verb show named points first. A type with no lifecycle gets "What happens when" too.
- **Bulk-load bypass and dry run (`csharp-dapper`).** Both are opt-in through the pack parameters `bulkLoadBypass` and `dryRun`, both off.
  A call may ask to skip optional points; it is honoured only when the team's `TriggerBypass` allows it, every skip is logged, points marked
  `noBypass` still run, and a replace is never skipped. With `bulkLoadBypass` off, `noBypass` has no effect. A dry run stops before the
  effect and records what it would have done. Simulation never bypasses anything.
- **A project that uses part 1 only, or no trigger points, is unchanged:** its files, generated bytes, findings, replays and keys.
- **Upgrading.** Teams upgrade together: an older engine refuses the `trigger-point` kind. The schema copies and the `maquettiste-modeling`
  skill change, so update the copies your repository holds. A `csharp-dapper` team with named points: write the new stubs
  (`TriggerPoints/<Package>/TriggerPoints.cs`). Turn on `bulkLoadBypass` or `dryRun` only if you want them; if you turn on the bypass, write
  `Dispatch/TriggerBypass.cs`, which refuses until you do. Where a process runs a named point that names a type derived from its subject, write `EntityOf` in `<Process>Handlers.cs`; it throws until you do. The
  pack's README has the steps.
- **New names.** Settled by the design: the kind `trigger-point`, `subjects`, `exceptEntities`, `noBypass`, `ITriggerBypass`,
  `Dispatch/TriggerBypass.cs`, `TriggerPointCall.SkipOptional` and `.DryRun`, and the template members `model.trigger_points`,
  `entity.trigger_points`, `trigger_point.no_bypass`, `trigger_point.subjects` and `trigger_point.except_entities`. Added while building,
  settled under the owner's delegation of 2026-11-08:
  - Templates: `trigger_point.package`.
  - Editor API: `GET /api/model/entities/{id}/trigger-sequence` and `GET /api/model/trigger-points/{id}/covers` (`entities`); the records
    `NamedTriggerPointRecord` and `TriggerPointSubjectRecord`; the index rows `subjects` and `subjectStereotypes`; sequence steps gain
    `subjects`, `exceptEntities` and `noBypass`. The MCP tool `get_trigger_sequence` takes `entity` without `process`.
  - `csharp-dapper`: the pack parameters `bulkLoadBypass` and `dryRun`; the per-package static partial classes `TriggerPoints`,
    `TriggerConditions` and `TriggerRecords`, with files under `TriggerPoints/<Package>/`; `ITriggerBypass.Allows` and `.Skipped`;
    `TriggerBypass` (the team's stub); `TriggerPointOutcome.Skipped` and `.Recorded`; `ChartDefinition.TypeSteps`;
    `IObjectEntity<TContext>` with `EntityOf`; `<Process>Handlers.EntityOf` (the team's stub, which throws until written).
  - Editor words: Trigger points (folder), Covers, Except, Never skipped by a bulk load (short label "Never skipped") and Runs for.
- **Limits.** Generated process code runs only the named points that cover every subject of a multi-subject process. The bypass and the
  dry run exist only in generated code with the parameters on.

## 0.17.0 (2026-11-08)

- **Trigger points, part 1.** A lifecycle may list trigger points: what runs when a verb happens to its objects. A **check** judges the
  change and refuses it with a message (`severity` `error`, the usual choice), or only warns (`warning`). An **action** runs at one moment:
  `before` the checks, to prepare values; `with-change`, in the same unit of work; or `after-commit`, once the change is saved. A
  **replace** takes the place of a built-in effect, on `delete`, `disconnect`, `copy` and `revise` only. In the editor, use the lifecycle's
  **Trigger points** tab, after **Rights**.
- **Where one applies.** Optional keys narrow it to states (`states`), states a move enters (`targets`), moves (`transitions`), types
  (`entities`), attributes (`attributes`) and links (`ends`). A `when` condition says more. A `when`, a check's condition and a set's value
  may read the values before the verb as `old.price`.
- **One fixed order for every verb.** Frozen, rights, guards, signatures, then before actions, checks, the effect (or the replace), actions
  with the change, and actions after commit. A move whose check refuses is left out, as a move whose guard is false is. A check that refuses
  an automatic move leaves it untaken, and the step before it stays accepted. A check that refuses the signature that would complete a
  gate leaves it uncounted, and it is audited as `refused`. An event that names `delete` still does its move, and a replace never stands in
  for it. What a trigger point sets is part of the verb, so rights and freezing judge the actor's own change.
- **What happens when.** The Trigger points tab has a **What happens when** view: pick a verb, and it lists what runs, in order. The MCP tool
  `get_trigger_sequence` and `maquettiste process trigger-sequence <lifecycle> --verb <key>` give the same steps, and `process-docs` writes
  them on the lifecycle's page.
- **Scenarios.** A step's `assume` takes `pass`, `warning` or `error` for a check the team writes, beside the `true` and `false` it takes
  for a guard. A step may expect `checkWarnings` and `triggerPoints` (MQ9310), and a `create` step may give `values`. The refusal `check` is
  new. **Update expectations from replay** and `record_scenario` write the refusal, `refusedBy` and `checkWarnings`, and the trigger
  points only on request (**Also record trigger points**, or `triggerPoints: true`). The simulation panel lists the trigger points that ran.
- **Until generated code can read the object (roadmap 4.6),** a trigger point's `when`, condition and sets go to the team as static methods
  that load the object themselves, as right conditions do. An action written as the team's code fills nothing in a replay, so a check that
  reads those values needs them given on the step.
- **Generated output.** `csharp-dapper` writes trigger point code only when a lifecycle has trigger points: step methods per verb, a static
  method per trigger point for the team, and a runner per type for object, link and own verbs done outside an event. It writes nothing before
  the checks pass, and hands after-commit work to the outbox. `process-docs` adds a Trigger points table and "What happens when" lists. New
  rules MQ8101 to MQ8107 and MQ9310.
- **A project that uses none of this is unchanged:** its files, generated bytes, findings, replays, tool answers and speed.
- **Upgrading.** Teams upgrade together: an older engine refuses `triggerPoints`, `old.` and the new `assume` words. The file format version
  stays 1. The schema copies and the `maquettiste-modeling` skill change, so update the copies your repository holds. A `csharp-dapper` team
  that uses trigger points: write the generated stubs (`<Process>TriggerPoints.cs` and `<Entity>Verbs.cs`, which fail the build until
  written), register `ScenarioTriggers` once in `ScenarioHost` (`TriggerPointStandIn.Current = new ScenarioTriggers();`), call `<Entity>Verbs`
  inside your own transaction for object, link and own verbs, and run a relay that passes each `TriggerPointMessage` from the outbox to
  `TriggerPointRelay.DeliverAsync`. The pack's README has the exact steps.
- **New names.** Besides the names the design lists: in `csharp-dapper`, `ChartDefinition.TriggerSteps` and
  `ChartDefinition.Id`, `TriggerPointWarning`, `TriggerPointDepth`, `StepResult.TriggerPoints`, `CommandResult.TriggerPoints`,
  `StepResult.AfterCommit`, `TriggerPointCall.InState`, `.Enters`, `.MovedBy`, `.Is` and `.Resolves` (written only when rights name actors taken from the object), `ITriggerPointSteps.Speaks` and `.Subject`,
  `TriggerPointOutcome.Ran`, `.Replaced` and `.Messages`, `TriggerPointStandIn` (`Current`, `Check`, `Records`) and `ScenarioTriggers`
  (`Assumed`, `Recorded`). In templates, `trigger_point.team_code`, `trigger_point.covers`, `trigger_point.process` and
  `verb.trigger_points`. In the CLI, `process trigger-sequence`.
- **A limit in generated code.** Generated process code doesn't ask a lifecycle that governs only a derived type of the process's subject.
  Simulation does ask it, and the derived type's own `<Entity>Verbs` runner still runs that lifecycle for a verb step.

## 0.16.0 (2026-11-07)

- **Rights, part 2: freezing.** An object or a link is frozen or not. An accepted `freeze` freezes it and an accepted `thaw` thaws it, whether
  a verb step does it or an event that names the verb. While frozen, `modify`, `connect`, `disconnect` and `delete` are refused before any
  right, and no allow lifts that. A frozen link can't be disconnected or have its attributes modified. Moves, `revise` and the other verbs are
  not stopped, and a move's sets on a frozen object apply, with a note. A right with **While frozen** (`whileFrozen`) holds only while the
  object, or its link, is frozen, so a team can stop more. A scenario's subject and its links may start frozen (**Frozen** and **Frozen links**,
  `frozen: true`). The refusal is `frozen`.
- **Rights, part 2: rights on attributes.** A right may name `attributes`, with `read` and `modify`. Each attribute is checked on its own,
  and one refused attribute refuses the step. An event or step that does not say which attributes it touches fails closed: a deny that names
  attributes holds, and an allow that names attributes grants nothing. A `read` step may name `attributes`. In **Who can do what**, a cell
  that such a right would change says Depends, and a **Frozen** switch shows the answers for a frozen object.
- **Events that name `freeze` now freeze in runs.** An event that names the `freeze` verb (allowed since 0.14.0) now freezes the subject in
  simulation and replay. Steps that then modify, connect, disconnect or delete it are refused. `verify_scenarios` names those steps in each
  scenario's `warnings` (MQ9309). Naming `freeze` is the only opt-in: there is no separate switch.
- **The `csharp-dapper` frozen state.** Generated code asks one host interface for "is it frozen", `IFrozenState`
  (`Processes/Freezing.cs`), as it asks `ICallerHoldings` for held actors. The pack writes the team's stub once, `Dispatch/FrozenState.cs`.
  It answers "not frozen" until the team writes it, so such a project keeps building, and nothing is refused for freezing until then.
  Scenario tests register `ScenarioFrozen`, so a step refused as frozen is refused by the dispatcher. The pack's README, in its freezing
  section, says more.
- **New rules.** MQ9309 (warning) for the steps above. MQ9903 now also covers attributes that not every subject holds, attributes beside
  a verb other than `read` and `modify`, and attributes beside links. MQ9305 now also covers `attributes` beside a verb other than `read`.
- **New names.** Each verify result may carry `warnings`, which holds only MQ9309 and is left out when empty. Templates gain
  `right.while_frozen`, `right.attributes`, `step.attributes`, `object.frozen` and `model.freezing.used`.
- **The upgrade.** Teams upgrade together: new files use shapes an older engine cannot read (`whileFrozen`, `attributes` and `frozen`). The file
  format version stays 1. The schema copies and the `maquettiste-modeling` skill change, so update the copies your repository holds. A project
  with neither freezing nor attribute rights is unchanged.

## 0.15.0 (2026-11-06)

- **Rights, part 1.** A lifecycle may list rights: who may do which verbs, in which states, under a condition. Each right allows or
  denies (`access`), names who it applies to (`actors`, empty for everyone), who it does not (`except`, which never grants), the
  verbs, the states, optionally the links (`ends`) and a condition. A lifecycle has a default, `rightsDefault`, `allow` or `deny`. In the
  editor, use the lifecycle's **Rights** tab, with **When nothing is said** for the default.
- **Named rights.** A rule that several lifecycles share is its own element, a **named right**, under **Rights** in the Processes
  rail. A lifecycle uses it with **Use a named right…** and says in which states.
- **How rights combine.** Each lifecycle answers on its own: its denies, then its allows, then its default. Any "no" wins. An
  event's actors, a human task's actors and a gate's signers already count as rights of their own lifecycle, so a model that states no
  rights answers as before.
- **Who can do what.** The Rights tab has a **Who can do what** view: one state at a time, actors against verbs, each cell
  Allowed, Denied or Depends, with what decides it. The MCP tool `get_rights` and `maquettiste process rights` give the same rows.
- **Verb steps and refusal reasons in scenarios.** A step may do a verb to the object (`verb`, with `values`, `end` and `object`).
  A refused step names why (`refusal`: `right` and `default` are new) and what refused it (`refusedBy`). The simulation panel has a
  **Do…** menu. New rules MQ9901 to MQ9906 and MQ9308. Expressions gain a right's condition as a site, which reads `current_actor()`,
  `in_state` and `now()`.
- **Generated output.** `csharp-dapper` writes the rights check only when a lifecycle states rights or a default. Teams that use
  it with rights write their `CallerHoldings` stub (`Dispatch/CallerHoldings.cs`), which says what actors the caller holds, and write the
  `RightConditions` methods and the `StatesIn<Lifecycle>` methods the build asks for. Teams that also use the generated scenario tests
  register `ScenarioHoldings` in their `ScenarioHost`, by passing `new ScenarioHoldings()` as each command handler's last argument (or as the
  container's `ICallerHoldings`). The pack's README has the steps. `process-docs` adds a rights page and a "Who can do what" table.
- **New names.** `process-right` is the part kind of a right in a lifecycle. `get_rights` rows gain `entity`, for a row that differs by
  entity, and `dependsOn`, the other lifecycles that may also refuse. Templates gain `step.trace.object_actors`, the actors taken from the
  object that a step's participant satisfied.
- **Teams upgrade together.** New files use shapes an older engine cannot read: a `right` file, and `rights`, `rightsDefault`,
  and the new step keys. The file format version stays 1. A project that uses none of this keeps its files, output, findings and tool
  answers.
- **The schema copies and the modeling skill change.** Update the copies of the schemas and the `maquettiste-modeling` skill
  that your repository holds.

## 0.14.0 (2026-11-06)

- **Actors: more types, membership, and actors taken from the object.** An actor may now be a group, an organization, or
  Automatic (the system itself, at most one per project). Any role, group or organization may have members, and a list that
  names it also accepts its members, at any depth. In the editor, use **Member of** and **Add members…**. The Processes
  explorer gains Groups, Organizations, Automatic and From the object folders.
- **Actors taken from the object.** An actor may be the object's owner, the actor a field names, or the members of a role
  within a context such as the item's project. A lifecycle's subject has an optional **Owner** picker.
- **Scenario participants.** A scenario lists its participants, each standing for an actor and holding roles, in a context if
  you like. A step names its participant, and the engine works out the actor it acts as. The simulation panel has a
  participant picker, and `simulate_process` and `record_scenario` take `participants`.
- **A stereotype as a set of types.** A lifecycle's subject may name a stereotype, such as every `approvable` type. It covers
  each entity that carries it. An entry that names the entity wins. Guards, owner fields, actors taken from the object and
  scenario values may read a stereotype's attributes. New rule MQ9211. `sync-enum` and `sync-codes` take `stereotype`.
- **Verbs.** Events, moves with no event and operations may name a verb. There are 27 built-in verbs in five groups, each with one
  fixed meaning. A project may hide built-ins and add its own in Settings › Verbs. `rename-verb` and `remove-verb` follow every
  use. New rules MQ9701 to MQ9707. `csharp-dapper` writes a `Verb` enum, and `process-docs` a Verb column and a page of verbs.
- **Setting the object's data, and reading another lifecycle's state.** An action may list sets: an attribute of the object and a
  value in the expression language. Expressions gain `current_actor()`, the identity of whoever acts, and `in_state(object, state, …)`,
  which asks whether an object is in a state of any lifecycle. A scenario object may list its `states`, and a step may expect the
  `values` it changed. Simulation, replay, `csharp-dapper` (a `Record<Action>` hook beside the action's stub) and `process-docs`
  follow. New rules MQ9801 to MQ9803, MQ3116 and MQ9307.
- **New rules MQ9601 to MQ9606**, and MQ9102, MQ9105, MQ9106, MQ9301 and MQ9305 now follow membership and participants.
- **Generated output.** `csharp-dapper` adds the new actor types only when a model uses them, and checks membership when the
  model has memberships. Actors taken from the object go through a resolver the host supplies. `process-docs` lists members,
  participants and Automatic.
- **Teams upgrade together.** New files use shapes an older engine cannot read: the new actor types, `memberOf`,
  `relative`, a subject's `owner` and participants. The file format version stays 1. A project that uses none of this
  keeps its files, output, findings and tool answers.
- **The schema copies and the modeling skill change.** Update the copies of the schemas and the `maquettiste-modeling` skill
  that your repository holds.

## 0.13.2 (2026-11-06)

- **`sql-ddl` no longer writes `bigint` on Oracle.** Oracle has no such type. The lifecycle history table's `sequence` column,
  the optional `state_code` column and a reference type's 64-bit integer codes now use `NUMBER(19)` there. Other databases
  are unchanged.
- **"Acts in N processes" is right as soon as a process is saved.** The saved process's row in the editor's index now lists
  its actors at once, instead of reading low until the index refreshed.

## 0.13.1 (2026-11-06)

- **Fewer warnings for states without a code (MQ9210).** An enum binding no longer asks for codes, since the member is the
  stored value. Under a reference-type or plain binding there is one warning per binding that names the states without a
  code, such as "3 states of process 'Fulfil' have no code, which binding 'Order.status' needs: CreditReview, Fulfilment,
  OnHold; give each a code, or run Sync codes." It sits at the binding, still has the **Sync codes** fix, and can still be
  turned off.
- **The Processes explorer groups by use.** In each domain, processes sit in **Lifecycles**, **Orchestrations** and
  **Libraries** folders, and a lifecycle's row names the entities it governs. Under a process come States, Events, Guards
  and actions, Gates and Scenarios, failed ones first. Actors sit in **People**, **Roles** and **Systems** folders, and a
  row says "acts in N processes". In the Domain model, an entity has a **Lifecycles** folder. Search, the selection that
  follows you, favorites and Problems reveal a process or an actor in the Processes explorer. The editor no longer turns a
  library into an orchestration. See [The Processes explorer](user-guide.md#the-processes-explorer).
- **Each finding is shown once.** An element's editor shows one line under its title, such as "1 error · 5 warnings", which
  opens Problems for that element. The inspector shows only the findings of what is selected, warnings always look like
  warnings, and Problems groups a finding on a state or a subject under its process.
- **Clearer lifecycle screens.**
  - **The new-process dialog** says what happens to the entity's current lifecycle before you create one, and never offers
    an attribute that would clash.
  - **A lifecycle with several subjects** lists each with its attribute.
  - **The simulation panel** shows its cast, with attribute names and values, whenever a run has objects.
  - **The States grid** keeps the Name column in view while scrolling.
  - **The Scenarios tab** lists failed scenarios first.
  - **The Sync codes dialog** says plainly where each code comes from, and why none can be proposed when that's the case.
- **The model index lists a process's actors.** A process's index row gains an optional `actors` field: the ids of the actors
  it names, sorted, and left out when there are none. A project whose processes name no actors gets the same rows.
- **The index is read in full once after upgrading.** Its format changes, so each project rebuilds its index on first open.
  That is a one-time cost.
- **No change to model files.** Nothing is rewritten, and generated output is the same.

## 0.13.0 (2026-11-06)

- **State codes, and lifecycles over several entities.** A state may carry a `code`, a string or a whole number that is its
  stable stored value, unique in the lifecycle. A lifecycle lists what it governs in `subjects`, so one lifecycle can cover
  several entities and an entity can follow several lifecycles. Each subject may bind the attribute that holds its state: an
  enum, a reference type or a plain string or integer. A code under a reference binding is a use of the type's row, so renames
  and merges follow it. The batch operations `sync-codes` (proposes codes and binds them) and `use-subjects` (converts the old
  form) are new, and `sync-enum` takes an optional `entity`. The editor gains a Code column and a **Sync codes** fix. New rules are
  MQ9206 to MQ9210. [Lifecycle subjects and state codes](user-guide.md#lifecycle-subjects-and-state-codes) has the details.
  A project that uses none of this keeps its files and its output.
- **Scenario objects, and guards that read the object.** A scenario may name its objects: `objects`, its cast, each with an
  entity, values by attribute and links by relation end, and `subject`, the object its process runs for. A guard `condition`
  may read `subject.<attribute>` and to-one navigations. A value not given reads as the default, then null, and only true
  passes. `simulate_process`, `record_scenario` and the CLI take `objects` and `subject`, and the simulation panel shows a
  loaded scenario's cast. A bad object value is MQ9305 in replay. `csharp-dapper` leaves such a guard as a partial method for a
  person to write. [Scenario objects](user-guide.md#lifecycle-subjects-and-state-codes) has the details. A project that
  uses neither keeps its files and its output.
- **New lifecycles are written as `subjects`, which an older engine can't read.** A team must upgrade together. Until then a
  teammate on an older engine can't open a lifecycle created on the new one.
- **The one-subject form is deprecated.** `subject` and `boundAttribute` on a process still work, and warn with MQ9209. You can
  turn that warning off. Nothing converts a file unasked: use the quick fix or `use-subjects`.
- **The schema copies change,** so `validate` warns MQ1008 until `maquettiste init` or the editor refreshes them.
- **The modeling skill changes.** `maquettiste init --skill` refreshes it.
- **`csharp-dapper` writes the codes.** A constant per coded state and, when the codes form a map, `ToCode`, `FromCode` and every
  move as (from code, to code, trigger, event). A lifecycle with several subjects gets `To<Entity>Status` per enum binding.
  `process-docs` lists subjects, bindings and codes.
- **`sql-ddl` has two new parameters, both off.** `lifecycleColumns` adds the subject and the current code to the lifecycle
  tables. `lifecycleChecks` reconciles a check on a plain status column in every dialect.
- **If you turn on `lifecycleColumns` for tables you already have,** add the columns by hand. A parameter never changes a table
  that exists. The three columns are `subject_type`, `subject_id` and `state_code`, all nullable. For example, in PostgreSQL:
  `ALTER TABLE order_flow_instances ADD COLUMN subject_type text NULL, ADD COLUMN subject_id text NULL, ADD COLUMN state_code text NULL;`
  Use `bigint` for `state_code` when the codes are whole numbers. The pack README lists the types for each dialect.

## 0.12.2 (2026-11-05)

- **Shared guards, actions and gates.** A process with `use: library` holds guards, actions and gates once, and any process names
  them by id: `transition.guard`, `transition.actions`, `state.entry` and `state.exit` as before, and the new
  `transition.gatePolicy` in place of an inline gate. A library's expression reads the using process's context and event, and
  signatures still count per transition. Nothing in a library runs (MQ9020 to MQ9022). `each process` still lists only processes
  that run; a pack that writes shared code reads `model.process_libraries`, and `process.guards`, `process.actions` and
  `process.gates` also list the library members that process names. `gate.transition` is null for a library's gate, and `gate.used_by`
  lists its transitions. `import_process` over a process that uses a library's members is refused, since it would drop those links. The
  editor edits a library through the JSON view, and its simulation panel cannot yet sign a gate policy or assume a library's stub guard. The schema copies change, so `validate` warns MQ1008 until
  `maquettiste init` or the editor refreshes them. A process with no `states` is now MQ9020 rather than a schema error.
- **Custom properties on more parts of the model.** An extension or a stereotype can now apply to `guard`, `action`, `invoke`,
  `gate`, `check` and `constraint`, so a team can state its own facts there, or link them to another element with `x-ref`.
  `referenced_by`, `get_references`, deletes and templates see them. Guards, actions, invokes and gates also take
  `stereotypes`. Properties on a check never change its SQL or a migration. A schema with no `appliesTo.kinds` still leaves
  these five alone (`constraint` it already reached): one reaches them only by naming them or through a stereotype they carry, so
  its `required` starts to bind nothing new. A process or table that uses none of this writes the same file and generates the same
  output. The schema copies change, so `validate` warns MQ1008 until `maquettiste init` or the editor refreshes them.
- **A guide for requirements as a kind of your own.** [Requirements as a kind of your own](guides/requirements-as-your-own-kind.md)
  keeps statements of what a system must do in the model, links them to what meets them and what proves them, reports the
  gaps and writes the evidence with a pack, using only what every project already has.
- **Declared rules can leave retired links out.** `references` and `referencedBy` take `excludeRetired`: a linked object
  that is retired, or sits in a retired element, does not count, so a retired process no longer hides a gap. Without it a
  rule counts them as before.
- **Create or update by name in a batch.** `{ "op": "upsert", "id": "@custom:policy.keeps_lines", "element": { ... } }`
  creates the element when the name is new and replaces its document when it exists, with no hash to read first, so a script
  that refreshes elements from another source sends one batch on every run. A run that changes nothing writes nothing. The
  name must be one the element will have, and an upsert never moves an element or takes over another one. An element that
  exists must send the ids of the parts it keeps, and seeds are left out. The [agent guide](mcp.md#batches-by-name) has the
  details.
- **Declared rules can target one custom kind.** A rule's `select` takes `{ "kind": "custom:policy" }`, as `each
  custom:<type>` and `get_elements` do; `custom` still judges every custom element. A type no kind file declares is
  MQ5016. The schema copies change, so `validate` warns MQ1008 until `maquettiste init` or the editor refreshes them.
- **What links to an element, in templates.** `referenced_by <element or id> ["<field>"]` lists what links to an element
  or a part, a row per holder and field: `id`, `kind`, `field`, `status` (the holder's own), `from` (the holder) and
  `owner` (the element whose file holds it); `from` and `owner` are null when templates have no object for it. So a page
  per custom element can list what meets it, and its unit renders again when a link comes or goes or a holder changes.
  Before upgrading: a pack helper registered under the name `referenced_by` is now MQ6013, so rename it.

## 0.12.1 (2026-11-04)

- **Overlay checks read the entity's attributes.** A check in the expression language on the overlay of an entity's
  table names the entity's attributes and value object members by attribute name, as an entity check does
  (`issuedOn <= dueOn`), and the DDL names the columns the table gives them, so a change of naming convention never
  touches the check. An overlay entry of an attribute's column, which often has no name, now prints as the attribute
  rather than as `""`; it has the type the entry gives the column, and text may still write the entry's own name. A
  column of the overlay's own that has an attribute's name is MQ3102 at a check that reads either. An attribute the
  table does not store, because the mapping ignores it or does not store it, or a value object member stored as JSON,
  is MQ4008 at the check, and the DDL leaves the check out. `materialize-tables` turns a check on attributes into one
  on the new table's columns, and refuses while a check reads a member the table does not store. It also converts a
  check held as text into a tree first; text that does not parse or type is refused under the rule it breaks (such as
  MQ3101 or MQ3103) and nothing is written. The [user guide](user-guide.md#where-expressions-go) has the details.

## 0.12.0 (2026-11-04)

- **Library packs.** A pack can list other packs in `uses`, each with a version range: its templates include their
  partials by a prefixed name (`{{ include "naming:partials/header.scriban" }}`) and call their helpers through a
  namespace named after the pack (`{{ naming.class_name entity }}`), and its scripts reach them with
  `maquettiste.use("naming")`. A pack without units is a library; `maquettiste pack new <name> --library` and `new_pack`
  with `library` write one. `uses` in `maquettiste.json` gives the project's rule scripts the same reach. Changing a
  library's version, scripts or parameters renders again the units that use it and runs cached rules again. Pack
  lists and reads show `uses` and `usedBy`, the template context lists the namespaces a unit sees, renames rewrite
  `uses` entries and list the files that still name the old pack, and deleting a used pack or a partial another pack
  includes is refused. New rules MQ6042 to MQ6046. The
  [user guide](user-guide.md#library-packs-share-partials-and-helpers) and the new
  [Share and test packs](guides/share-and-test-packs.md) guide have the details.
- **Tests for packs.** A pack can carry its own tests in a `tests/` folder, which generation never reads. A folder
  there is a case: a small project and `expected/`, the files the pack must write for it, compared byte for byte; a
  `case.json` can reuse another case's model with other parameters. `tests/*.test.js` files test the pack's helpers
  with an assert API. `maquettiste pack test [<pack>...]` (`--case`, `--update`, `--format json`) and the MCP tool
  `test_pack` run them in temporary projects and leave the project untouched; `--update` rewrites `expected/`. New
  rules MQ6051 to MQ6053. `pack new` starts a pack with an example case and a helper test, and a library with a helper
  test; the embedded starters and copies of a project's pack leave `tests/` out. Each shipped pack (`sql-ddl`,
  `csharp-dapper`, `process-docs`, `seed-data`) holds a small `billing-small` case and tests of its helpers. The
  [user guide](user-guide.md#test-a-pack) and the [Share and test packs](guides/share-and-test-packs.md) guide have the
  details.
- **Unit state format 5.** The unit state format moves to version 5, so the first generate after upgrading re-renders
  every unit once.
- **Stereotypes that contribute structure.** A stereotype that applies to tables can carry `columns`, a `primaryKey`,
  `uniques`, `foreignKeys`, `checks` and `indexes`, and every table that carries it inherits them, designed, imported or
  synthesized. An inherited member's id is `<tableKey>.<memberId>`, which seeds, keys, indexes, binding fields and
  queries use like any id. Constraint names come from the naming conventions per table. A member foreign key's target
  is a fixed table or a table each carrier names in a stereotype parameter. A synthesized table that stores a
  stereotype's attributes skips its members, so `audited` keeps serving entities through its attributes. sql-ddl renders
  inherited members as it renders own ones, with no template change. The
  [user guide](user-guide.md#stereotypes-that-contribute-structure) has the details.
- **Default stereotypes.** A database schema entry and a package can list `defaultStereotypes`, applied to every
  element they hold in one line: `{ "name": "billing", "defaultStereotypes": ["audited"] }` gives `audited` to every
  table of schema billing. A default skips the kinds it does not apply to. An element drops a default with
  `excludeStereotypes`. Group, requires and conflict rules judge defaults with the element's own stereotypes, and
  templates read where each stereotype came from in `stereotypes[].source` (`own`, `implied`, `schema-default`,
  `package-default`); `has_stereotype` and `where: { stereotypes: [...] }` see defaults.
- **Exceptions per table.** `excludes` drops inherited members by id, and `redefines` changes a few facets of one
  member (nullable, defaults, comment, collation; a key's columns or name; an index's predicate, method or storage) and
  keeps its id, so the table goes on following the stereotype for everything else.
- **Fold into a stereotype.** The batch operation `fold-into-stereotype` (MCP `apply_batch`, `maquettiste model
  apply`) makes tables that already hold a stereotype's columns, keys and indexes inherit them instead: the own copies
  leave the table files, every reference moves to the keyed ids, differences become `redefines` (with `redefine`) and
  missing members `excludes` (with `excludeMissing`). The write records one `rekey` per database, which now also lists
  the index, unique, foreign-key and check ids it moved, and the next migration holds no statement for it. The [schema
  changes guide](guides/schema-changes.md#fold-columns-into-a-stereotype) explains it.
- Migration facts follow members: renaming a stereotype's column records one complete `rename` for each table that
  carries it and changes no table file; removing one records a `drop` per table. `materialize-tables` keeps inherited
  members inherited and moves the overlay's `redefines`, `excludes` and `excludeStereotypes` into the designed table.
- MCP `get_database_view` and `get_resolved_model` give every inherited column, key, foreign key and index a
  `memberOrigin` (null for own members), and a synthesized table without an overlay now lists the stereotypes defaults
  give it. `get_references` on a stereotype member lists every table and file that names a copy of it, and deleting a
  stereotype lists its member links in the delete plan.
- New rules check members (MQ2024, MQ2025 for a key, index or check naming a column the stereotype lacks, MQ2026 for a
  member foreign key's target), `redefines` (MQ2027, and the warning MQ4078 for a facet equal to the inherited one),
  `excludes` (MQ2028), `excludeStereotypes` (MQ2029, and the warning MQ2030 when it excludes nothing), default lists
  (MQ2031), two primary keys on one table (MQ4076), a refused fold (MQ4077) and a NOT NULL inherited column that rows
  written through an entity cannot fill (MQ4079). MQ2013 now names the schema or package that gives a clashing default.
  MQ4003 also reports a duplicate column name in a synthesized table, MQ4008 suggests the keyed id where a bare member
  id is written, MQ2011 refuses a bare member id under `of: "$element"`, and MQ4106 takes the constraint entries of a
  `rekey`.
- Objects that belong to a package now depend on every package of its chain, so a package that gains a default list
  renders its members' units again. Unit state was already invalidated by the engine version; no output changes.
- **Columns typed by reference types, enums and scalar types.** A table column's `typeRef` names the type whose values
  it holds, beside its `type`, which stays the physical keyword: `"type": "string", "typeRef": { "ref": "<id>" }`.
  Designed, imported, extra and stereotype columns take it. A facet the column leaves out comes from the type, and a
  column typed by a reference type gets what an attribute of that type gets: sql-ddl points it at the bound table or
  the lookup table, or gives it a CHECK (on PostgreSQL a `native` type is a CHECK here), unless the table declares that
  foreign key itself. csharp-dapper reads such a column into a query row as the enum, or as the code's type with a
  summary naming the reference type. `reference_type_usage` lists the columns beside the attributes, templates read
  `column.type_ref`, and `materialize-tables` and `materialize-columns` keep the logical type on the columns they
  write. Typing a column by a type stored as a lookup table, a CHECK, a native type or a bound table records a
  `change-type` that asks how values that are not codes convert. The [reference data
  guide](guides/reference-data-and-seeds.md#11-codes-in-a-column-of-your-own-table) walks through it.
- **Sensitive columns.** A column's `sensitive` (`pii` or `secret`) is said once, on the column or on the attribute a
  binding maps to it, and both sides show it: `attribute.sensitive` and `column.sensitive` now give the borrowed value
  when there is no own one. A column's own `secret` also checks its literal default for credentials (MQ3017).
- New rules check where `typeRef` may sit (MQ4082), that the column can hold the type's values (MQ4083), that a
  declared foreign key from a typed column points at the type's bound table (MQ4084), that the two sides state one
  sensitivity (MQ4085, a warning), and that seed cells, defaults and binding constants written into a typed column are
  its codes (MQ7014).
- **Bindings that record their provenance and drift.** A binding to a designed or imported table now records its
  `provenance`: two short hashes per column, one of the name and one of the type, never a copy of the table and never a
  date. Every materialize operation writes it, and so do the new batch operations `map-by-name` (unmapped attributes to
  free columns of the same name, ignoring case and separators) and `resync-binding`. When the table changes,
  `maquettiste binding drift` and the MCP tool `get_binding_drift` list per binding the columns added, renamed, retyped
  and removed since, from files only; `--check` exits 2 on drift. MQ4087 (a mapped column renamed or retyped) and MQ4088
  (provenance that does not describe the source) join MQ4047, which is unchanged, and all three take the severity
  `validation.rules` gives them. `maquettiste binding resync` (or `resync-binding` through `apply_batch` and
  `preview_materialize`) catches up in one batch: an attribute whose name followed its column takes the new name and
  keeps its id (`--keep-names` keeps every name), a retyped column retypes its attribute unless its type still fits,
  added columns get attributes, and removed columns lose their fields; a refused operation is MQ4089.
  `materialize-entities` and `materialize-attributes` type an attribute by its column's `typeRef`, and a foreign key
  into a reference type's bound table makes no relation. An attribute with no description of its own shows its bound
  column's comment, named by `descriptionColumn` in the resolved model, so when billing's `notes.body` column carries a
  comment, `InvoiceNote.body` is documented with it in generated code. The [bind entities
  guide](guides/bind-entities.md#7-keep-a-binding-in-step-with-its-table) walks through it.
- **Seeds by natural key.** A table seed can list a foreign key of its table in `columns`, in place of the key's own
  columns, and give in each cell the referenced row's natural key: `"ada@example.com"`, or `["ACME", "EU"]` for a key of
  several columns. The engine fills the foreign key's columns with the referenced row's values, so no seed file has to
  repeat a surrogate id. Where the database fills the referenced value, sql-ddl writes a lookup on PostgreSQL,
  `(SELECT id FROM sales.customers WHERE email = 'ada@example.com')`, and inserts rows that look up rows of their own
  table by level; other dialects get `NULL` with a TODO comment (MQ4056), and seed-data lists such cells under
  `unresolved`. Templates read `seed_column.foreign_key` and `data_row.refs`. A natural-key cell is data, not a link:
  deleting the referenced row is not refused, and validation reports the cell (MQ7111).
- **Stable ids.** A `uuid` column the database does not fill can say `"stableId": true`, on a table file or a
  stereotype. Every row the table receives (table seed rows, a bound reference type's rows, entity rows through a
  binding) then gets a UUID version 5 derived from the table's id and the row key, which PostgreSQL's
  `uuid_generate_v5` and most UUID libraries compute the same way, so ids survive rebuilds and agree across
  environments. Templates read `column.stable_id`, and the new helper `stable_id <table> <key>` gives the id of a key;
  `stable_id` is now a reserved helper name (MQ6013). Changing `stableId` or a seed's row key changes the ids of rows
  already in databases.
- **Rows computed by a script.** A seed can take its rows from `rowsFrom: { "script": "seeds/<name>.js" }`, a file
  under `extensions/seeds/` that calls `maquettiste.rows((model, seed) => [...])` once and reads the model as a script
  rule does. Row ids are derived from the seed and the row key, so they are the same on every run. The script runs only
  when something reads its rows, its result is kept until the script, the seed or something it read changes, and a unit
  that read the rows renders again exactly then. The extension file tools write rows scripts (kind `seed-rows`) and load
  them without running them.
- **Seed preview.** `maquettiste seed preview <seed>` and the MCP and assistant tool `preview_seed_rows` (73 MCP tools
  now) give one seed's rows, as written or scripted, or with `--database` (`database`) as that database receives them:
  stable ids, the values natural keys find, and each foreign-key entry's ref. Only the scripts of that seed and of the
  seeds it names run. `seed export` and `export_seed_csv` head a foreign-key column with the foreign key's name and
  write a composite key as JSON array text, and export a scripted seed's rows; `seed import` and `import_seed_csv`
  refuse a scripted seed. The [reference data
  guide](guides/reference-data-and-seeds.md#12-name-a-referenced-row-by-its-natural-key) walks through all three.
- New rules MQ7124 (a stable id on a column that is not a `uuid` or that the database fills), MQ7125 (a row key that
  cannot derive the stable id), MQ7126 (a misplaced foreign-key entry), MQ7127 (a rows script that fails) and MQ7128 (a
  scripted row without a row key). MQ7107, MQ7108, MQ7109, MQ7111, MQ7116, MQ5005 and MQ4056 cover foreign-key entries,
  stable id columns and rows scripts too.
- **Rename, retire and merge codes.** Four batch operations change reference data that databases store:
  `rename-code` gives a row a new code, `retire-code` removes a row and moves its uses to another code,
  `merge-reference-types` moves every use of one type to another (mapping codes with `codes`, moving the rows the
  target lacks with their ids and translations) and `rename-reference-type` renames a type. Each goes through MCP
  `apply_batch`, `maquettiste model apply` and the editor's batch endpoint, and a dry run lists what it rewrites
  (`usage`: uses, rows moved and removed, translations removed) and the facts it would record. A merged type's seeds
  whose rows all matched or mapped go with the type. The [reference data
  guide](guides/reference-data-and-seeds.md#15-rename-retire-or-merge-codes) walks through all four on billing's
  invented `PaymentTerm`.
- **Former codes.** A refactor keeps the old code on the type, `formerCodes: [{ "code": "net30", "replacedBy": "<row
  id>" }]`, so a seed import skips a row that names it, `names-to-ids` turns it into the replacing row's id,
  `get_references` on a row lists the former codes that point at it, and templates read
  `reference_type.former_codes`. csharp-dapper writes an `[Obsolete]` field per former code that holds the replacing
  row. A code never comes back: renaming to a live or former code is refused.
- **The value map is recorded and applied.** Each refactor records one `value-map` fact per database that stores the
  type's codes, naming the columns and the template-defined collections that hold them (`collections`, new), the
  merged-away type (`fromReferenceType`, new) and the type's names and plural names (`pluralName`, new in a fact's
  states). On PostgreSQL sql-ddl's migration maps the stored codes before its schema statements: it renames the lookup
  table or enum type of a renamed type, makes the target's rows exist, renames enum values in place where it can,
  maps each column and collection between a drop and a re-add of its foreign key or CHECK, and adds the ledger row; the
  step can run twice. A mapped value an enum type lacks stops the migration with the codes named, since PostgreSQL
  cannot use an enum value in the transaction that adds it. Other dialects get a TODO line. A column whose reference
  type changes without a value map gets its foreign key or CHECK rebuilt (and an enum column its new enum type) on
  PostgreSQL instead of a TODO line. The [schema changes guide](guides/schema-changes.md#codes-that-change) has the
  step per storage strategy. The ledger is unchanged.
- New rules check former codes: a live, repeated or ill-fitting one (MQ7017), a `replacedBy` that is not a row of the
  type (MQ7018), and a default, allowed value or seed cell that names one (MQ7019); MQ7020 refuses a refactor that
  cannot apply. MQ4113 refuses an open value map that maps away a live code, MQ4114 warns when a plain save changes a
  kept row's code or a type's name, and `validate --against` reports such a change that no value map explains
  (MQ4112). MQ4106 and MQ4103 cover value maps.
- **Operations, first cut.** A new kind, `operation`, models one command over the model, in a file under
  `model/operations/` (in a folder per subject): its subject entity (one record or the whole collection, or none),
  whether it reads or changes data, its input members, its outcomes (each completing now or later, and returning
  members, records of an entity or a list of either), its errors (a stable `code`, the name when it has none, and the
  input an error points at), the process events it fires and what it requires. Rules MQ3023 to MQ3028, MQ3030 and MQ3031
  check them. The editor lists operations under their domain and opens them with General and JSON tabs. Templates get
  the scope `each operation` (`type_of` maps a member), and csharp-dapper's new `operation-contracts` unit writes each
  operation's request, result, error codes and handler interface. MCP `get_model_index` rows carry an operation's
  `subject` and `effect`, and `get_resolved_model` has the scope `operations`. An operation screen with grids comes
  later.
- **Operations, second cut.** A stereotype can declare `errors`, and every operation that carries it, or receives it
  from a package's default stereotypes, inherits them by id (`<operation id>.<error id>`); the operation's `excludes`
  drops one and a `redefines` entry changes only its `input`, display name or description, so a shared code stays
  shared. An inherited error takes its stereotype error's translations unless the operation redefines that text, and
  its resolved record carries `memberOrigin`. Removing an error from the stereotype drops the entries that name it.
  A custom property that names the inherited error by its keyed id is cleared in the same save when it is optional
  and reported by MQ2001 when it is required, so the user removes it first, as for a table's inherited column.
  New rule MQ3029 (a stereotype with errors that does not apply to operations); MQ3026 and MQ3027 count inherited
  errors and redefinitions, MQ3026 also reports two stereotypes that give an operation an error of one id, and MQ2027 and MQ2028 judge the operation's `redefines` and `excludes`. Input members can be
  files (`file`, `mediaTypes`, `length` as a byte cap), a `returns` can be a file, and a list can be paged (`paging`
  `page` or `cursor`, with `maxPageSize`); MQ3024 and MQ3025 check both, and `type_of` maps a file member through the
  type map's `file` entry. csharp-dapper maps a file to `System.IO.Stream`, writes a page record and the paging inputs,
  and its new `operation-endpoints` unit writes one ASP.NET Core minimal API route per operation when `endpointsFolder`
  is set (`POST /invoices/{id}/send` for `send` on Invoice), answering 200, 204, 202 or problem details.
- **Custom kinds.** A project can declare kinds of its own, one file each in `extensions/kinds/<type>.json` with a
  display name, a plural name and a JSON Schema per content key; its elements are `kind: "custom"` files under
  `model/custom/<type>/` that hold a `content` object the schema checks (MQ1017, MQ1019, MQ3033). An `x-member` array
  makes each item a member with an id the engine mints, which references (`x-ref` kind `member`, with `of: "$element"`
  for the same element) and translations (`content/<name>` for an `x-translatable` key) can name. Batches name them
  `@custom:<type>.[Pkg.]<name>` and `@member:<type>.[Pkg.]<name>.<member>`. Templates get the scope
  `each custom:<type>` (the variable `custom`) and the helper `custom_named`, and a changed custom kind file renders its
  elements' units again. MCP `get_schema` takes `custom:<type>`, the index, element and kind tools and the CLI's
  `model export` and `model stats` filter by `custom` or `custom:<type>`, and the extension file tools handle custom
  kind files. An operation's `requires` can name a custom element. The editor shows custom elements as JSON for now.
  The [user guide](user-guide.md#custom-kinds-extensionskindsjson) has the details.
- **Calculated values.** A project can define a named value once, in `extensions/calculated/<name>.js`, with
  `maquettiste.calculated({ name, kinds, schema, description, value(element, model) })`: an entity's public name, an
  `apiName`, a label per attribute. Templates read it as `{{ element.calculated.publicName }}` and test for it with the
  new helper `has_calculated`; pack scripts, helpers and other values read `element.calculated.publicName`. Each value
  is evaluated when something first reads it and checked against its schema, so a preview evaluates only the values of
  the objects it reads, and a unit that read a value renders again exactly when that value changes. A rule with `scope:
  "resolved"` checks resolved objects of its kinds, calculated values included, after resolution, in validate and before
  generation plans. `maquettiste model calculated --element <id>` and the MCP and assistant tool `get_calculated` (76
  MCP tools) show the values of the objects named; `get_resolved_model` pages carry them, the template context lists
  them, and the extension file tools handle calculation files and mark resolved rules. New rules MQ5010 to MQ5013 (a
  value that fails, does not fit its schema, is not declared, or reads itself in a cycle); MQ5002, MQ5003 and MQ5005
  also cover calculation files. A project that declares no calculated value pays nothing. Otherwise each value is
  computed once per object of its kinds, in parallel: on the 5,000-entity benchmark, two values on entities add about 36
  ms to `validate`. The editor, the MCP server and `generate --watch` cache values by what they read. The [user
  guide](user-guide.md#calculated-values-extensionscalculatedjs) has the details.
- **Declared rules.** A simple convention no longer needs a script: a file in `extensions/rules/<name>.json` declares
  rules as data, each a selector over resolved objects (`kind`, with `stereotype`, `tag`, `property` or `package`), one
  condition (`all`, `any`, `not`, `has`, `equals`, `count`, `references`, `referencedBy`) and a message with
  placeholders, such as "every audited table has an updated_at column". Declared rules see what generation sees,
  inherited and contributed members included, and run wherever resolved rules run: validate, the editor, the MCP
  `validate` tool and generation; their findings are `x/<id>` and `validation.rules` sets their severity. The extension
  file tools write declaration files in canonical form, check them at once and list their rules; `get_schema` returns
  `declared-rules`. New rules MQ5014 to MQ5017. A project without declaration files pays nothing. The [user
  guide](user-guide.md#declared-rules-extensionsrulesjson) has the details.
- **Suppressions.** An element can accept a finding, with a required reason, in its own file: `suppressions` entries
  name a rule (built-in, script or declared), optionally one part of the element (`member`, an inherited member's keyed
  id included) and the reason. Suppressed findings leave the counts and the report: a suppressed error no longer
  refuses a save or stops generation. `maquettiste validate` prints how many were suppressed, `--format json` lists them
  under `suppressed`, SARIF writes them as results with in-source suppressions and the reason as justification, and
  the MCP `validate` answer and `POST /api/validate` carry them. New rules MQ5018 (a rule that cannot be suppressed),
  MQ5019 (an unknown rule or member, or a repeated entry) and MQ5020 (an entry that matched nothing in a whole-model
  validate). Every kind schema gains `suppressions`. A project without suppressions pays nothing. The [user
  guide](user-guide.md#suppressions) has the details.
- **Impact before apply.** A batch's dry run (MCP `apply_batch` with `dryRun`, `maquettiste model apply --dry-run`)
  now also answers `impact`: the elements that point at what the change alters or deletes (`referrers`, at most 200
  with `referrersTotal`), the databases it can reach, and per enabled pack the units whose stored inputs it touches,
  with the files they would write again (at most 200 per pack with `unitsTotal`). A unit is `inputs` (a key it read is
  touched), `deleted` (its element goes) or `added` (a created element enters its scope; `filtered` when its `where`
  was not evaluated). A pack never generated here says so (`state: none`). The impact comes from the dry run's own
  models and each pack's stored unit states: nothing is resolved, planned or rendered, so a large model answers as
  fast as a small one, and the impact names the files that would render again, not their new bytes. The text output
  prints a line per referrer, database and unit. [docs/mcp.md](mcp.md#impact) has the details.
- **A model diff for review.** `maquettiste model diff <a> [<b>]` compares two models, each `working`, a model
  snapshot id or a folder that holds another copy of the project (a CI checkout of the base), never a repository. It
  groups the change by package (by qualified name, then "(no package)"), lists each element with its field changes,
  each naming the member it belongs to (attribute `code`, `/name` from `"number"` to `"code"`), and puts the migration
  facts of each database in their own group, labelled by what they record. `--format markdown` prints it for a pull
  request or a hosted change log; `--format json` and `--element <id>` give the comparison and one element's fields.
  The MCP tool `compare_snapshots` now always groups by package, takes a folder in `maquettiste mcp`, and gains
  `fieldChanges` and `format` (`markdown` answers the bytes `model diff` prints). Every field change of a one-element
  comparison, also over HTTP, names its sub-element (`subId`, `subKind`, `subName`, `subPointer`); the HTTP list
  answers as before. The [schema changes guide](guides/schema-changes.md#review-a-change) has the details.
- **Fixes from the milestone D review.** The 37 notes of [issue #2](https://github.com/mattjcowan/maquettiste/issues/2)
  are fixed before release. Those a user can see:
  - On PostgreSQL, a value map that retypes an enum column first drops the views the model knows about, and those the
    migration removes, and creates the model's views again at the end of the migration. A view outside the model needs a
    `raw` fact before and after the step (see the sql-ddl pack's README).
  - A value-map step upserts only the lookup rows it needs, after the rows their fields name, and creates the lookup
    tables a new lookup table references before it, so a row that names a code, or a table, new in this generation no
    longer fails. Each table and row is written once per migration.
  - `list_migrations` and write answers summarize a merge whose codes all match as a merge, and a change of a type's
    plural name alone as a rename.
  - `rename-reference-type` plans only the seeds in the type's own seed folder, so other operations in the batch can
    change the rest.
  - Re-syncing a binding after a column was dropped and added again under the same name moves the attribute to the new
    column instead of adding a second one, also when the re-sync names only some columns.
  - An attribute that shows a bound column's sensitivity or comment is no longer planned again when another entity bound
    to the same table changes.
  - Seed validation follows a lookup through another lookup, as generation does (MQ4056, MQ7125). Outside PostgreSQL,
    the seed script's TODO for such a lookup stays one comment.
  - The editor API's CSV export of a seed whose rows script fails answers 422 with MQ7127 instead of 500. The engine's
    `ScriptErrorException` is now public, so a host can catch that failure from `ModelStore.ExportSeedCsvAsync`.
  - `fold-into-stereotype` refuses with MQ4077, naming the cause, when its result cannot be checked or when another
    operation in the batch writes a document it rewrites.
  - Findings about a default stereotype's parameters name the schema or package instead of its id, and MQ2011 suggests a
    keyed id only when the table inherits the member.
  - Changing an enum or reference type re-checks tables that get its typed column through an implied stereotype, and
    changing a schema's defaults re-checks the relations whose overlay puts their table in that schema.
- **Process expressions follow `scriptTimeoutMs: 0`.** With the scripts' wall clock off, the guard and action
  expressions of processes lose their 50 ms deadline too, and the 100,000-statement limit alone bounds each one. Before,
  a busy machine could still fail a scenario step with MQ9503, so validation, `process verify` and generation depended on
  its load.

- Packs read each other's names. A unit's `exports` states names per element, such as a class name, a namespace or a
  name per attribute; another pack that lists it in `uses` reads them with `exported`, and the unit's own templates read
  them as `exports`. A changed name renders again exactly the files that read it. `maquettiste pack exports` and the MCP
  tool `get_pack_exports` (74 tools) show the names; plans record them. New rules MQ6047 to MQ6050. Unit states move to
  format 5, so the first run after the upgrade renders every unit once.
- **One expression language.** A rule about values is written once, in a small typed language that reads like SQL
  (`issuedOn <= dueOn`), and every place where it must hold reads the same text: table and column checks (`condition`,
  beside the SQL text of `expression`), entity checks (the entity's new `checks`, each with the `attribute` a failure
  points at and a `message`), derived values (`derived.value`), process guards (`condition`, beside the JavaScript
  `expression`), operation guards (the operation's new `guards`, each with the `error` it reports) and declared rule
  conditions (`expression`). The new kind `constraint` holds one named condition over typed parameters, which any site
  cites with `satisfies PositiveAmount(amount: total.amount)`. Files hold a tree of ids, printed as text from current
  names, so renaming an attribute or a column never breaks an expression. Every write accepts text in place of a tree
  (`{ "text": "issuedOn <= dueOn" }`: the editor's JSON tab, `save_element`, `create_element`, `patch_element`,
  `apply_batch`, `maquettiste model apply`) and stores the tree; text that does not parse refuses the save, and text
  left in a file by hand converts with the batch operation `text-to-trees` or the Problems fix **Convert expressions to
  trees**. Nulls follow SQL everywhere: a check passes when the answer is unknown, a guard or a rule condition holds
  only when it is true. Integers and decimals are exact, strings compare by code point, times are UTC, and regular
  expressions keep to a portable subset; `float` is not in the language, so its checks stay SQL text. A project that
  writes no expression sees no change. The [user guide](user-guide.md#expressions) and the new [Write a check
  once](guides/expressions.md) guide have the details.
- **Checks in the DDL, guards in simulation.** sql-ddl writes a check held as a tree into the table's DDL on
  PostgreSQL with no template change (`CONSTRAINT ck_invoices_due_after_issue CHECK (issued_on <= due_on)`); on another
  dialect it is left out with MQ4056. An entity check reaches a table only through a binding that lists it in its new
  `checks`, lowered through the field map, and MQ3115 warns about a check a binding could enforce and none lists. A
  schema snapshot keeps a tree check across a rename of a column it reads, so the migration renames the column and
  leaves the check alone. Simulation, scenario replay and `verify_scenarios` evaluate a guard held as a tree, with
  `now()` reading the simulation's clock. Existing JavaScript guards stay as they are: the user guide shows how to
  rewrite one by hand. A corpus of cases runs every operator and function in PostgreSQL and in JavaScript and requires
  the same answers from both.
- **Expressions for tools and packs.** `maquettiste expression preview`, the MCP tool `preview_expression` (77 tools)
  and `POST /api/model/expressions/preview` show an expression's text, type, JavaScript and PostgreSQL text, and with
  a row of values its answer, reading one element only. `get_resolved_model` gives each entity check, derived value,
  guard and constraint condition as `{ text, type, nullable, tree }` (a table check's text is read with a preview) and
  gains the scope `constraints`. Templates read the typed trees
  (`entity.checks`, `check.condition`, `attribute.derived.value`, `guard.condition`, `operation.guards`,
  `model.constraints`); `expression_sql` gives the PostgreSQL text through a binding and `expression_runtime` the
  JavaScript runtime, for packs that write JavaScript. csharp-dapper renders conditions with `expr_cs`, an example
  renderer to copy: an entity with checks gains `Validate()`, one error per failed check at the JSON pointer of its
  attribute, and a guard held as a tree renders from its condition, matching patterns with .NET's linear-time mode.

### Before you upgrade

- **New rules.** MQ3101 to MQ3111 and MQ3113 to MQ3115 check expressions, and MQ4056 also reports a check written in
  the expression language on a database that is not PostgreSQL. A model without expressions reports none of them.
- **Times are UTC.** In the expression language, `date_of`, `date_part` and `add_months` of a `datetimeoffset` work on
  its UTC date and time, and a `datetime` compared with a `datetimeoffset` reads as UTC, so "today" at a guard is the
  UTC date. A project time zone may come later.
- **Three known limits.** PostgreSQL and JavaScript answer the same everywhere but in three cases, listed under
  [Portable rules](user-guide.md#portable-rules) in the user guide.
- **Refresh the schema copies.** The kind schemas gain `checks`, `condition`, `guards` and the `constraint` kind. Run
  `maquettiste init`, or start the editor, which refreshes them; until then `validate` and `generate` warn MQ1008 and
  editors that check files against the copies do not know the new keys.

## 0.11.0 (previews only)

0.11.0 was published only as previews (`0.11.0-preview.1` and `0.11.0-preview.2`); its changes are released in 0.12.0.
Moving from 0.10.1, read this section and the one above.

- **Table seeds follow their foreign keys.** `model.seeds_in_order` puts a table seed after the seeds that hold the
  rows its foreign keys name, in every environment it loads in. A table whose rows name rows of the same table orders
  its seeds, then each seed's rows, so a named row comes first and a seed's rows stay together. sql-ddl follows that
  order, so a seed script may list its blocks, or a self-referencing seed its rows, in a new order. MQ7111 now asks
  for the named row in every environment the row loads in.
- **Reference types stored in a table.** A reference type can name, per database, the table file that holds its rows:
  `bindings` map its fields to columns, and constant columns tell types that share a table apart. Its rows are then the
  table's rows: foreign keys into the table may name them, table seeds may not repeat their keys (MQ7112), and
  `database.seed_tables` lists them first. New rules MQ7117 to MQ7120 check the table, the field map, the key and the
  NOT NULL columns. sql-ddl stores such a type in its table, with no lookup table, CHECK or enum type: `seed.sql`
  writes its rows with the table's other rows, then points every column holding its codes at the table's code column
  with a foreign key. Templates read a column's binding as `column.reference_binding`, and the editor's Storage tab
  gains "Stored in a table".
- **Migration facts.** A change to a database's shape that its stored rows must follow (a rename, a type change, a
  drop, a column made not null) is now recorded as a migration fact: a small file of the new kind `migration` under
  `model/databases/<database>/migrations/open/`, written by the save that makes the change, in the editor, the command
  line, MCP or the HTTP API. Save, create, delete and batch answers list what was recorded (`facts`). A fact that lacks
  what a migration needs (a conversion, a data check, a reason to drop) is pending, MQ4101, and stops generation until
  it is completed or held. `migrations.record: off` in `maquettiste.json` records nothing. The [schema changes
  guide](guides/schema-changes.md) explains each fact and the widening table that decides when a type change needs one.
- **Checking against a baseline.** `maquettiste validate --against <snapshot id or folder>` checks that facts explain
  every change since another copy of the model (a model snapshot, or a folder such as the main line checked out in CI):
  an unexplained change is MQ4102. `maquettiste generate --against` diffs the migrations from that baseline for one run
  instead of the committed physical snapshot, which it leaves alone. MCP `validate` and `plan` take `against`;
  `POST /api/validate?against=` and `POST /api/generate/plan` take a snapshot id.
- **Listing and folding facts.** `maquettiste migration list` and the `list_migrations` tool (also the assistant's)
  list the open facts in the order they apply. `maquettiste migration fold` and the `fold_migrations` tool remove stale
  facts (MQ4103: a change made and undone) and join consecutive ones; fold facts this way, never delete their files by
  hand.
- New rules MQ4101 to MQ4111 (the new "Migrations" family) check facts: missing intent, unexplained or stale changes,
  `after` links in a cycle, to another database or to nothing, fields that do not fit the fact, two facts on one object
  with no order, SQL text without the database's dialect, a baseline with errors, and a write that recorded nothing for
  elements with errors. MQ4056 also reports migration facts outside PostgreSQL.
- **sql-ddl migrations apply facts.** On PostgreSQL a fact's step replaces the TODO a migration wrote before: a rename,
  a type change with its data check and conversion, a backfill before `SET NOT NULL`, a drop, a raw step behind its
  guard; a held fact waits for its release, and on every dialect a held drop or rename writes a note instead of the
  drop or rename. Migrations are now named `<NNNN>-<key>.sql` (`<key>.sql` with `--against`), the key hashing their
  content, and open with their from state, to state and facts, so the migrations of copies that diverged get distinct
  names and chain by state. Migrations named `0001.sql`, … earlier keep their names.
- **Earlier migrations stay yours.** A migration (any `once` file) of a pack that still exists stays tracked while it is
  on disk, even when no run produces it, so the pack no longer renders placeholders for earlier revisions and
  `generate --check` never reports them.
- `get_project`'s workspace (the branch) is now read by the MCP server and the editor's assistant once, when they start:
  restart the server after switching branches. The engine itself reads no version control.
- **The migration ledger, version 1.** On PostgreSQL, the sql-ddl scripts record the migration facts they reach
  in three bookkeeping tables, in the schema `migrations.ledgerSchema` names (default `migration_ledger`), inside the
  script's own transaction. `maquettiste migration ledger --grant-read <role>` and the `get_ledger_ddl` tool print the
  DDL and the read grant for a team's own migrator. [The migration ledger](ledger.md) has the contract, frozen at
  version 1: a change to it is version 2, with a conversion in its DDL. New rule MQ4067 (a warning): the ledger schema
  is also a schema of the database's modeled objects.
- New built-in helper name: `ledger_ddl`. A pack helper of that name is now MQ6013; rename it.
- **Range columns.** A column can be a `range` or `multirange` with a `subtype` (PostgreSQL's built-in range types);
  sql-ddl migrates between them with the cast PostgreSQL has, and csharp-dapper holds them as text. Elsewhere they are
  stored as text.
- **Index nulls.** An index column can sort its nulls `first` or `last` (PostgreSQL).
- **SQL object environments and run-once.** A SQL object can list the `environments` it runs in: sql-ddl writes it only
  to `objects.<env>.sql`, which runs on every deploy, so its statements must be safe to run again. `apply: once` runs a
  SQL object one time per database behind a migration ledger guard that records it (PostgreSQL). New rules MQ4069 (a
  dependency that does not run in every environment its dependent runs in) and MQ4070 (environments with phase
  `before`). A `rekey` migration fact can list a SQL object whose id changed.
- **Name rules.** Two index or constraint names that collide where the dialect keeps one namespace for them are now
  MQ4068 (error): two indexes on the same columns that both take the conventional name, an index named like a key or a
  table on PostgreSQL, a foreign key name used twice in a MySQL schema. Names compare without case after cutting to the
  identifier limit. The over-long name check (MQ4001) on conventional names now counts UTF-8 bytes on PostgreSQL and
  Oracle, as it already did on given names; a name with letters outside ASCII may now be reported.
- **Column defaults.** A column's literal default is checked against its resolved length (the conventions'
  `defaultStringLength` when the column has none). A `json` column's default must be a string of JSON text: an object,
  array, number or boolean, which the DDL could not write, is now MQ3019; use a string or `defaultSql`. A column with a
  `nativeType` is checked for the kind of value only.
- **Batches by name.** A batch (MCP `apply_batch`, the new `maquettiste model apply <batch.json>`, the editor's
  assistant) can name what it touches instead of carrying ids: `@kind:path` with the names as written in the files
  (`@table:billing.notes`, `@entity:Billing.Invoice`, `@column:billing.notes.body`), and placeholders declared with
  `"as": "$name"` for elements the same batch creates. The engine mints every missing id, a sub-element's included, and
  the answer lists the names it resolved and the ids it minted (`ids`). Files stay id-based. `apply_batch` takes
  `dryRun`, and `model apply` takes `--dry-run`: nothing is written, and the answer has a unified diff per file and the
  diagnostics the change would add and remove. New rules MQ1012 to MQ1015 (a name that finds nothing, a name that finds
  several, a misused identity, a malformed or misplaced name); an update that drops a sub-element and adds a same-named
  one without its id is refused (MQ1014: keep its id). See [batches by name](mcp.md#batches-by-name).
- The assistant's proposals resolve names the same way and no longer retry to fill in missing ids; each proposed file
  carries its diff (`diff` on `AssistProposalFile`). `BatchResult` gains `ids`, and `BatchOperation` gains `as`.
- **Typed links in custom properties.** A property schema (an extension file, a stereotype's `parameters`, a pack's
  `parameterSchema`) can type a value as the id of an element or sub-element with `x-ref`: `kind`, `of` (`$element` for
  a member of the holder, or an element whose seed rows it names), `sameDatabase` and `optional`. Validation checks the
  values (MQ2010: a name where the id belongs; MQ2011: a target out of scope; MQ2009: a malformed `x-ref`), deletes and
  saves treat them as references (cleared by `remove-references` when optional), and `get_references` rows carry
  `optional` and `schema`. The batch operation `names-to-ids` turns the values still written as names into ids, for the
  whole model or the `elementIds` given.
- **Stereotype rules and parameters.** A stereotype can declare a `group` (one per element), `requires`, `conflicts`
  and `implies` (one level), and typed `parameters` for the custom properties of the elements that carry it. Implied
  stereotypes act as listed ones, and templates see them with `implied_by`. New rules MQ2013 to MQ2019; MCP
  `get_schema` returns `stereotypeParameters`.
- **Packages on every kind, and layers.** Tables, views, sequences, routines, database types, SQL objects, queries,
  databases, mappings, stereotypes, reference types, seeds, actors and scenarios can join a package (`package`), which
  groups them without changing any database. A package's `dependsOn` lists the packages its elements may reference;
  any other reference from a checked package is MQ2020, and a `dependsOn` that names its own package or forms a cycle
  is MQ2021. A model without `dependsOn` behaves as before. The seeds of one target merge in a fixed order, and two
  seeds of one table that key their rows differently are MQ7121.
- **Translatable custom properties.** `"x-translatable": true` on a top-level string property of an extension file or
  of stereotype parameters makes its text translatable per locale, as the field `properties/<name>` in the translation
  screens, `get_translations`, `set_translations`, `localization_status`, the `l10n` verbs and their exports; templates
  read it with `translate(entity, "properties/<name>")`. New rules MQ7212 (a misplaced keyword) and MQ7213 (a keyword
  on kinds that have no translations).
- **Tags into a property.** The batch operation `tags-to-property` moves the tags that start with a prefix
  (`status:draft`) into a custom property (`status`), converted by the schema that declares it, and removes them from
  the vocabulary.
- **Rationale, decision and status.** Every element, attribute, enum member, column, database schema and category can
  carry `rationale` (Markdown), `decision` (a URL or a decision record reference) and `status` (`proposed`,
  `approved`, `deprecated`, `retired`). A reference to a retired element is MQ2022, a warning, so retiring something
  lists its last users. Templates read the three fields on entities, tables, databases and most other resolved
  elements; editing them records no migration fact.
- The editor's forms do not show the new keys yet: edit them on the inspector's **JSON** tab. The new guide [Typed
  properties and layers](guides/typed-properties-and-layers.md) walks through all of them, and the modeling skill
  (`maquettiste init --skill` refreshes it) teaches agents to use them.
- **Seeds by name in templates.** `seed_named "currencies"` finds a seed by its name (`Billing.currencies` when its
  file states a package), so a template can write one constant per row of one seed without looping over every seed;
  a name two seeds share fails the unit (MQ6006). Renaming a seed into or out of the name renders the unit again.
  `seed_row <seed> <key>` finds one row by the code of a reference type's seed, the row key of a table seed or the key
  of an entity's seed. Templates read a seed's longest name as `qualified_name`. New built-in helper names: a pack
  helper named `seed_named` or `seed_row` is now MQ6013; rename it.
- **Seed columns and cells by name.** A seed written through `create_element`, `save_element`, `patch_element`,
  `apply_batch`, `model apply` or the editor's API may give its `columns` and `key` by name and a row's cells as a
  `values` object keyed by its columns; the file still stores ids and one cell per column. A name that finds nothing or
  several is MQ1002 and nothing is written. See [seeds by name](mcp.md#seeds-by-name).
- **Closed block comments.** A `block` unit can set `blockCommentEnd`, the text that ends each delimiter line, so a
  managed block fits a file whose comments must be closed: `<!--` and `-->` in an XML or HTML file. A delimiter line is
  found whatever its comment and closing text, and other closing text is rewritten on the next run. See [managed
  blocks](user-guide.md#managed-blocks-a-few-generated-lines-in-a-file-you-own).
- **Copy units.** A unit in the new mode `copy` names no template: its `sources` (glob patterns over the pack's files,
  matched case-sensitively) are copied under its `output` folder, each after the pattern's fixed folders. `tokens` maps
  literal text to a pack parameter, so a skeleton stays code that builds: `"Skeleton.Api": "rootNamespace"` writes the
  project's namespace into every text file and path. Text files change only where a token occurs (line endings and
  every other byte stay, no formatter runs); other files, such as images, are copied byte for byte. The copies are
  managed like overwrite files: a changed, added or removed source renders the unit again, and a hand edit is MQ6009. A
  pattern that matches no pack file is MQ6030 and a token whose parameter is undeclared or not a string is MQ6031;
  either skips the unit while the pack's other units render. The preview lists every copied file and marks binary ones
  (`binary: true`, no text), a binary file's diff reads `Binary file <path> differs`, and the editor's file list marks
  the files a copy unit copies as `copy-source`; they are never parsed, loaded as pack scripts or read as type maps. See
  [copy units](user-guide.md#copy-units-a-folder-of-files-copied-as-they-are).
- **Template helpers that find and order.** `table_named "billing.invoices"` finds a table by name in every database (or
  the one you pass), `column_named` one of its columns; renaming a table into or out of the name renders the unit again,
  and a name two tables share fails the unit (MQ6006). `array_index_of` and `array_find` search a list by an item's
  member, `toposort` orders a list by `[before, after]` pairs (stable; a cycle releases the earliest item left), and
  `json` takes member paths, `json table ["name", "columns.name"]`, so a table or entity can be written as JSON.
- **Two scopes.** `each database` runs a unit once per database, without a selector script; `each attribute` once per
  attribute declared in a model file (never an inherited or added copy). Their `where` filters as the user guide says.
  The example packs' database units (sql-ddl's schema, migration, seed and environment scripts, seed-data's data) now
  use `each database`, and their scripts no longer register a `databases` selector; unit keys and outputs are unchanged.
- **Definitions on `model`.** `model.stereotypes`, `model.tag_vocabularies` and `model.category_trees` list the
  stereotypes (with the attributes they add and their default properties), the tag vocabularies and the category trees.
  A category now also has `parent`, `children`, `order` and `description`.
- New built-in names: the helpers `array_index_of`, `array_find`, `table_named`, `column_named` and `toposort`, and the
  template variables `database` and `attribute`. A pack helper with one of these names is now MQ6013; rename it.
- **Absent values are null.** A value a model file leaves out reads as null in templates, pack scripts and
  `get_resolved_model`, never as an empty text: the display and plural names of tables, columns and other database
  objects without them, the `body` of a view, routine or SQL object without text for the database's dialect, the
  `returns.native_type` of a routine that returns a table, the `native_name` of a database type the dialect cannot
  create, the `sql` of a query that cannot be written for the dialect (and of a nested query), and the `description` of
  a gate's audit field. A template that compares one of these with `""` should compare with `null`; sql-ddl now does.
  Values that are worked out keep their rule (an element's display name falls back to its name). `display_name`,
  `plural_name` and `description_of` give a database object's own text. csharp-dapper's audit records now describe an
  audit attribute without a description as `Audit attribute <name>.` instead of leaving the summary empty.
- **Plain helpers.** `maquettiste.helper(name, fn, { plain: true })` gives a pack helper frozen plain copies of its
  arguments instead of read-only views, which are faster to read in a loop. A copy reaches two hops: a table argument
  has its columns and its database, and what they hold is `{ id, kind }`. Everything copied counts as read. A copy has
  no `hasStereotype`, `hasTag` or `find`, and the model itself cannot be passed; any other option stops the script from
  loading (MQ6016).
- **Scoped generation.** `maquettiste generate --element <id>` and `--unit <pack>/<unit>` (both repeatable; values of
  one option OR, the two options AND) run only those units: their files are written, their outputs that are no longer
  produced are deleted, and every other file and unit record stays as the last run left it, so the next full run
  writes the rest. `--unit sql-ddl/schema --element <database id>` regenerates one database's schema script. A limited
  run never moves the schema snapshots, so a selected unit that reads the schema difference (`sql-ddl/migration`)
  fails with MQ6033; migrations render only in a full run. New rules MQ6032 (a unit filter that names a pack the run
  lacks, a unit no run pack has, or a unit id several run packs have) and MQ6034 (a warning: the filters select
  nothing). MCP `plan` and `generate` take `units` and `elements`, and so does `POST /api/generate/plan` in its body;
  a limited plan's apply writes only its own units' files. See [regenerate one element or one
  unit](user-guide.md#regenerate-one-element-or-one-unit).
- **Short answers for agents.** Three MCP tools answer a summary first, so an agent's first calls stay small on a large
  model. `get_project` names the packs with their unit counts, counts the pack diagnostics and names the extensions;
  `sections` (`settings`, `packs`, `extensions`) adds the typed settings, the pack manifests and diagnostics, or the
  extension schemas, which the answer no longer carries by default (`packs` and `extensions` now hold the summaries and
  the names), and the always-empty `git` member is gone.
  `list_validation_rules` with no argument answers the rule families with their counts; `family`, `ids` or `query`
  answer full entries in pages. `tag_usage` answers each tag with its use count and a few element names; `tag` answers
  the ids of the elements that hold one tag, in pages. The editor's HTTP routes answer as before. The assistant's
  `get_project`, `list_validation_rules` and `tag_usage` answer the same summaries. See [reading a large
  model](mcp.md#reading-a-large-model).
- **Patches.** The new MCP tool `patch_element` changes part of one element with an RFC 6902 JSON Patch and the hash
  the caller read, instead of the whole document: the same conflict check, validation and migration facts as
  `save_element`, and the engine mints the id of a new sub-element sent without one. A patch that cannot be applied (an
  unknown operation, a path that does not resolve, a failed `test`, a change to `/id` or `/kind`) is the new rule
  MQ1016, and nothing is written.
- **Generate in one call.** The new MCP tool `generate` renders and writes in one run, as `maquettiste generate` does,
  and answers a summary per pack: counts by kind, the first 50 paths, and at most 100 diagnostics, errors first. No
  plan is stored. `plan`, `get_plan_diff` and `apply_plan` remain for a review before writing. The MCP server now has
  71 tools.
- **Script limits without the clock.** `limits.scriptTimeoutMs: 0` in `maquettiste.json` turns the scripts' wall clock
  off, so script rules and pack scripts give the same results on a busy machine as on a quiet one; the statement limit
  and the memory limit (`limits.scriptMemoryBytes`, every byte a call allocates) then bound each call. Use it in CI. A
  regular expression match keeps its 250 ms bound, and previews and path listings keep a deadline of 8 seconds. `limits.scriptStatements` is now at most 2,000,000,000.
- **A scope per rule file.** Each file in `extensions/rules/` now runs in its own function scope, and the globals are
  frozen before the rule files run. A rule can no longer call a function of another rule file, and a rule file that sets
  a global or adds to a built-in prototype fails to load with MQ5002: copy a shared function into each file that needs
  it. Pack scripts are unchanged. New rule MQ5005 (a warning): a rule file declares `let` or `var` at its top level,
  state a rule must not keep between calls; `validate` and the Extensions tab show it.
- **Whole-model rules.** `maquettiste.rule({ id, severity, scope: "model", check(model, report) })` checks the model
  once per full validation instead of once per element, such as "every reference type is used"; each `report` names the
  `element` its finding is about. Element saves do not run it. `list_extension_files` marks such rules `wholeModel`.
- **Faster script rules.** A rule's `model` gains `withStereotype(key)`, `withTag(tag)`, `withProperty(key)` and
  `byQualifiedName(name)` (the qualified names batches take), backed by indexes built once per model, and
  `model.all(kind)` no longer scans every file. The editor, the MCP server and `generate --watch` keep each rule's
  findings per element in memory and run a rule again only on the elements whose inputs changed.

## 0.10.1 (2026-10-08)

- **Table seeds.** A seed can fill a table directly, by column, besides entities, relations and reference types. Entity
  seeds of an entity bound to a table now write their rows too.
- **Where and how a seed applies.** Environments (a seed for every environment, or only some, such as `demo`), insert
  once (the default) or keep the rows as the model has them, and optionally delete the rows the model no longer holds.
  sql-ddl writes `seed.sql` for every environment and `seed.<env>.sql` for each one.
- **Rows in a CSV file.** A seed can keep its rows in a CSV file beside it.
- **Seed data files.** The new seed-data pack writes the rows as data files (CSV with a manifest, or JSON), and
  csharp-dapper can add a loader that applies them (off by default).
- The documentation site, with guides and screenshots of every main screen.
- Fixes: the Processes explorer's search finds processes and actors; the field map labels where a mapping comes from;
  the primary color fields show their whole value.

## 0.10.0 (2026-10-07)

- **Storage both ways.** From an entity's Storage tab, create the attributes for a table's unmapped columns, or the
  columns for an entity's unmapped attributes, in one step. The field map labels where each mapping comes from.
- **Project properties.** Key and value pairs on Settings, General, which templates read as `project.properties.<key>`.
  The csharp-dapper pack takes its namespace from `baseNamespace` when its own parameter is empty.
- **Tags across the model.** Settings, Tags lists the tags in use that are not declared, declares them in one click,
  renames a tag everywhere and removes tags from every element that has them. Tags have a color picker.
- The browser tab shows the project's name, and editors on different ports of one machine keep their own sign-in.

## 0.9.0 (2026-10-06)

- PostgreSQL DDL features as typed fields, edited in the editor: temporal keys, exclusion constraints, partitioning,
  storage parameters.
- A foreign key can set only some of its columns on delete.

## 0.8.0 (2026-10-05)

- Model snapshots: take one, open the model as of it, compare two, restore, export and import.
- The inspector edits only the picked column.

## 0.7.0 to 0.7.2 (2026-10-03 to 2026-10-05)

- The assistant: a sidebar that reads the model and proposes changes, which you review before they are saved.
- Template previews are bounded to what is on screen; relation ends are indexed.
- Quick edits survive while a table is being stored.

## 0.6.0 and 0.6.1 (2026-10-03)

- Databases are designed on their own; entities bind to tables, views and queries, and materialize either way.
- A plan lists every file with what Apply will do to it, and offers force and the hand-edit choice.
- Every element has a property bag. The modeling skill refreshes without erasing a team's conventions.
- The DDL covers every dialect, and entities stay out of the generated DDL unless mapped.

## 0.5.0 to 0.5.5 (2026-09-30 to 2026-10-02)

- Processes: lifecycles and orchestrations as statecharts, drawn, laid out and simulated in the editor, with actors and
  scenarios. The engine interprets, verifies, imports and exports them, and the packs generate code and documentation.
- Queries over tables that fill entities; routines, database types and SQL objects; tables, views and sequences created
  from the editor.
- Extensions edited in the editor; pack renames everywhere; delete with dependents.
- The agent server registered in `.mcp.json` with no script in the repository.
- Generation writes every root, and ignore files as managed blocks.

## 0.1.0 to 0.4.0 (2026-09-29)

- The engine, the command line, the example packs and the editor: domains, entities, relations, enums, databases,
  reference data with seeds, localization, and the agent server.
- Generation visible and configurable in the editor; explicit database mapping; entity seeds edited in the editor;
  branding.
