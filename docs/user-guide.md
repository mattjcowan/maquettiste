# Maquettiste editor: a first guide

Maquettiste turns one model of your application, stored as JSON files inside your repository, into most of its code.
The editor is where you look at and change that model. This guide walks through what you see the first time.

## What you are editing

A project lives under a `.maquettiste/` folder in a repository. It holds:

- **Domains**: business areas (Billing, Sales) that group elements and become folders and namespaces in generated
  code. A domain inside another is a **sub-domain**. The model files call a domain a `package`, and so does the CLI.
- **Entities**: the business objects (Customer, Invoice) with their attributes and keys.
- **Relationships**: named links between entities ("Customer places Invoice"), which can carry attributes of their
  own. The model files call them relations.
- **Enums**: closed sets of named values that belong to the code (InvoiceStatus).
- **Value objects**: reusable groups of fields without identity, such as Address or Money.
- **Custom types**: named restrictions of a built-in type, such as Email, which can also name the native type their
  columns take in each database dialect (a log sequence number stored as `pg_lsn` on PostgreSQL).
- **Reference data**: reference types, sets of rows managed as data (units of measure, countries), each with a code
  and a label, usable as the type of an attribute.
- **Seed data**: rows an element starts with (an entity's initial rows, a reference type's rows).
- **Databases**: the physical side, managed on its own: schemas, tables with their columns, keys, indexes and
  checks, views, sequences, routines, database types, SQL objects and queries, and a diagram of the tables. A database
  knows no entities and holds only what is made in it; an entity says on its own **Storage** tab which table, view or
  query it reads and writes (its **binding**), or that it is **domain only**.
- **Processes**: statecharts. A **lifecycle** describes the states of one entity; an **orchestration** coordinates work
  across people, systems and other processes. **Actors** are the people, roles and systems that raise their events and
  sign their gates; **scenarios** are recorded runs of a process that the engine replays as tests (see "Processes, actors
  and scenarios").
- **Diagrams**: saved views of the canvas. A diagram only remembers which elements it shows and where.
- **Templates**: the packs that turn all of the above into files (SQL, C#, TypeScript, docs).

The sample project you will see first is **billing**: a small invoicing model with five entities, four relationships, one
enum, two custom types and one database. It exists so the editor has something realistic to show; it is not part of
your repository's model.

## The layout

The editor is laid out like an IDE:

| Area | What it holds |
| --- | --- |
| Top bar | The mark (a link home), the project name (the whole model and its settings) with the release and the workspace under it (`v0.5.3 · feature/billing`, details in its tooltip), git branch and changed-file count, the command palette (Ctrl+K or Cmd+K) and the theme |
| Rail | The explorers: Domain model, Processes, Reference data, Databases, Diagrams and Generate; Settings and the account menu at the bottom |
| Sidebar | The explorer the rail selected: a tree with a "Search the model" box, filterable by tag, category and stereotype |
| Center | The current screen: the canvas, a grid or an editor |
| Right | The inspector: the properties of what you are working on, editable (see below); none on Settings and Reference data |
| Bottom | Problems (live validation), generation output, and a diff viewer |

### Hiding panels, and what the editor remembers

Edits save by themselves a moment after you stop typing. Ctrl+S (Cmd+S) saves any pending edit at once and says "All changes saved".

Every panel hides and comes back, so a crowded screen can get the room it needs. Each has a button in its header, a
command in the palette (Toggle explorer, Toggle inspector, Toggle bottom panel, Toggle editor tabs, Toggle top bar
controls) and a shortcut:

| Panel | Shortcut |
| --- | --- |
| Explorer (the sidebar) | Alt+Shift+E |
| Inspector | Alt+Shift+P |
| Bottom panel | Alt+Shift+J |
| Editor tabs | Alt+Shift+O |
| Top bar controls (git status, content locale, undo and redo, theme, live status, user) | Alt+Shift+H |
| Pack editor: pack files, template preview, unit help (Generate screen) | Alt+Shift+F, Alt+Shift+V, Alt+Shift+U |

The shortcuts use the physical key (Option+Shift on a Mac) and do nothing while you type in a field; Escape never
closes a panel. A hidden panel leaves a slim edge where it was (a thin strip beside the rail, at the right edge, or
along the top of the centre area; the bottom panel keeps its tab row, the top bar its button): click it to bring the
panel back. Clicking an explorer on the rail also brings the sidebar back.

The layout (which panels are open, the sidebar, inspector and bottom panel sizes, the pack editor's pane sizes, and a
second explorer pinned beside the first) is kept in this browser and comes back when you open the editor again. **Reset layout** in the command
palette opens every panel at its default size and unpins the second explorer; it leaves the page state below as it
is. **Reset layout and page state** does the same and also forgets this project's page state: the explorer, the
expanded rows, the selections, the editor tabs, the Generate packs and the Settings tab go back to their defaults. A layout saved by 0.2.0 (panel sizes only) is read and kept.

The page state is kept per project in this browser (by the checkout the editor serves, so two projects with one name
stay apart and renaming a project keeps it) and restored on reload: the explorer showing, each explorer's
expanded rows and selection, the open editor tabs and the active one, the packs ticked on the Generate screen, and
the Settings tab Settings opens on. The address still says which screen, diagram or database and which selection
shows, and wins where the two differ, so a shared link opens what it names.
Both are kept in this browser only: another browser, or a private window, opens with the default layout and nothing open.

### The rail: one explorer at a time

The rail's icons, top to bottom, are **Domain model**, **Processes**, **Reference data**, **Databases**, **Diagrams** and
**Generate**;
**Settings** (the gear) and the **Account** menu sit at its foot. A click on an icon shows that explorer in the sidebar,
and only that one: each explorer has its own tree, its own expanded rows and its own filter, kept when you switch away
and back. A second explorer can stay open beside the first: the explorer header's menu has **Pin beside…** (and
**Unpin**), a per-browser preference. The header also offers **Collapse all** and **Highlight related elements**: with it
on, selecting an entity tints the relationships, tables and columns that belong to it, and a collapsed folder shows
"n related".

The inspector follows what is active, never an element selected somewhere you have left. Each explorer keeps its own
selection: after a rail switch the inspector shows that explorer's selection, or "Select an element in Diagrams" (the
explorer's name) when it has none, and switching back brings the earlier one back. While an element editor tab shows in
the centre, the inspector shows that tab's element. On **Generate** it shows the open pack, or the unit a pack tree row
opened ("Select a pack in Generate" on Plan). **Settings** and **Reference data** have no inspector: those screens are
their own panel. Going to an element from one of them (a translation queue's "Open element", a row of the References tab) opens
the Domain model screen with the element selected.

The inspector is about the side you are on. On the **Databases** side (the Database screen, or the Databases explorer) a
table you pick shows as the **table**: a click on it on the canvas, in the Tables list or in the explorer, a search
result for a table file, and a problem in one all show the same table inspector (see "The inspector: one subject at a
time" below). The database side names no entity. On the **Domain model** side an entity's inspector is about the
entity, and an entity's **Go to table** (its row menu) shows its table on the Databases side.

An element's inspector has four tabs, switched with the mouse or the arrow keys: **Properties** (its own fields, such
as name, domain, stereotypes, tags and custom properties, plus the kind's settings), **Attributes** (only for kinds that
have attributes: a value object's, stereotype's or relationship's attribute grid, edited there, while a relationship's
Properties keep its kind, inverse name and ends; an entity's attributes as a read-only
list of name, type and a `*` for required, edited in the entity editor's Attributes tab; an attribute's type and length here are the entity's rules, used for validation, whatever
the column that stores it says), **JSON** (the element's document, editable) and **Used** (the elements that
reference it; a row goes to the referring element). The inspector remembers the tab you chose for each kind of
element; a kind without the chosen tab shows Properties. Every kind that has an editor shows **Open editor** in the
inspector's header (an entity's opens on its Attributes tab). **Go to element** in the command palette opens the
element's editor too, and a click on a Problems row opens the owning element's editor as a preview tab.

Every element's Properties end with its **property bag**, titled Properties: free key and value pairs of your own, kept in
the element's `properties` beside the custom properties a schema declares (see "Custom properties" under "Extending the
model and the generation"). **Add property** adds a row with its cursor in the key; a row has a key, a value, a type
(**Text** by default, **Number** or **True/false**, which store a JSON number or boolean; a value saved otherwise shows its
type) and a remove button. A key is required and unique: a missing or repeated one is said under its row and nothing saves
until it is fixed; renaming a key keeps its value. Each change saves when you leave the field or press Enter (a type, a
true/false pick and a removal at once), one undo step each. A key that a custom property schema declares keeps its typed
field in Custom properties and is never a row of the bag. An element editor's **Code generation** tab, a state selected in
a process and a table's column show the same bag.

### Search and filters

The **Search the model** box filters the explorer as you type: rows that do not match are hidden, their domains and
folders stay so you know where a match lives, and the header counts "n of m". Matches of other kinds, such as reference
types, are counted in an **Also matches** footer. Quick open (Ctrl+P or Cmd+P) and the command palette take the same
syntax:

| You type | It matches |
| --- | --- |
| `inv` or `*inv` | names that contain "inv" (the default) |
| `^inv` | names that start with "inv" |
| `~inv%line` | a like pattern: `%` matches any run of characters, anchored at both ends |
| `=Invoice` | exactly "Invoice" |
| `kind:enum`, `in:Billing`, `tag:pii`, `st:aggregate`, `cat:finance` | narrow by kind, domain, tag, stereotype or category; quote a value with spaces (`in:"Order taking"`); several values of one qualifier mean "any of" |

Matching ignores case. The **Filters** button beside the box adds chips: **Kinds**, **Domain**, tags, categories,
stereotypes, **Has errors** and **On this diagram**; the **Active filters** row shows them, each removable. **Save the
filters as a scope** names a set of chips: **Your scopes** stay in this browser, **Team scopes** come from
`maquettiste.json` (`explorer.scopes`). **Pin the filter** keeps the explorer's filter across reloads. **Favorites** and
**Recent** at the top of the explorer list the elements you starred (the row menu's **Add to favorites**) and the ones you
opened last. Each row has a remove button (the cross, on hover) that takes it off the list, and each list's header has
**Clear**: clearing the recents is immediate, clearing the favorites asks first; both clear only the rows that explorer
lists. An element you delete leaves the recent list on its own.

The keyboard walks the tree: the arrows move and expand, Enter opens, F2 renames, Delete deletes, and Shift or Ctrl with a
click or an arrow selects several rows of one kind. Every row has a right-click menu (also Shift+F10) with the actions
that fit it, such as **Used**, **Show on canvas**, **Add to diagram**, **Move to domain…**, **Go to table**, a
table's **New index**, or the storage actions **Auto-map to existing tables…**, **Create tables…** and **Remove
bindings…** (see [Storage: binding an entity](#storage-binding-an-entity)). **Move to domain…** warns before a tag or
category declared by a domain would fall out of scope in
the new place. **Apply stereotype…**, **Tag…** and **Set category…** mark a row, or every selected row at once, in one
change. **Promote to entity** on a value object or a custom type makes it an entity (an id key plus the value object's
attributes, or one `value` attribute of the custom type's base) and turns each entity attribute typed as it into a
relationship to the new entity. What pointed at a removed attribute follows: the owner's seed drops its column; a diagram that showed the
promoted element shows the new entity. A use inside a value object, a relationship or a key, a seed left with no column,
or any other element that refers to it blocks the promotion, and the dialog names each one and lists every rewrite.
One undo reverses the whole promotion. F12 on a reference goes to its definition and Shift+F12 lists where the element is used (the **Used** menu item, shown on the bottom panel's References tab).

### Element editors and General mode

Enter or a double click on an entity, relationship, enum, value object, custom type or domain opens its **editor** as a
tab in the centre, beside the screen. A single click opens it in the **preview** tab (in italics), which the next single
click replaces; editing it, a double click or Enter keeps it open. Each editor has top controls (name, domain, and for an
entity its key, **Base entity**, **Is abstract**, stereotypes, tags and category as chips) over tabs:

- **Entity**: Attributes, Relationships, Indexes, Storage, Inheritance, Seed data, References, Code generation. In the
  attribute grid a click on a yes/no cell (Key, Req, Uniq, Idx) flips it, and so do Space and Enter. The grid
  works on many rows at once: click a row's cell, then Shift+click or Shift+arrows select a range, Ctrl or Cmd+click adds
  or removes a row, and Escape clears. **Ctrl+C** copies the selected rows as tab-separated text with a header line;
  **Ctrl+V** pastes from a spreadsheet or from this grid (if the first line names columns, such as `Name` and `Type`, the
  cells go by name, otherwise by position from the cell you are on); it writes over the rows from there down and adds new
  rows for the rest. A cell that does not fit its column (`maybe` in a yes/no column, a type name that does not exist) is
  left out, and the notice counts them ("2 cells were left out"). Type names are the ones the type picker finds; `[]`
  after a name means many. **Alt+Up** and **Alt+Down** (or the handle on the left of each row) move the selected rows,
  **Ctrl+D** duplicates them below with new names (`total2`), **Ctrl+Delete** removes them, and **Space** on a yes/no column
  flips it on every selected row (all yes unless they all are). Each of these is one change that Undo takes back. The
  grid's last two columns are each attribute's **Display name** and **Description** (what the attribute
  means; the whole text shows when you hover the cell, and Shift+Enter adds a line while you edit it). Under
  the attribute grid, **Inherited** lists the base entities' fields and **Virtual** the fields the entity's stereotypes
  add, both read-only. Relationships has **New relationship…**, which starts the New relationship dialog from this
  entity. **Inheritance** (available once the entity has a base entity or another entity derives from it) edits the hierarchy:
  the **Base entity** picker (it refuses a base that would close a loop and says why) and the derived entities. How a
  hierarchy is stored is set on each entity's binding, on the Storage tab.
  **Storage** binds the entity to databases (see [Storage: binding an entity](#storage-binding-an-entity)).
- **Relationship**: its ends at the top (each end's **Type** is One entity, Several types or Any entity; see [Relationships with several types at an end](#relationships-with-several-types-at-an-end)), then Attributes, Storage, Code generation, References. **Storage** says, per
  database, how the relationship is stored (see [Relationship storage](#relationship-storage)); every edit there is one
  undo step.
- **Enum**: Members; **value object**: Attributes; **custom type**: Definition; each with Code generation and References.
- **Custom type › Definition**: the base type, length, precision and scale, then **Native types**: one row per dialect
  the project's databases use, and **Add a dialect** for another. A value such as `pg_lsn` or `binary({length})`
  replaces the base type's type map entry for every column that stores the type in a database of that dialect: entity
  and child tables, junction tables and the foreign keys that copy a key of the type. `{length}`, `{precision}` and
  `{scale}` take the type's facets; an empty row keeps the type map, and a column's own native type still wins.
  Each value is one undo step. The inspector shows the same fields. Generated code keeps the base type (a `binary`
  custom type is still a byte array in C#).
- **Domain**: General, Tags and Categories. The display name, plural name and description are edited in the editor's
  header only, not again on General.

The chevron at the right of the editor's title row folds the details away (the display names, the description and the
top controls; the inspector shows the same fields) so a chart or a grid gets the room; the choice is remembered in this
browser per kind of element. A process starts folded, so its chart has the room.

**Follow selection** on the tab bar turns the shown editor into **General mode**: it follows the selection in the
explorer and on the canvas and keeps its tab, so you can walk twenty entities on the Storage tab without reopening
anything. Unsaved edits are kept per element, so moving on never loses one. A reference type opens in the Reference data
screen instead.

When the tabs do not fit, the tab bar keeps its height and shows no scrollbar: arrows at its ends scroll the tabs, as
do the mouse wheel over the bar and moving to a tab with the keyboard, which keeps the shown tab in view. A right click
on a tab (or the menu key, or Shift+F10) opens its menu: **Close**, **Close others**, **Close to the right**, **Close
all**, **Close saved** (every tab without unsaved changes) and **Pin** or **Unpin**; Close others, Close to the right
and Close all leave tabs with unsaved changes open and say how many, and a middle click closes a tab.

F6 moves keyboard focus between these regions. Edits in the inspector are drafts with undo and redo; they are saved
as you go, and a save that collides with a change made elsewhere shows a conflict dialog with the two versions.

## The explorers and screens

An **explorer** is the sidebar tree a rail icon selects; a **screen** is what the centre shows. The command palette's
"Go to screen" group opens any screen.

**Creating elements.** Right-click a domain for New entity, New relationship, New enum, New value object, New custom
type, New sub-domain and New diagram; right-click a kind folder for New of that kind. The **+** button in each
explorer's header offers that explorer's kinds (New domain and the element kinds in Domain model, New reference type,
New database, New diagram), and so does an empty explorer. In the Databases explorer, while a database or anything inside
it is selected, the **+** button also offers **New schema…**, **New table…**, **New view…**, **New sequence…**, **New
routine…**, **New database type…** and **New SQL object…** for that database (see "Creating a table, a view, a sequence
or another database object" below). Every New dialog starts its domain picker on the current
domain: the row you right-clicked, else the selected element's domain, else the open diagram's home. The new element
opens in its editor (a diagram on the canvas, a database on the Database screen, a reference type on the Reference
data screen), and Undo removes it. An empty model shows a first-run panel with the same actions. Right-click a diagram
for **Duplicate**. In the New relationship dialog, **On delete of the <source>** follows the **Kind** until you pick one yourself: a
composition starts on cascade (the whole owns its parts), every other kind on restrict. A database made with New
database shows on the Database screen at once. The explorers remember which rows you expanded across a reload.

- **Domain model**: the domains, each with one folder per kind (Entities, Relationships, Enums, Value objects, Custom
  types, Seed data), and elements not in a domain listed first under "Not in a domain". Its screen is the canvas.
  Cards are entities with their attributes; edges are relationships with their cardinality. Click a card or an edge
  to select it and edit it in the inspector; double-click one to open its editor. The diagram picker lists the diagrams and, for each domain, "All of
  <domain>". "Add related" pulls in neighbours to a chosen depth, and Auto-layout untangles the diagram. Export
  writes SVG or PNG.

  **Where the arrangement lives.** A diagram's file keeps each card's position and the canvas's pan and zoom: moving a
  card, panning or zooming saves them there (the zoom a moment after you stop), and opening the diagram again shows it
  exactly as you left it. The view is fitted to the cards only when the diagram has no saved pan and zoom. A pan or
  zoom is not an undo step of its own. "All of <domain>" becomes a diagram the first time you arrange it (drag a card,
  run Auto-layout, pan or zoom): a diagram in the domain, first named after it, with its entities where you see them
  and its membership set to follow the domain. From then on the picker lists it under Diagrams and "All of <domain>"
  opens it; it keeps following the domain, so an entity that joins the domain is added to it and one that leaves is
  removed, and entities cannot be dropped onto it or added with "Add related". The inspector shows a diagram's
  Membership as "Follows the domain" or "Explicit members" (an ordinary diagram, whose members are exactly what you put
  on it). The membership decides it, not the name: renaming the diagram or the domain changes nothing, and when a
  domain has several diagrams that follow it, "All of <domain>" opens the first by id. In the file this is
  `"membership": "package"`; a diagram that follows a package but names none is reported (MQ3022). Only looking at
  "All of <domain>" creates nothing, and Undo removes the diagram it created. Positions a browser kept for
  "All of <domain>" before this move into that diagram the next time it opens.

  **Auto-layout and new cards.** Auto-layout re-arranges every card of the diagram and fits the view; it is the only
  thing that moves cards you placed. It makes room for the relationship labels: layers are spaced for the label pills
  plus a gap, and a label whose edge is too short to hold it floats beside the line rather than over a card. A diagram whose cards have no position yet is laid out the same way when it first
  opens. A card that arrives later (a new entity, an entity added to the diagram without a position, one that joined
  the domain) is placed on its own, in free space beside a card it has a relationship with, or else in a row under the
  drawing; nothing else moves and the zoom stays, and a new card you just created is scrolled into view.

  **Display.** The canvas toolbar's **Display** menu sets how much each card shows (**All attributes**, **Keys only**,
  **Names only**) and the cardinality notation (**UML multiplicities** or **Crow's feet**); this browser keeps the
  choice for each diagram. A relationship that has attributes shows a paperclip with their count on its label (point
  at it for their names). Tick **Relation attributes** to draw them instead in a small box hung off the label by a
  dashed line, as a UML association class: the relationship's name, then one row per attribute with its type and the
  key and required marks, as on the cards. The box follows the attribute choice: **Names only** leaves out the types,
  and **Keys only** shows no box (a relationship has no key of its own; its ends identify it). It sits below the label,
  beside the line where the label is on an upright stretch, and follows the edge when you move cards; clicking it
  selects the relationship. Turning it on moves nothing: run Auto-layout to make room for the boxes. Export to SVG or
  PNG includes them. It is off until you tick it. **Minimap** shows or hides the small map at the canvas's lower right
  corner; it is on until you untick it, and the choice is kept the same way.
- **Reference data**: the reference types and their rows. The Reference data explorer is the screen's list: the types
  nested by category with a count on every group, and the explorer's search operators (`*` contains, `^` starts with,
  `~` like with `%`, `=` equals); its **…** menu has **Types A to Z (no categories)** for one flat list. Clicking a
  type there opens it here. A type's rows live in a seed named after it, and a type's only seed (whatever its name) is
  not listed under the type: the type row is its rows, and that rows file is renamed with the type. A type with several seeds (demo rows, test rows) lists them under it, each with its row
  count; a seed there has **Open**, **Used**, **Add to favorites** and **Delete**, but no **Move to domain…** (a
  reference type has no domain) and no **Rename** (it is renamed with its type). Right-click a type (also Shift+F10) for
  **Duplicate**, **Rename** (a dialog with **Name** and **Display name**; the type's only seed, whatever its name, or of
  several the one named after the type, takes the new name), **Move to category…** (when the project has no categories yet, the dialog says
  to add them under Settings › Categories and has **Open Settings › Categories**), **Set storage…** (opens the Storage
  tab), **Export CSV**, **Convert to enum…** (when the type has no fields of its own and its codes are identifiers: rows
  become members and the fields that used the type use the enum) and **Delete…**, which is refused while a field uses
  the type and otherwise deletes the type with its seeds; each is one change that undo reverses. The Reference data
  explorer's row menu offers the same actions except Export CSV (the Rows tab has it), plus **Apply stereotype…**,
  **Tag…** (both for every selected type at once) and **Add to favorites**. When the explorer is collapsed or shows
  another view, the screen shows the same list on its left (with a flat **A to Z** option). Ctrl+1 to Ctrl+5 pick a tab
  and `/` focuses the type search. The header shows the type's display name, then its name, its row count and how many
  fields use it. For the selected type, five tabs; the tab you pick stays when you select another type:
  - **General**: the type's **Name** (the identifier templates and files use: letters, digits and underscores, not
    starting with a digit, such as `UnitOfMeasure` or `car_models`; it commits on Enter or when you leave the field,
    renaming the type's seed with it, one undo step), **Display name** (what lists and headers show), **Plural name**,
    **Description**, **Category** (a list), **Stereotypes** and **Tags** (chips: the **add…** list adds one, the × on a
    chip removes it). These are the same controls the inspector shows for an entity, and each change is one undo step.
    When no stereotype applies to reference types, Stereotypes says so and points to Settings › Stereotypes. A
    reference type has no domain: the category groups it. With two or more declared locales, a collapsed
    **Translations** section below translates the display name, plural name and description, as in the inspector.
  - **Fields**: the built-in `code`, `label` and `description` (names fixed; code's type, length and pattern editable,
    label's length editable; the description is text of any length), then your own fields in the attribute grid. A code
    is a string by default, or an integer (`int16`, `int32`, `int64`) or a `uuid`; a uuid code is written lowercase with
    hyphens (the grid lowercases what you type; error MQ7013 reports any other form). Label and description are marked
    as translated: each locale can translate them. Every field has a **Display name** and a **Description**, saying what
    the field means: `code` and `label` in their own columns of the built-in table, your fields in the attribute grid's
    last two columns (a description edits in a text area where Shift+Enter adds a line; one kept in a separate file is
    named, not edited). The built-in `description` column's text is fixed. The Rows grid's header shows each field's
    display name (else its name), with the name and the description as its tooltip, and the row editor shows the
    description under each field's label. With two or more declared locales, a collapsed **Translations of the
    fields** section below the grid has one table per locale: a line per field (`code`, `label`, then yours) with its
    display name and description in that locale, the default text as the placeholder, a **stale** marker and
    **Confirm** as in the Translations section.
  - **Rows**: the columns are code, label, description, then your fields. A description may span lines: while you edit
    it, Shift+Enter adds a line. Hovering a cell shows its whole text. With one declared locale the status bar says how
    to translate labels and descriptions (declare a second locale under Settings › Locales), with **Open Settings ›
    Locales** beside it; with two or more, each locale's label and description columns sit side by side.
    The grid is a spreadsheet over the type's rows. Arrows move; Enter or F2 edits, Enter commits and moves down, Tab
    commits and moves right, Esc cancels; Ctrl+Enter inserts a row below, Ctrl+D duplicates one (with an empty code),
    Delete clears cells, Ctrl+Delete deletes rows, Alt+Up and Alt+Down move rows; Shift+arrows select a range, Ctrl+C
    copies it as tab-separated text and Ctrl+V pastes such text, adding rows past the end; Ctrl+F finds; Ctrl+1 to
    Ctrl+5 switch tabs; `/` goes to the type search. **Import CSV** shows what a file adds, changes and removes before
    you apply it as one change you can undo; **Export CSV** downloads the rows (`@id`, `@code`, `@label`,
    `@description`, then the fields by name).
    **The row editor** shows one row in full, in a panel beside the grid: Shift+Enter opens it on the active row, as do
    a double click on a row's number and the button that shows beside the number of the active row or the row you point
    at (**Open row N in the row editor**). It has one labelled control per column, with the field's description under
    its label: a text area for text (it grows with the text), a picker for a relationship end. **Save** (Ctrl+S) writes
    every change of the row as one change you can undo; **Cancel** (Esc) closes it without writing. The arrow buttons
    at its top (Alt+Up, Alt+Down) save the row and show the previous or next one. Drag its left edge to make it wider
    or narrower. Translations typed in a locale column are saved to that locale apart from the row, one save per
    locale with every changed field of it, and undo does not reverse them.
  - **Used by**: every attribute whose type is this reference type, with its Many and Required badges; click one to go
    to it. Entities and other elements are grouped by kind and domain ("Entity · Billing"); a reference type's field is
    grouped by the type's category ("Reference type · Measurement"), or under **Reference types** when the type has no
    category.
  - **Storage**: a line above the table says what a storage strategy is: how the packs store the type's codes in a
    database (for example as a lookup table or a check constraint). The project declares its strategies in Settings › Conventions
    (`referenceData.strategies` in the project settings) and may choose a default for every type there; a database's
    settings can choose another. The table has one row for **All databases** and one per database. **Strategy in use** names the
    strategy and where it comes from (**from this type**, **from the database** or **from the project**), or says the
    packs decide. **Set for this type** offers **Use the default (…)**, naming what the default is, **Let the packs
    decide** (no strategy: the templates choose), then each declared strategy by its name; a chosen strategy's
    description shows under it, with its options.
    **Stored in a table**, under it, is optional: per database, the table file that holds the type's rows. Choosing a
    table maps each field (Code, Label, Description, the type's own fields) to the column named like it; change any of
    them, and add **constant columns** (a fixed value on every row, such as a column naming the type, when several types
    share one table). A database with a table shows **Table <name>** as its strategy in use: the table wins over the
    strategy there. Validation then counts the type's rows as the table's rows: a table seed's foreign key into the table
    may name a code, a table seed of the table may not repeat one where both are loaded, and the binding itself is checked
    (MQ7117 to MQ7120: a table file of its database, a code column, a key made of the code column and the constants, every
    NOT NULL column filled). The database's seed data lists the type's rows first in the table (source `list`).

  **New reference type** asks for the name (letters, digits and underscores, not starting with a digit, such as
  `UnitOfMeasure` or `car_models`; no case is required), display name, category and **Stored as**: **Let the packs
  decide** or one of the strategies the project declares, by its name (the example packs' `lookup-table`, `check` and
  `native`), with the chosen one's description under the list, in the Storage tab's words. `check` is preselected when
  the project declares it; the choice applies to every database, and the Storage tab sets it per database.
  `maquettiste init` declares the three strategies the sql-ddl starter builds; a project that declares none sees
  **Declare the standard storage strategies** under Settings › Conventions, one click away. The Storage tab's
  **Preview output** lists the units of the enabled packs that render once per database (a unit whose name mentions
  seed is picked first), names the unit and the database it renders, and shows that unit's output for the chosen
  database without writing it, narrowed to the statements for the type. When the unit does not render for that
  database (its scope or filter leaves it out, its pack is disabled…), the preview says why in the engine's words, with
  the preview's own message under **Message from the preview**. Hovering a type in the list shows its first codes. When
  a type has several seeds, a picker beside **Import CSV** and **Export CSV** chooses the seed. Removing a field also
  removes its column from the type's seeds, in the same save (one undo step).

  **Where reference data is translated** (two or more declared locales; nothing of it shows with one): the type's
  display name, plural name and description in the General tab's **Translations** section; each field's display name
  and description in the Fields tab's **Translations of the fields**; each row's label and description in the Rows
  grid's locale columns (the content locale's, or every locale's with **All locales**), or in the row editor's locale
  fields. The translation queue under Settings › Locales lists all of them too. Every translation is optional: a
  missing one shows the fallback text, never a warning. Validation only counts missing texts per shard as a note
  (MQ7204, severity info); MQ7205, one entry per missing text, is off unless Settings › Validation gives it a severity.

  To use a reference type as an attribute's type, open the attribute's **Type** cell: the list has sections (Recent,
  Built-in, Custom types, Enums, Reference data, Value objects) and one search across them. Each reference type shows
  how it is stored beside its name, for example `Country · check` (`packs decide` when no strategy is chosen; `+1`
  when one database is set otherwise). **Many** (Alt+M) makes the
  attribute a collection of codes and **Required** (Alt+R) makes it required; the cell then shows `→ Unit of measure`.
- **Domains, tags and categories**: opening a domain row (Enter, a double click, or the row menu's Open) opens the
  **domain editor**: General, then the domain's own **Tags** and **Categories**. Tags and categories exist globally
  (Settings) and per domain; a domain's apply to it and the domains nested under it, and its tabs list the ones it
  inherits ("from Billing", "global"). The domain's vocabulary is created with the first tag or category you add.
  The tag and category pickers and the explorer's filter chips offer the global entries plus those of the element's
  domain and its enclosing domains, nearest first; an entry from a domain names it ("ledger · Billing"). With a
  domain chip on, the filter offers that domain's chain; without one, every vocabulary. A tag or category used
  outside its domain (MQ2008), or a domain key that the global vocabulary or an enclosing domain already declares
  (MQ3021), shows in Problems with a **Go to** button that opens the element, or the domain's Tags or Categories tab.
- **Databases**: each database with its schemas and, in each schema, its tables, views, sequences, routines, database
  types and SQL objects, and the database's queries (a query has no schema). The database side is a database manager of its own: it shows tables, never the
  entities of the Domain model (how an entity reads and writes a table is set on the entity's side). Expanding a table
  loads its folders: **Columns** (type, PK and FK markers), **Primary key**, **Unique constraints**, **Indexes**,
  **Foreign keys**, **Checks**, and **Referenced by** when another table's foreign key points at it. Clicking a table, or
  anything under it, shows it in the inspector (see "The inspector: one subject at a time" below). Enter, a double click
  or the row menu's **Open** opens the table in its **table editor**, whatever the table: a folder opens the editor on
  its tab, and a column, key, index or check opens it on its tab with that row picked (a **Referenced by** row opens the
  other table's editor on its foreign key). While an editor shows, a click on a table or one of its rows moves the
  editor to it. A table's row menu offers **Open**, **Show in Database screen**, **New column**, **New unique
  constraint**, **New index**, **New foreign key** (it opens the foreign key dialog, to pick the referenced table and
  columns) and **New check**, and **Rename** (F2 too; a table not stored as a file yet is stored first); a table file also
  has **Used**, **Add to favorites** and **Delete** (its delete plan first, as anywhere else). A folder offers its own New
  (the Primary key folder **New primary key** when the table has none); a column, key, index or check offers **Rename**
  (F2 too) and **Delete** (see "Deleting a column or a key" below). Each of these is one change, one step Undo takes back,
  and a new part opens picked on its tab. A view,
  sequence, routine, database type or SQL object row opens its editor the same way.

  The **Database screen** shows the table diagram of one database, a list with a filter (the first 300 matches) whose
  chips **Tables**, **Views**, **Sequences**, **Routines**, **Queries**, **Types** and **Objects** pick what it lists (each with its
  count), a dialect selector, a **New** menu, and a live DDL preview for the selected table or the picked object. The
  preview renders the enabled pack that has a unit rendered per database (a unit named schema or table first; with a table
  selected, that pack's unit for each table; with another object picked, its unit for each view, each sequence, each
  routine, each database type or each sql object), names the pack and unit in its header, and says so when no enabled pack
  has such a unit. A pack's unit for an object may write nothing for it (the sql-ddl pack writes an object's own script
  only when its **objectScripts** parameter is on): the preview then says so in a line above and offers the whole
  database's script, which creates it. The whole database (nothing picked, or that fallback) renders every table, so it
  renders only when you click **Preview the whole database**; after that it follows the model while a render takes under
  a second, and a slower one is marked **Out of date** with **Preview again**. A picked table or object renders at once. The diagram has most of the screen: the list starts narrow and the DDL preview
  starts hidden behind the slim strip at the right edge (click it, or press Alt+Shift+D, to open it). The Tables list and
  the DDL preview each hide from the button in their header ("Hide tables list", "Hide DDL preview") or with Alt+Shift+L
  and Alt+Shift+D on this screen, come back from the slim strip they leave at the edge or the same shortcut, and resize
  from the line between them and the diagram (a drag, or the arrow keys once it has focus); the palette has "Toggle
  tables list" and "Toggle DDL preview". Like the other panels, what you hid and the widths you chose stay after a
  reload, and "Reset layout" goes back to the defaults (the list shown, the DDL preview hidden). A database of
  more than 300 tables is not drawn whole: with no table selected the screen says "<n> tables are too many to draw at
  once" and keeps the list and the DDL preview of the whole database; pick a table and the diagram draws it with the
  tables its foreign keys connect it to, in both directions (at most 300, the header saying how many more were left out).
  A database diagram's table positions and its pan and zoom are kept in your browser (there is no diagram file for a
  database yet); a table added later is placed beside a table its foreign keys connect it to, or under the drawing,
  without moving the others.

  **Tables that are not table files yet.** A model made before table files were the rule may still have tables that the
  conventions lay out, with no file of their own (or with a small file holding only a few adjustments). They show and
  work like every other table, and the Database screen says so once, at the foot of the diagram: "5 tables are not stored as
  table files yet. Store them as files to edit every part of them." **Store as table files** checks the change first,
  then writes one table file per table, holding every column, key, index and foreign key the table has (a file that held
  adjustments becomes the table's file and keeps its id), in one step that Undo takes back whole. You do not have to use
  it: the first edit of any part of such a table (a column's cell, a key, an index, a check, the comment, a property)
  stores that table as a file first and then makes the edit, says "customers is now stored as a table file", and Undo
  takes both back at once. Undoing a store is safe for your migrations: the database's schema snapshot remembers the key
  each table had before it was stored, so neither the store nor its undo (nor a redo) reads as dropping and creating the
  table in the next migration. Storing the table again after an undo (a new store, not a redo) takes back the ids it had
  when it was first stored (the table's, its columns' and its key sequence's), so the next migration holds only what really
  changed in between, such as a column you added and then undid. And the store checks that nothing it changes was saved by someone else meanwhile (it is
  refused then, and nothing is written), so its undo never puts back an older version. The table's JSON tab shows the whole file from then on. A table editor or inspector showing a
  table that is not a file yet also has **Store as a table file** for that one table. A few tables cannot be stored yet
  (a table linking two others for a many-to-many relationship, and a table holding a list of values); **Store as table
  files** leaves them out of its count (its tooltip says so), their columns still edit, but their keys and constraints are
  set by the model and say so.

  **The database diagram.** Each table is a card: its schema-qualified name, its column count, and one row per column
  with its markers (a key for the primary key, a link for a foreign key, a fingerprint for a column that is unique on its
  own, an asterisk for not null; hover a marker for its name) and the dialect's native type. The diagram shows tables
  only: a table not stored as a table file yet looks like any other. The toolbar's **Display** menu picks **All columns**, **Keys only** (primary key, foreign key and unique columns) or **Names only** (the table names),
  and turns the minimap on or off; your browser keeps the choice. **Auto-layout** arranges the tables again; dragging a
  card moves it, and positions are kept as described above.
  - *Create a foreign key by dragging.* Hover a column row: a dot shows at its right edge. Drag it onto a column of
    another table (or of the same table, for a key that references its own table), or onto a table's header. The
    **New foreign key** dialog opens with the dragged column paired with the column you dropped on (or with the dropped
    table's primary key; one pair per key column for a composite key). Change a pair, **Add column pair** for a
    composite key, or **Add column** to add a column to the table, typed like the column it references and named after
    the referenced table (`invoice_id` for `invoices.id`). The name follows the project's foreign key naming
    convention (Settings > Conventions, `fk_{table}_{columns}` by default) until you type another; **On delete** and
    **On update** take No action, Restrict, Cascade, Set null or Set default, and **Deferrable** when the key is checked
    (not deferrable, the default; per statement; or at commit; on SQL Server and MySQL, which check every key on each
    statement, a note says the DDL leaves it out, MQ4056). The referenced columns must be the referenced table's primary key or
    one of its unique keys (a unique constraint, or a unique index without a filter except on Oracle), each column once; on
    MySQL some key or index of the referenced table must also start with them in the order the pairs name them: anything
    else is refused, as the database would (MQ4059). Dropping on one column of a composite key references the whole key, the
    dragged column in the dropped one's place. A column whose native type differs from the one it references is pointed
    out; it is not refused. **Create** writes the key into the table's file, one undo step. The same dialog opens from
    **New foreign key** in the explorer and from **Add foreign key** on the table editor's Foreign keys tab. Dragging from a table's header starts the same dialog with the columns to choose. From the keyboard, Tab to a
    row's dot (or the header's) and press Enter: the dialog opens with that column and the referenced table to pick.
  - *A table that is not stored as a table file yet* (see above) is stored as one first: the dialog says so, and Create
    stores the table as a file, then writes the key into the new file (its columns found under the ids the store gave
    them), in one undo step ("invoice_lines is now stored as a table file", then "Foreign key ... created."). Undo puts
    the table back as it was; Redo stores it again with the key.
  - *Foreign keys on the diagram.* Each key is a line between the two tables, from the row of its first column to the row
    of the column it references when both rows show (else between the headers), on the sides that face each other. Its
    ends are crow's feet: at the referencing table, many (or zero or one when the key columns are unique); at the
    referenced table, exactly one when every key column is not null, else zero or one. Hovering a line shows the key's
    name and a tooltip with its columns, rules and ends. A click selects it and shows the key alone in the inspector,
    under its table's breadcrumb, where every field of it edits (columns, referenced table and columns, rules,
    deferrable) and **Delete** removes it; a double click (or **Edit in the dialog…** in the inspector) edits it in the
    same dialog as a new key (**Save**), which keeps what the dialog does not show (its comment, properties and anything
    else in the file). Delete on a selected key asks first, then removes it from the table's file (a relationship's
    mapping that named the key no longer does). Each is one undo step; the key's columns stay.
  - *Tables.* **New table** in the toolbar, or a double click on an empty part of the diagram, opens the New table dialog;
    a table created from a double click lands where you clicked. Delete on a selected table opens its delete plan, as
    the explorer's Delete does (a table not stored as a table file yet cannot be deleted from here).

  **Deleting a column or a key.** Delete on a column (the Columns tab, the explorer, the inspector), the primary key, a
  unique constraint, an index, a foreign key or a check works as a database manager does: a column goes with every key,
  constraint and index that holds it, whole (a composite primary key, unique constraint, foreign key or index; an index
  that includes it or whose filter reads it; a check on it or whose expression reads it) and with the table's own
  foreign keys to it. Before anything is written, a plan lists what else goes when there is more than the part itself:
  other tables' foreign keys to a key that goes (a key that loses a column goes whole; a foreign key without referenced
  columns references the primary key), and how many storage bindings follow ("2 storage bindings follow": a relationship's
  mapping that named a foreign key that goes, a binding's fields, constants, listed columns and soft-delete column that read
  the column; **Files** lists their files, and the plan never names what they belong to). A query whose references resolve to
  the column keeps the delete from happening (change the query first): each reference's alias is followed to its source (a
  table, or an entity bound to it; without an alias, the table's own name), and the column matches by its name in any case,
  its id or an attribute bound to it, nested queries included. Listed to check by hand: a query that may read it (a reference
  without an alias while the query has other sources, an SQL expression that names it), a view whose body names it or returns
  `*` from the table, a computed column or default that reads it, and every routine and SQL object whose text names it.
  **Delete** then changes everything in one batch and one undo step; a delete that takes nothing else goes at once. The plan
  is written as it was read: if any document it changes was saved since (another tab, another person), nothing is written and
  the notice says to ask again for the new plan. The primary key, a unique key or a unique index goes the same way, with the
  foreign keys that reference it. A table not stored as a file yet (the one the part is on, or one whose foreign key goes with
  it) is stored first, before the plan is made, so the plan shows exactly what Delete writes; the store and the delete are one
  undo step, and **Cancel** (or a plan that cannot be carried out) takes the store back, leaving nothing in the history.

  **Renaming a column.** A column's new name (the grid, the inspector, the explorer's Rename) is written where the table
  names it in SQL: its checks' expressions, its indexes' filters and expressions, its computed columns and its per-dialect
  defaults; in the bodies of the database's views that read the table; in its queries, where a reference's alias leads to the
  table (`o.order_number`, nested queries included) and in their SQL expressions when the table is the query's only source;
  and the storage bindings that name the column by its name follow (the notice says how many, never whose). SQL text is read
  per dialect (MySQL's `"…"` strings and backslash escapes, PostgreSQL's `E'…'` and `$$…$$` strings, SQL Server's `[a]]b]`,
  names in any script) and only columns are rewritten: never text in strings or comments, a function call, a type, or a
  table, an alias or a qualifier of the same name (`JOIN customer ON customer.id = o.customer` becomes `… = o.customer_id`).
  A view whose body returns the column under its own name (`SELECT email`) while its column list is off gets
  `SELECT mail AS email`, so the view's column and what reads it keep their name. All of it is one save and one undo step,
  and the notice says where the name was rewritten. Left as it is and listed to check by hand: a name that is also an SQL
  keyword; a text that also uses the name for a table, an alias or a qualifier while some use of it stands bare; a view that
  reads another table with a column of the same name, or returns `*` without a column list (its column would change name);
  a query's reference without an alias that another source may hold; and every routine and SQL object whose text names the
  column. Renaming a view's declared column (the view editor's Columns tab, or its JSON) renames it in the view's body too
  when the Column list option is off (the alias that names it, or `AS` added; a body that does not name it plainly is listed
  to check), and in the bindings that read the view, in the same undo step; a query's column renamed is followed by the
  bindings that read it the same way. Renaming a table (its General tab, the explorer) lists the views, queries (those that
  read it without an alias, so their references say its old name), routines and SQL objects that still name the old name.

  **Columns.** Under the diagram, the **Columns** panel lists the selected table's columns in a grid: Name, Type,
  Length, Prec. (precision), Scale, Native, Null, Default, Comment and Description, with key and foreign key markers.
  Arrow keys move, Enter or F2 edits (Enter again saves), Escape cancels, Tab moves right, a click or Space toggles Null, and a
  description edits in a text area where Shift+Enter adds a line. Each saved cell is one change of the table's file you
  can undo. Clearing Native goes back to the dialect's type map. The Comment column shows the comment the database gets:
  an explicit comment, else (with the **comments** convention, on by default) the column's description. The panel hides
  from the button in its header ("Hide columns"). Type, Length, Prec., Scale and Native are the column's physical type,
  yours to set for every table. A foreign key column follows the column it references on its own (its cells say
  "Follows the referenced column"); you can still set its type, and when it then differs from the referenced column it
  is MQ4005, listed in the Problems panel at once (its row opens the Database screen on that table with the column
  picked). While the model has such an error the Database screen keeps the tables as they last resolved, with the errors
  above the diagram, so you can fix the cell or undo.

  **The inspector: one subject at a time.** On the Databases side the inspector shows the picked table, or one part of
  it. For the table, its header names the table and its file (or "not stored as a table file yet"), the save status,
  **Open the table editor**, **Open in the Database screen** and Delete when the table is a file; **Properties** edits the
  table's own fields in its file (name, display and plural names, description, category, stereotypes, tags, schema,
  comment, its custom properties and its property bag), **JSON** shows the file (or, before the table is a file, the
  table as resolved, read-only, with **Store as a table file**), and **Used** lists what of the database references the file
  (other tables' foreign keys, views, routines, queries, SQL objects; an entity bound to it shows on that entity's Storage
  tab, not here, as on every database-side element's Used list). Pick a
  column (in the grid, the explorer or the table editor), a key, an index, a foreign key or a check, and the inspector
  shows that part alone, under a breadcrumb such as **billing.customers › email**: its table part (tooltip "Back to the
  table") returns to the table. A column shows its Name, Type, Length, Precision, Scale, Native type, Nullable, Default,
  Comment and Description (and "Follows the referenced column customers.id (uuid)" for a foreign key column), its
  DDL facets (**Text encoding** and **Fixed width** where its type has them, **Collation**; see "What a table can say"
  below), how it gets its values (**Generated by**: nothing, **Identity** or **A sequence**, the database's sequences to
  pick from; under **Identity**, **Identity seed** (the first value; empty, the database's 1), **Identity increment** (the
  step, not 0; empty, 1) and **Generated always (an insert cannot give a value)**, with a note when the database's dialect
  leaves some of them out (MQ4056, a warning: a DDL feature the database's dialect lacks, left out of the DDL; what each
  dialect writes is under "Identity options" in "What a table can say");
  **Computed from**, an SQL expression, with **Stored** or virtual; **Default SQL** per dialect, a row for the
  database's dialect and one for any dialect; **Default constraint name**), what does not fit together said
  under them (a sequence not picked, an identity on a type that is not an integer, a computed column with a default or a
  generation), then its Stereotypes, Tags and property bag, each saved on Enter or when you leave it, one undo step each,
  and **Delete column** (its delete plan, as above). A key, an index, a foreign key or a check shows the same fields as
  its row in the table editor, its problems, and **Delete**: an index also its **Index columns**, a unique constraint
  **Nulls not distinct**, a foreign key **Deferrable** (with a note when the database's dialect checks every key on each
  statement), and a check its **Column**.

  **Creating a table, a view, a sequence or another database object.** A database's New actions are **New schema…**,
  **New table…**, **New view…**, **New sequence…**, **New routine…**, **New query…**, **New database type…** and **New SQL
  object…**. They are on the database row's menu, on the **+** button of the Databases explorer while the database or
  anything inside it is selected, and on the Database screen's **New** menu (for the database it shows). A schema row's
  menu offers every one but New schema… and New query… (a query has no schema) in that schema, and the Tables, Views,
  Sequences, Routines, Types, Objects and Queries folders offer the one they hold. The palette has the same actions while
  the Database screen is showing. Each dialog asks for:

  - **Name**: letters, digits and underscores, not starting with a digit, and not already used in the same schema:
    tables, views, sequences and database types share one set of names, while routines and SQL objects each have their
    own; a query's name is not used by another query of the database.
  - **Schema**: one of the database's schemas; the default schema is picked first. A query has none.
  - For a table, **Start with an id column (int64, primary key)**, ticked by default, which gives the table its first
    column and primary key.
  - For a view, **Dialect** (the database's own first, **Any dialect (*)** for SQL every dialect runs, or another) and
    **Body**, the SELECT the view runs, prefilled with `select 1 as id` for the dialect.
  - For a sequence, **Type** (int16, int32 or int64; int64 by default), **Start** and **Increment** (both 1 by default;
    the increment cannot be 0).
  - For a routine, **Routine kind** (**Function**, the default, or **Procedure**), for a function what it **Returns** (a
    built-in type, int32 to start, or nothing), then **Dialect** and **Body** as for a view, the body prefilled with a
    small block for the dialect (a function returns 0, a procedure does nothing).
  - For a database type, **Type kind**: **Domain** with its **Base type** (string to start), **Enum** with its
    **Members** (the labels, separated by commas, each once), **Composite** (it starts with one string field, `value`)
    or **Range** with its **Subtype**.
  - For a SQL object, **Object kind** (what it is, in your words: trigger to start, with suggestions such as grant or
    extension), **Runs** (**After the routines and views**, the default, or **Before the types and tables**), then
    **Dialect** and **Body**, the statements, run as written.
  - For a query, **From** (a table or view of the database) and **Alias** (the first letter of each word of the source's
    name: `i` for invoices, `il` for invoice_lines). The query starts valid: its select list holds the source's first
    column. A query is the database's: its rows are an ad hoc shape, and an entity reads through it from the entity's
    Storage tab (a binding whose source is the query).

  **Create** saves the new file in one step (Undo removes it), shows the Databases explorer and opens the element's editor.
  The editors have text tabs:

  - **Table** (every table, stored as a file or not yet): **General** (name, display names, description, category,
    stereotypes, tags, schema, comment, custom properties and property bag); **Columns** (the column grid, with **Add
    column** (Ctrl+Enter), which adds a nullable string column named `column_1`, `column_2`…, and **Delete the selected
    columns** (Ctrl+Delete); the grid selects many rows, copies, pastes from a spreadsheet, moves rows with Alt+Up and
    Alt+Down or the handle, and duplicates rows with Ctrl+D, the same way as the attribute grid; a pasted name over an
    existing column is left out, because a rename also updates what uses the name, and a column the table's file does not
    list stays as it is, with a notice; several columns are deleted together (a confirm lists what else goes with them) only when nothing outside the table
    depends on them, else delete them one at a time to see the plan; deleting a column also takes the keys, indexes and checks that hold it, whole, with its plan
    first when more goes; the picked column's other settings are edited in the inspector: **Text encoding**, **Fixed
    width**, **Collation**, **Generated by** (with **Identity seed**, **Identity increment** and **Generated always** for
    an identity), **Sequence**, **Computed from** and **Stored**, **Default SQL** per dialect, **Default constraint
    name**); **Primary key** (its name, columns and Clustered); **Unique constraints** (name,
    columns and **Nulls not distinct**, which makes two rows with nulls in its columns conflict: PostgreSQL 15 and later,
    the other dialects leave it out, MQ4056); a picked primary or unique key has **Without overlaps** in the inspector,
    which makes it a temporal key (PostgreSQL 18 and later); **Indexes** (name; the columns in key order, each with its order, ascending
    or descending, and a move earlier and later, any column either way; **Include** columns; **Unique**; **Method**; and
    **Where** for a partial index; a picked index row shows its **Index columns** beneath it, described below, and the
    inspector its **Storage parameters** for the database's dialect, the method's names offered as you type);
    **Foreign keys** (name, columns, the table it references, picked from the
    database's tables, the referenced columns, which are that table's primary key when none is picked, and **On delete**
    and **On update**, no action by default, and **Deferrable**: not deferrable by default, or checked per statement or
    at commit; on SQL Server and MySQL, which check every key on each statement, it says so and the DDL leaves it out,
    MQ4056; a picked key whose on delete is Set null or Set default, on two columns or more, shows **Columns set on delete** in
    the inspector: none picked sets every column of the key, pick some to keep the others, such as a tenant column; outside
    PostgreSQL a note says the DDL leaves the list out and sets them all, MQ4056; and **Period**, for a key to a temporal
    key); **Checks** (name, the **Column** it constrains, or the table, and the expression for the database's dialect
    and for any dialect); **Exclusions** (each exclusion constraint with its name, **Method**, **Checked** (when it is
    checked), its elements, each a column or an expression with an operator class and an **Operator**, **Add column** and
    **Add expression**, the **Where** predicate, and the constraint as the DDL writes it); **Storage** (the storage
    parameters for the database's dialect, a value typed as a number or true/false saved as one, what the table's
    stereotypes give it listed above with their stereotype, struck through where the table overrides one; then
    **Partitioning**: **Partitioned by** a strategy, its **Partition columns**, and the partitions, each a name and the
    bounds after FOR VALUES, with **Add partition** and **Add default partition**; a primary or unique key that lacks a
    partition column is said in place, MQ4066); **DDL** (the table's create script, from the DDL preview's unit for one table); **References** (the foreign
    keys of other tables that point at it, each opening that table on its foreign key, and what else of the database uses the
    table's file);
    and **JSON** (the whole file). Each part tab has its **Add** button and a delete button per row; a key's columns are
    picked from a list of ticks and always keep one; a new constraint or index is named after the table and its first
    column (`uq_orders_id`, `ix_orders_id`), and a name typed over replaces it. A row you click is picked: the inspector
    shows it alone, and a row's problems show under it. Every change is one save of the table, one step Undo takes back.

    **Index columns** (beneath a picked index row, and in the inspector's index section) lists the index's columns in key
    order, each a column or an expression; the ƒx button beside an index's columns adds an expression column (a functional index, such as
    `lower(email)`), written per dialect like a check: one text for the database's dialect and one for any dialect (`*`);
    a dialect with neither leaves the index out. SQL Server indexes no expression (MQ4056, the index is left out: index a
    computed column instead); MySQL takes one from 8.0.13, MariaDB not at all. **Operator class** (PostgreSQL) indexes
    a column or expression with a class of its own, such as `gin_trgm_ops` for a trigram index or `vector_cosine_ops`
    for a vector index; the other dialects leave it out (MQ4056). **Prefix length** indexes only the first
    characters of a column; a typed value that is not a whole number from 1 is said in place and not saved (MySQL, which needs one for a text or blob column: without it the index is left out, MQ4056);
    the other dialects leave it out (MQ4056).
  - **View**: **General** (name, marks, schema and comment, then the **DDL** section: **Column list (CREATE VIEW names the
    Columns tab's columns)**; **With check option**, so an insert or update through the view must satisfy its WHERE
    (SQLite, and a materialized view, leave it out, MQ4056); **Materialized**, a view that stores its rows (PostgreSQL and
    Oracle; the other dialects create a plain view, MQ4056; refreshing it is the application's); **Security invoker**, so
    the view reads its tables with the caller's rights and row-level security applies to the caller, and **Security
    barrier** (PostgreSQL; the other dialects and a materialized view leave them out, MQ4056); **Depends on** (below);
    and **Found in the body**, read-only: the other views whose names the body uses, which the scripts create first and
    drop after without your naming them), **Body** (one SQL editor per dialect the view has a body
    for; typing marks it **Unsaved**, and it is saved when you leave the editor, press Ctrl+S or click **Save**; **Add
    dialect** adds a body for another dialect, starting from the first one's text, and the bin removes one, a view
    keeping at least one), **Columns** (the columns the view returns, optional: name, type and Null, with **Add column**),
    **Code generation** and **References**.
  - **Sequence**: **General** (name, marks and schema), **Definition** (Type, Start, Increment, Minimum, Maximum, Cache and
    **Cycle**; each number is saved on Enter or when you leave it, and an empty one is left out: Start and Increment then
    count from 1, Minimum and Maximum are the type's, Cache is the database's), **Code generation** and **References**.
  - **Routine**: **General** (name, marks, schema and comment), **Definition** (Routine kind, **Language**, empty for the
    dialect's own, **Security**, the caller's or its owner's rights, **Deterministic**, **Volatility** for a function
    (empty follows Deterministic), **Settings**, the parameters set while it runs (`search_path`, which a
    security-definer routine should set, MQ4063), what it returns under **Returns**:
    **Nothing**, **A single value** with its type, length, precision, scale and native type, or **A table** with a grid of
    its columns, and **Depends on**), **Parameters** (a grid of name, type, length, precision, scale, native type, mode and
    default, with **Add parameter** and, per row, move up, move down and delete; the type is a built-in type or one of the
    database's types, and a native type replaces what the type gives), **Body** (one SQL editor per dialect, as a view's),
    **Code generation** and **References**.
  - **Database type**: **General** (name, marks, schema and comment), **Definition** (the **Type kind**, then only what that
    kind uses: a domain's **Base type**, length, precision, scale and **Check**; a composite's grid of fields, typed like
    parameters; an enum's labels, renamed in place, moved, added with **Add label** and deleted; a range's **Subtype**; and
    the **Native name** columns write, empty for the type's own name), **Dialects** (optional: a definition per dialect,
    the text written after the type's name, which replaces the structured form for that dialect; **Add dialect** adds one
    and the bin removes it), **Code generation** and **References**. Switching the kind drops what the old kind used and
    starts the new one with something to create (a string base, one label, one field or an int32 subtype); Undo brings
    the old one back.
  - **SQL object**: **General** (name, marks and schema), **Definition** (**Object kind**, **Runs** and **Depends on**),
    **Body** (the statements, one SQL editor per dialect, as a view's body), **Code generation** and **References**.
  - **Query**: **General**, **Sources**, **Select**, **Filter**, **Group and order**, **Parameters**,
    **SQL**, **JSON**, **Code generation** and **References**; the Queries part below walks through them.

  **Depends on** lists what must exist before a view, a routine or a SQL object, each with a button that removes it, and
  its picker adds any other table, view, sequence, routine, database type or SQL object of the same database. Every change
  in these editors is one save of the file and one step Undo takes back. The inspector shows a table as described in
  "The inspector: one subject at a time" above, a view's schema, comment and the dialects its body has, a sequence's schema and definition, a
  routine's schema, kind and comment with a line on its parameters, result and body, a database type's schema, kind and
  comment with what it is ("Enum: draft, issued, paid"), and a SQL object's schema, kind and phase with the dialects of its
  statements and how many objects it depends on. Deleting one of them goes through the delete plan like any element: a
  routine another object depends on is taken out of that object's Depends on, and a database type that types a
  parameter, a result or a field takes the routine or type that needs it along when deleted with its dependents.

  **Type checks.** What validation says about a table's types:

  - A column's native type that the database's dialect does not know is MQ4006 (warning). A native type written with
    quotes or a schema, such as `"public"."unit_of_measure"`, names a type the database defines, which Maquettiste cannot
    check: it is MQ4016 (info), reported once per type with the number of columns that use it. A native type named after
    a reference type or an enum of the model (`unit_of_measure`, `unit_of_measure_t`) is known.
  - The dialect lists hold each dialect's documented built-in types (on PostgreSQL also `pg_lsn`, `xid8`, `tid`, the
    `reg` types such as `regclass`, the multiranges and `jsonpath`) and the common extension types `citext`, `hstore`,
    `ltree`, `cube`, `earth`, `geometry` and `geography`. To use a type the list lacks, give a custom type a native type
    for the dialect (on its Definition tab): every column of that type takes it, and the name counts as known. For a
    single column, set its native type in the column grid (the Native cell). A type the database itself defines (a domain, an enum)
    is best modeled as a database type (see Routines, database types and other objects below), which a column names by
    id or name; one made by hand outside the model can be written quoted or with its schema,
    `"public"."ledger_position"`, which MQ4016 covers.
  - A foreign key column whose type, length, precision, scale or native type differs from the column it references is
    MQ4005 (error), reported on the file that sets the differing value (a table's column, or a column entry of a mapped
    table's overrides) and naming both columns and both types. A foreign key column follows the referenced column on its
    own; only a value you set on it, or on the referenced column, can make them differ. It is found while the tables are
    resolved, and every validation reports it, not only generation: the Problems panel (with its pointer; the row goes
    to the table), `maquettiste validate` in text, JSON and SARIF, and the agent server's `validate`. The same holds for
    the other findings of resolution (an over-long conventional name, MQ4001; a constraint that resolution
    leaves out, MQ4008 and MQ4009; MQ4011), which validation reports once the model has no other error.

  **What a table can say.** Besides its columns' types, nullability, defaults, identity or sequence, computed expression,
  collation and comment, a table file holds every database concept the DDL writes:

  - **Unicode and fixed-length text.** A string or text column's `unicode` asks for Unicode text (`true`: `nvarchar` on SQL
    Server, `nvarchar2` on Oracle, the `utf8mb4` character set on MySQL) or single-byte text (`false`: `varchar`); left out,
    the dialect's default applies (Unicode on SQL Server). PostgreSQL and SQLite keep every text in the database's encoding.
    `fixedLength` on a string or binary column asks for a fixed-length type (`char(n)`, `nchar(n)`, `binary(n)`). Both pick
    a variant entry of the type map (`string:unicode`, `string:ansi`, `string:fixed`, `string:fixed:ansi`, `text:ansi`,
    `binary:fixed`, ...), so `typeMaps` can change them like any other entry. Either one on a type that has no such facet
    (an integer, a decimal) is MQ4057 (error).
  - **Range columns.** A column's `type` may be `range` or `multirange`, with a `subtype` for its bounds: `int32`,
    `int64`, `decimal`, `date`, `datetime` or `datetimeoffset`, PostgreSQL's built-in `int4range`, `int8range`,
    `numrange`, `daterange`, `tsrange` and `tstzrange` and their multiranges (PostgreSQL 14 and later). Only a column
    takes them; an attribute does not. A range column without a subtype, or a subtype on another column, is MQ4057
    (error), and a length, precision or scale on one is MQ3013 (error). A default or a seed cell is the range's text
    form, a string such as `"[1,10)"`. Elsewhere a range column is stored as the dialect's text type (MQ4056, warning),
    unless `typeMaps.<dialect>` maps `range:<subtype>` or the column names its `nativeType`. Custom range types stay
    database types (`typeKind: range`). A migration converts between range types with the cast PostgreSQL has (a range
    of another subtype through its text form, a range to the multirange of its subtype directly); where none exists (a
    multirange to a range) it writes a TODO and no ALTER. Moving a column between `string` with `nativeType: tstzrange`
    and a range keyword of the same native type changes nothing in the database, and the migration writes nothing for
    it.
  - **Literal defaults.** A column's `default` is a literal, checked against the column (MQ3019, error): a string
    column's against its length, its own or else the conventions' `defaultStringLength` (255 unless set, per database
    too); a number, boolean, date, UUID or binary value against its type, as an attribute's default is. A `json` column
    takes a string of JSON text (`"{\"days\": 30}"`): an object, array, number or boolean has no literal the DDL can
    write for it, so write it as a string or use `defaultSql`. A column with a `nativeType` (a native type or a
    database type) is checked only for the kind of value its type keyword implies (a string, a number, true or false),
    since the native type, not the facets, sets the storage. A range column's default is a string. `defaultSql`, SQL
    text per dialect, is not checked.
  - **Columns that hold codes and kinds.** A table states only physical types. It never names an enum, a reference type
    or a scalar type. The type of a column's values comes from the entity side: when a binding maps the column to an
    attribute typed by an enum, a reference type or a scalar type, that type is the column's **bound type**. It is
    worked out, like a table's bound-by list. Every binding that maps the column must agree; when two bindings map it to
    attributes of different types, it has none. A column no binding maps has only its physical type. Binding an entity
    never changes storage: the bound type adds no key, no CHECK and no facet to the table, and no migration. The DDL
    comes only from what the table declares. The bound type is what validation checks: the column's type and length
    must hold the codes or values (MQ4083), a foreign key the table declares from the column must point at the code
    column of the type's bound table (MQ4084), and values written into the column (table seed cells, its literal
    default, binding constants) must be codes of the type, or an enum's stored values (MQ7014). `reference_type_usage`
    lists the column, and templates read `column.bound_type` as information; `type_of` still maps the physical type. A
    table's own checks read only the physical type. To have the database check the codes, declare a foreign key into the
    type's bound table; that key also makes a code refactor record a value map for the column. Without it, the column
    gets none and its stored rows keep the old codes. The [reference data guide](guides/reference-data-and-seeds.md#11-codes-in-a-column-of-your-own-table) walks
    through it.
  - **Removed in 0.28.0: a column's `typeRef`.** A table or stereotype file that still has it fails to load with MQ4082.
    Remove the key, and bind the column to an attribute typed by the enum, reference type or scalar type instead.
  - **Sensitive columns.** A column's `sensitive` (`pii` or `secret`) says it holds personal data or a secret, as an
    attribute's does. Say it once, on either side, and the other side shows it: a column without its own value shows the
    strongest one (`secret` over `pii`) of the attributes bindings map to it; an
    attribute without its own shows the strongest of the columns its entity's bindings map it to. A column's own `secret` makes a literal default that looks like a credential
    MQ3017, as on an attribute.
  - **Named defaults.** `defaultName` names a column's default constraint where the dialect names defaults (SQL Server);
    without it the DDL names it `df_<table>_<column>`. Migrations rename it with the column, the table or the name, and drop
    and add it on its own when only the default changes.
  - **Identity options.** A column with `generated: identity` may say `identity`: its first value (`seed`), its step
    (`increment`) and whether the database always generates the value and refuses one an insert gives (`always`, GENERATED
    ALWAYS, rather than BY DEFAULT). PostgreSQL and Oracle write all three, SQL Server writes `IDENTITY(seed, increment)`
    (its identity always generates), MySQL writes the seed as the table's `AUTO_INCREMENT` and leaves out the increment and
    `always`, SQLite leaves out all three (MQ4056 for what is left out); a column that becomes an identity in a migration
    starts after the largest value it holds.
  - **Keys and constraints.** A primary key has a name and, on SQL Server, `clustered`; unique constraints, checks and
    foreign keys have names; a foreign key has `onDelete` and `onUpdate` (`no-action`, `restrict`, `cascade`, `set-null`,
    `set-default`) and `deferrable` (`not-deferrable`, `initially-immediate`, `initially-deferred`: checked at the end of
    each statement, or at commit). With `set-null` or `set-default` on delete, `onDeleteColumns` names the columns of the
    key the action sets, and the others keep their values (PostgreSQL 15 and later: `ON DELETE SET NULL (folder_id)` on a
    key `(tenant_id, folder_id)` clears the folder and keeps the tenant); empty sets every column. A column that is not
    the key's, or the list on another action, is MQ4060 (error). A set-null that would null a column that is not nullable
    (or a set-default on one that is not nullable and has no default) is MQ4061 (warning): the DDL is accepted, but deleting a
    referenced row fails; list only the nullable columns, make the column nullable, or pick another action. A check's `column` makes it a column check: the column it constrains. A unique
    constraint's `nullsNotDistinct` makes two rows with nulls in its columns conflict (PostgreSQL 15 and later).
  - **Temporal keys** (PostgreSQL 18 and later). A primary or unique key's `withoutOverlaps` makes its last column a period
    (a range column, such as `tstzrange`): rows may repeat the other columns' values as long as their periods do not overlap
    (`PRIMARY KEY (room_id, valid WITHOUT OVERLAPS)`, one rate per room at a time). A foreign key's `period` makes its last
    column pair a period that the referenced rows' periods must cover (`FOREIGN KEY (room_id, PERIOD stay) REFERENCES
    room_rates (room_id, PERIOD valid)`). MQ4065 (error) says what PostgreSQL refuses: a temporal key of one column, a
    period key with an action other than no action, a period key to a key that is not temporal, and a key without a period
    to one that is. The other columns of a temporal key need the btree_gist extension (a SQL object, below).
  - **Exclusion constraints** (`exclusions`, PostgreSQL): no two rows may match on every element, each a column or an
    expression with its operator (`EXCLUDE USING gist (room_id WITH =, during WITH &&)`: no overlapping reservations of a
    room), with an optional `method` (gist, the default; spgist, btree, hash), operator class, `where` predicate and
    `deferrable`. Use one where a temporal key cannot say the rule: a predicate (`WHERE (NOT cancelled)`), an operator other
    than `=` and `&&`, or no key at all.
  - **Indexes** list their columns with a sort order, and may be `unique`, have `include` columns, a partial `where`
    predicate and a `method` (`btree`, `hash`, `gin`, `gist`, `spgist`, `brin`, `hnsw`, `ivfflat`, `clustered`; hnsw and
    ivfflat are the vector extension's). An index column may be an `expression` instead of a column, per dialect like a
    check (`{ "*": "lower(email)" }`: a functional index), may name an `operatorClass` (PostgreSQL: `gin_trgm_ops` for a
    trigram index, `vector_cosine_ops` for a vector index, written as it is, so it may carry its parameters), may say
    where its nulls sort (`nulls`: `first` or `last`, PostgreSQL's `NULLS FIRST` or `NULLS LAST`; unset keeps the
    direction's default, last ascending and first descending, and a value equal to it changes nothing), and may index
    only the first characters of its column (`length`, MySQL, which needs one for a text or blob column). An index's
    `storage` holds its parameters per dialect (PostgreSQL and SQL Server `WITH (...)`: `fillfactor`, `pages_per_range`
    for brin, `m` and `ef_construction` for hnsw, `lists` for ivfflat).
  - **Storage parameters.** A table's `storage` holds its parameters per dialect, written only in the DDL of a database of
    that dialect: `{ "postgresql": { "fillfactor": 90, "autovacuum_vacuum_scale_factor": 0.03 } }` is PostgreSQL's
    `WITH (...)`; SQL Server's `WITH (DATA_COMPRESSION = PAGE)`, MySQL's table options and Oracle's physical attributes are
    written the same way. A number or boolean is written as the dialect writes it, a string as SQL as it is. A stereotype
    that applies to tables can hold a `storage` profile (a high-churn stereotype with aggressive autovacuum; Settings ›
    Stereotypes, **Table storage it gives**, one dialect at a time): every table
    that carries it takes those parameters, its own `storage` overriding one, a later stereotype an earlier one. A PostgreSQL
    parameter the table or index method does not take is MQ4064 (warning, most likely a typo; PostgreSQL would refuse the
    table), and so is a stereotype with storage that does not apply to tables. A migration sets and resets what changed
    (`ALTER TABLE ... SET (...)`, `RESET (...)`, and `ALTER INDEX` without rebuilding the index).
  - **Partitioning** (PostgreSQL). `partitionBy` (a `strategy`, range, list or hash, and its `columns`) makes the table
    partitioned, and `partitions` lists the partitions created with it: each a `name` and the `bounds` that follow
    `FOR VALUES` (`FROM ('2026-01-01') TO ('2026-02-01')`, `IN ('eu')`, `WITH (MODULUS 4, REMAINDER 0)`), or `default`. A
    partitioned table takes no storage parameters, so its `storage` is written on each partition. Every primary or unique
    key includes the partition columns (MQ4066, error, with a second default partition, a default partition of a hash
    partitioned table and partitions without partitionBy). A migration creates, drops and renames partitions, and detaches
    and attaches one again when its bounds change; it cannot partition an existing table, and says so in a TODO. Partitions
    made as time goes by (a month at a time) are an operational job: set up pg_partman, or your own job, with a SQL object.
  - **Views** (their own files) have a body per dialect and their `columns`; `columnList` writes the column names in
    `CREATE VIEW`, `withCheckOption` makes writes through the view satisfy its `WHERE`, and `materialized` stores its rows
    (PostgreSQL and Oracle; refreshing them is up to the application). `securityInvoker` makes the view read its tables
    with the caller's rights, so row-level security and grants apply to whoever queries it (PostgreSQL 15 and later), and
    `securityBarrier` runs its filter before any function of the query that is not leakproof. `dependsOn` names what must
    exist before the view; the views its body names are found without it, so views are created after the views they read
    and dropped before them.
  - **Routines** (their own files) have a `volatility` (PostgreSQL: `volatile`, the default; `stable`, which reads but does
    not write; `immutable`, which `deterministic` implies) and `settings`, configuration parameters set while the routine
    runs (`SET search_path = app, pg_temp`). A security-definer routine on PostgreSQL that does not set `search_path` is
    MQ4063 (warning): a caller's schema could shadow what it names. A deterministic function that is not immutable, or a
    volatility on a procedure, is MQ4062 (error).
  - **Grants and roles** are not part of the model: roles differ from one environment to the next, and grants are written
    as SQL objects (`objectKind` grant, `dependsOn` the objects they grant on). A migration that drops and creates a view or
    routine again runs the SQL objects that depend on it again, so the grants come back (a run-once one gets a TODO
    instead); one statement per schema, `ALTER DEFAULT PRIVILEGES`, in a SQL object, grants what is created later too.
  - **What a foreign key references** is the referenced table's primary key or one of its unique keys (a unique
    constraint, or a unique index without a `where` filter; Oracle takes a constraint only), its columns in any order, each
    named once. On MySQL (and MariaDB) the referenced table also needs a primary key, unique constraint or index whose first
    columns are the referenced ones in the order the foreign key names them. Anything else is MQ4059 (error), as the
    database would refuse it.
  - **Name rules.** Two indexes or constraints that would take one name where the database keeps one namespace for
    them is MQ4068 (error), found while the tables are resolved, on given and conventional names alike: two indexes on
    the same columns (a btree and a gin) both get `ix_<table>_<columns>` unless one is named, and an index named like a
    unique key or a table collides on PostgreSQL. Names compare as the database keeps them: ignoring case, and cut to
    the identifier limit first (PostgreSQL keeps the first 63 bytes of a longer name and only raises a notice, so two
    long names that start alike collide even with MQ4001 turned off). The limit counts UTF-8 bytes on PostgreSQL and
    Oracle and characters elsewhere, and MQ4001 counts the same way. The namespaces per dialect:

    | Dialect | Shared with the schema's objects | Unique per schema on their own | Unique per table |
    | --- | --- | --- | --- |
    | PostgreSQL | indexes, and primary, unique and exclusion keys (each creates an index), with tables, views and sequences | | primary, unique, foreign, check and exclusion constraints |
    | SQL Server | primary, unique, foreign, check and default constraints, with tables, views, sequences and routines | | indexes, with the primary and unique keys' indexes |
    | MySQL | | foreign keys; checks (two namespaces) | indexes and unique keys (the primary key is always PRIMARY) |
    | Oracle | | indexes, with the keys' indexes; all constraints (two namespaces, so a key and its index share a name) | |
    | SQLite | indexes, with tables and views | | |

    The finding sits on the later of the two, in published order (schema, then table name; within a table the primary
    key, unique keys, foreign keys, checks, exclusions, default constraints and indexes), and names both. SQL objects
    are text the model does not read, so their names join no namespace; MQ4002 checks tables, views and sequences
    against each other.
  - A feature the database's dialect does not have is MQ4056 (warning) and the DDL leaves it out: a deferrable foreign key on
    SQL Server or MySQL, `ON UPDATE` or a `restrict` or `set-default` action on Oracle, `set-default` on MySQL, include
    columns outside PostgreSQL and SQL Server, a partial index on MySQL or Oracle, an index method the dialect lacks, an
    index expression on SQL Server (the index is left out), a key prefix length outside MySQL, a MySQL index on a text column
    without one (the index is left out), `nullsNotDistinct` outside PostgreSQL, a stored computed column on Oracle, identity
    options (any on SQLite, the increment or `always` on MySQL), a clustered primary key outside SQL Server, a foreign key's
    `onDeleteColumns` outside PostgreSQL (the action then sets every column of the key), a temporal key, an exclusion
    constraint, partitioning, an index operator class, index column `nulls` or a view's security options outside
    PostgreSQL, index storage on MySQL, SQLite and Oracle, a routine's volatility or settings on SQL Server, a
    materialized view outside PostgreSQL and Oracle, `withCheckOption` on SQLite or a materialized view, a sequence on
    SQLite or MySQL. A `range` or `multirange` column outside PostgreSQL is MQ4056 too and is stored as the dialect's
    text type. Migration facts outside PostgreSQL are MQ4056 too: a fact's migration keeps TODO comments where its steps
    would go (a rekey writes no DDL on any dialect, beyond creating what it adopted where it is missing) and no ledger
    rows are written (see "Migration facts"). So is a
    run-once SQL object outside PostgreSQL, which every script leaves out.

  The sql-ddl pack writes all of it for PostgreSQL, SQL Server, MySQL and MariaDB, SQLite and Oracle, and migrates every
  change: its README has the coverage table per dialect, and how each dialect's limits are handled (SQLite tables are rebuilt
  when they cannot be altered, for instance). A migration says what it cannot decide: a "Data loss" line before every
  dropped column or table, and a TODO with a query that counts the rows at risk before a column gets shorter, holds fewer
  digits (a larger scale at the same precision included), or switches from Unicode to single-byte text. It also does what a
  database would otherwise refuse: on PostgreSQL, a view dropped or given a new body takes the views that read it with it
  (dropped first, created again after, unchanged), and a unique key or unique index that foreign keys rely on is recreated
  with those foreign keys dropped before and added back after. Run each migration so it stops at its first error (a client
  that carries on reaches the `COMMIT` with part of it applied): `psql -v ON_ERROR_STOP=1`, `sqlcmd -b`, `sqlite3 -bail`
  (or the pack's `sqliteBail` parameter, which writes `.bail on` at the top of SQLite migrations for the sqlite3 shell); a
  SQLite rebuild's foreign key check and SQL Server's renames and descriptions roll the migration back on their own. Its
  `idempotent` parameter writes scripts that can run again
  (`CREATE TABLE IF NOT EXISTS`, `DROP ... IF EXISTS` and the dialect's guards, renames and column changes included on
  PostgreSQL, SQL Server and MySQL). Truncating a table is data, not schema, and
  reading a live database's tables is an importer's job: the pack does neither.

  **Schemas.** A PostgreSQL or SQL Server database can hold several schemas (namespaces such as `sales` or `ops`).

  - **New schema…** on a database (its context menu, or the New menu while a database is selected) adds one. The
    database inspector's **Schemas** section lists them with the **Default schema** marked, and renames, removes or
    makes one the default. A rename changes nothing else: tables, views, sequences and mappings point at the schema,
    not at its name. Each of these (a new schema, a rename, a removal with what moves, a new default) is one undo step.
  - **Where a table goes.** A table file says its own schema, else it goes to the default schema. When a database has more than one schema, New table and **Create tables…** offer the schema, and the
    Databases explorer groups the tables under one row per schema.
  - **Removing a schema** shows what still lives in it and asks for the schema to move it to; the default schema can
    be removed only by making another one the default at the same time. A refused schema change is MQ4015.
  - Moving a table to another schema keeps its rows: sql-ddl's migration moves it (`ALTER TABLE ... SET SCHEMA` on
    PostgreSQL, `ALTER SCHEMA ... TRANSFER` on SQL Server, `RENAME TABLE` on MySQL). Renaming a schema renames it on
    PostgreSQL; on SQL Server and MySQL the migration creates the new schema, moves what is in it and drops the old one
    (on MySQL, where dropping a schema drops what is left in it, that last step is a note). Adding and removing a schema
    creates and drops it.

  **Routines, database types and other objects.** Besides tables, views and sequences, a database holds three more kinds
  of file, each in its own folder of the database: routines in `model/databases/<db>/routines/`, database types in
  `types/` and SQL objects in `objects/`. The editor's New menu on a database creates them, and each has its editor
  (see "Creating a table, a view, a sequence or another database object" above). Each has a name, a schema (the
  default schema when it names none), a description, stereotypes, tags, a category, custom properties and generation
  hints, like a view.

  - **A routine** is a stored function or procedure (`routineKind`: `function`, the default, or `procedure`). Its
    `parameters` each have a name, a type (a built-in type such as `uuid` or `decimal`, or the id of a database type of
    the same database), optional length, precision and scale, a `nativeType` that replaces what the type gives, a
    `mode` (`in`, the default, `out` or `inout`) and an optional `default` written as SQL. Its `returns` is a single value
    (a `type` or a `nativeType`, such as `trigger`), a table (`table`, its columns), or absent when it returns nothing.
    `language` defaults to the dialect's own (`plpgsql` on PostgreSQL, `tsql` on SQL Server, `sql` elsewhere); `body`
    holds the text per dialect (or `*` for every dialect): on PostgreSQL what goes between the dollar quotes, on SQL
    Server what follows `AS`. `deterministic` (IMMUTABLE on PostgreSQL), `security` (`invoker` or `definer`) and
    `dependsOn` (the tables, views, sequences, routines, database types and SQL objects of the same database that must
    exist first) complete it. Routines are not overloaded: one name per schema.
  - **A database type** is a type the database owns (`typeKind`): a `domain` (a built-in `base` with its length,
    precision and scale, and a `check` over `VALUE`), an `enum` (its `members`, in order), a `composite` (its `fields`,
    typed like routine parameters) or a `range` (its `subtype`). A `definition` per dialect, the SQL text after the
    type's name (`AS ENUM ('a', 'b')`, `FROM nvarchar(320)`), replaces that structured form for its dialect.
    `nativeName` sets what columns write for the type when it is not the type's own name.
  - **A SQL object** is anything the model does not type yet: a trigger, a grant, an extension, a policy. `objectKind`
    says what it is in your words, `body` holds its statements per dialect, run as written, `phase` says whether they
    run `before` the database types and tables (an extension) or `after` the routines and views (the default: a
    trigger, a grant), and `dependsOn` orders it among the others.
  - **Where a SQL object runs.** `environments` lists the environments it runs in (free names such as `dev` or `test`;
    empty, the default, means every environment). An object without environments runs in the schema script, the
    migrations and its object script, as before. An object with environments runs only in the sql-ddl pack's
    `objects.<environment>.sql`, one script per name in the pack's `environments` parameter (the one that writes
    `seed.<environment>.sql`), run on every deploy after the schema script or the migrations and before the seed
    scripts. That script can run again, so every statement in it must be safe to run again: `CREATE OR REPLACE`, `IF NOT
    EXISTS`, or `DROP ... IF EXISTS` first; nothing parses the SQL to check. A changed environment object takes effect
    at the next run of its script; a removed one stays in the database until you drop it.
  - **Run once.** `apply` is `converge` (the default: the statements run wherever the scripts run the object, again when
    it changes) or `once`: the statements run one time per database, inside a guard that records the object in the
    migration ledger (see "The migration ledger"), so every script that holds it can run it and only the first does. A
    changed run-once object does not run again where it ran, as a seed row applied once is never updated. An object
    switched from `converge` to `once` has no ledger row yet, so it runs one more time in every database, also where it
    exists already: drop it by hand first, or make its statements safe to run again. Statements that cannot run inside
    a function (transaction control, `CREATE INDEX CONCURRENTLY`) cannot run once. Run-once needs
    the ledger, so it is PostgreSQL only: elsewhere the object is left out of every script (MQ4056, warning). A `rekey`
    migration fact may list a SQL object whose id changed (`kind` `sql-object`), so its ledger row follows the new id
    and the object does not run again.
  - **A column typed by a database type.** A column's native type (the Columns panel, or the `nativeType` of the table
    file) may name a database type of the same database, by its id or by its name. The column then writes the type's
    native name: the type's schema-qualified name where the dialect creates the type (PostgreSQL, and SQL Server for a
    domain, which becomes an alias type), else what it stands for (a domain's base, an enum as a string as long as its
    longest member, on SQLite). A foreign key column that copies such a key column follows it: it takes the database type
    and its native name too, unless the foreign key column's own entry pins a type, length, precision, scale or native
    type (MQ4005 then compares the two sides).
  - **The order of the DDL.** The schema script and a first migration create, in order: SQL objects of phase `before`,
    database types, sequences, tables, routines and views, then SQL objects of phase `after`. Routines come before
    views, so a view may call a function; a routine whose `dependsOn` names a view comes after it. Inside each group an
    object follows what its `dependsOn` names (a composite follows the types of its fields).
  - **Migrations.** A changed or removed routine is dropped before the table changes and created again after them; a
    new database type is created before the tables and a renamed one renamed; a changed one gets a TODO line with its new
    definition, since a type in use cannot simply be replaced; a removed one is dropped last. A SQL object's statements
    are opaque: a new or changed one runs again, and a changed or removed one gets a TODO asking you to drop the old one
    by hand. A changed object with environments runs only in its environment scripts, and its TODO names them; a changed
    run-once object runs inside its guard, so it does not run again where the ledger records it, and a comment says so;
    an object switched to run once gets a TODO, since it runs one more time.
  - **Problems.** A routine or SQL object without a body for the database's dialect (and no `*` one), or a database type
    with neither its structured form nor a definition for the dialect, is MQ4017 (warning): nothing is created there. A
    parameter, result column or composite field whose type is neither a built-in type nor a database type of the same
    database is MQ4018 (error). A column's native type or a `dependsOn` entry that names an object of another database
    is MQ4019 (error). Views, routines, database types and SQL objects that depend on each other in a circle are MQ4020
    (error): there is no order to create them in. Two routines, two database types or two SQL objects with one name in a
    schema are MQ3001. A view, routine or SQL object that depends on a SQL object that does not run in every environment
    it runs in is MQ4069 (error): the dependency's environments must cover the dependent's, and empty means every
    environment (a view or routine runs everywhere). A SQL object with environments and phase `before` is MQ4070
    (warning): its environment scripts run after the schema script and the migrations, so the phase orders it only
    within its script.

  **Queries.** Tables, views and routines are the physical model: they are what the database holds, and they generate the
  repository layer. A **query** reads the tables and views of a database, with joins, filters, grouping, ordering and
  paging; its rows have the shape of its own select list, and a pack turns it into the repository method that
  runs it. A query is written in one of two ways. **Built from parts**, it is data, a tree of JSON objects an agent
  reads and writes and a pack walks per dialect; an opaque text per dialect is allowed for one expression at a time, and
  it may start with named parts (see "Named queries (WITH)"). **Written as SQL text**, it holds your own SQL, and you
  declare its parameters, its result columns and the tables it reads and writes (see "Queries written as SQL text").
  Both give the same typed method in a pack. Entities are the shapes the services work
  with, and they stay separate: a table needs no entity, an entity needs no table, and an entity that should read
  through a query (several tables into one entity) binds to it from its own Storage tab (see "A read-only entity over a
  query").

  A query is one file per query in `model/databases/<db>/queries/<name>.json` (kind `query`). It has a name, a
  description, stereotypes, tags, a category, custom properties and generation hints, like a view, but no schema: a
  query creates nothing in the database. The billing sample's `InvoicesByCustomer`, a little shortened:

  ```json
  {
    "$schema": "../../../../.schema/v1/query.json",
    "kind": "query",
    "id": "01K6QRY0000000000000000001",
    "name": "InvoicesByCustomer",
    "database": "01J92P0V1QRN2181XM2ZWE02W4",
    "description": "A customer's invoices in some statuses, newest first, a page at a time.",
    "parameters": [
      { "name": "customerId", "type": "uuid" },
      { "name": "statuses", "type": "string", "length": 1, "collection": true },
      { "name": "offset", "type": "int32", "default": 0 },
      { "name": "limit", "type": "int32", "default": 50 }
    ],
    "from": { "source": "01J92P0V1T0J6RH4MY9H81NYB4", "alias": "i" },
    "select": [
      { "name": "id", "expression": { "column": "i.01J92P0V0Q9EK961M5HAQ3C5MY" } },
      { "name": "number", "expression": { "column": "i.01J92P0V0R3VSP7D5238DTNZX1" } },
      { "name": "issuedOn", "expression": { "column": "i.01J92P0V0SNXS6PZ42VDK42HP9" } },
      { "name": "status", "expression": { "column": "i.01J92P0V0VB1Z49SWERMAGR4TV" } },
      { "name": "createdAt", "expression": { "column": "i.01J92P0V26XYZRDQ8FJ6KZXT6S" } }
    ],
    "where": {
      "and": [
        { "op": "eq", "left": { "column": "i.01J92P0V1EHF7PB28CZJG9C5SN.01J92P0V0KGPC29TQQG8R57EBM" }, "right": { "param": "customerId" } },
        { "op": "in", "left": { "column": "i.01J92P0V0VB1Z49SWERMAGR4TV" }, "right": { "param": "statuses" } },
        { "op": "isNull", "left": { "column": "i.deleted_at" } }
      ]
    },
    "orderBy": [{ "expression": { "column": "i.01J92P0V0SNXS6PZ42VDK42HP9" }, "direction": "desc" }],
    "paging": { "offset": "offset", "limit": "limit" }
  }
  ```

  For `postgresql` it renders as:

  ```sql
  SELECT i.id AS id, i.number AS number, i.issued_on AS issuedOn, i.status AS status, i.created_at AS createdAt
  FROM billing.invoices i
  WHERE i.customer_id = @customerId AND i.status IN @statuses AND i.deleted_at IS NULL
  ORDER BY i.issued_on DESC
  LIMIT @limit OFFSET @offset
  ```

  - **The result shape.** The select list is the row: each field has a `name`, and a `type` (a built-in type) and
    `nullable` when the expression does not say them, and a pack turns the fields into a record. A query names no
    entity. An entity that should read the rows binds to the query (see "A read-only entity over a query").
  - **Sources.** `from` and each of `joins` name a `source` and an `alias`. The source is a table or view of the
    query's database: a table or view file's id, or an entity id for that entity's table there. The alias
    defaults to the table's or view's name. A join has a `kind`: `inner` (the default), `left`, `right`, `full` or
    `cross`, and an `on` condition unless it is a cross join (a join without one, or a cross join with one, is MQ4035);
    the outer side of an outer join reads as nullable. MySQL has no full join (MQ4036), and SQLite runs right and full
    joins from version 3.39 only (MQ4037, a warning).
  - **Column references.** `{ "column": "alias.<column>" }` names a column of a source. The canonical form writes the
    column part as the column's **key**, the `key` the database view lists for it: the attribute id for an attribute's
    column, the attribute path for a value object member (`<attribute id>.<member id>`), the end and key attribute for
    a foreign key (`<end id>.<key attribute id>`), a designed column's own id. A key survives renames and changes of
    the naming conventions, and the model's reference index sees the ids in it, so a delete or a rename follows it. A
    physical column name is accepted too, and is the only form for a view's columns; it breaks when the name changes.
    A name matches ignoring case, then ignoring case and underscores, when only one column matches. Without an alias, a
    name resolves when exactly one source of the query has the column.
  - **Expressions.** Each expression is one object of one of these forms:

    | Form | Meaning |
    | --- | --- |
    | `{ "column": "i.<key>" }` | a column of a source |
    | `{ "param": "customerId" }` | a parameter |
    | `{ "value": "I" }` | a literal string, number or boolean |
    | `{ "value": "2.0", "type": "decimal" }` | a decimal number written as text, so its digits are kept (`2.0`, not `2`); the editor writes a number with a fractional point this way |
    | `{ "null": true }` | the null literal |
    | `{ "op": "+", "args": [...] }` | `+`, `-`, `*`, `/`, `%` or `concat` over two or more arguments (`-` over one negates it; fewer is MQ4042) |
    | `{ "call": "lower", "args": [...] }` | a function: `lower`, `upper`, `coalesce`, `count`, `sum`, `min`, `max`, `avg`, `length` and `now` are spelled per dialect, any other name (letters, digits and underscores, optionally `schema.name`; anything else is MQ4034) is written as given, and a routine id of the database calls that routine; `count` without arguments counts rows |
    | `{ "case": [{ "when": <predicate>, "then": <expression> }], "else": <expression> }` | the first branch whose condition holds |
    | `{ "cast": <expression>, "type": "date" }` | a conversion to a built-in type, through the dialect's type map; on MySQL to the types its `CAST` takes (`CHAR`, `SIGNED`, `DECIMAL(p,s)`, `DATE`, `DATETIME`, `TIME`, `BINARY`, `JSON`, `DOUBLE`) |
    | `{ "sql": { "postgresql": "...", "sqlite": "..." } }` | an opaque expression per dialect (or `*`), for what the tree cannot say; a blank text counts as none |

  - **Predicates.** A condition (`where`, `having`, a join's `on`, a case branch's `when`) is one of `{ "and": [...] }`,
    `{ "or": [...] }`, `{ "not": <predicate> }`, a comparison `{ "op": ..., "left": <expression>, "right": ... }` or
    `{ "exists": <nested query> }`. The comparisons are `eq`, `ne`, `lt`, `le`, `gt`, `ge`, `like`, `ilike` (case
    insensitive; written as `LOWER(a) LIKE LOWER(b)` where the dialect has no `ILIKE`), `in` and `notIn` (a list of
    expressions, or one parameter with `collection: true`), `between` (a list of two: the low and the high bound),
    `isNull` and `isNotNull` (no right side). A nested query of `exists` has its own `from`, `joins` and `where` and
    may name the aliases of the query around it; it is written `EXISTS (SELECT 1 ...)`, its clauses on lines of their own
    indented one level. Negate it with `{ "not": { "exists": ... } }`. A list parameter is only the whole right side
    of `in` or `notIn`; anywhere else (a comparison, the select list, a function's arguments, a list of values) it is
    MQ4039.
  - **Grouping, ordering, paging.** `groupBy` is a list of expressions and `having` a condition over the groups;
    `distinct` removes duplicate rows. Each of `orderBy` has an `expression`, a `direction` (`asc`, the default, or
    `desc`) and optionally `nulls` (`first` or `last`, emulated where the dialect has no such clause). A distinct query
    orders only by expressions of its select list, and not by `nulls` on `sqlserver` and `mysql`, whose emulation adds
    a term the select list does not have (MQ4038). `paging` has an
    `offset` and a `limit`, each a number or the name of an integer parameter; it is written `LIMIT ... OFFSET ...`, or
    `OFFSET ... ROWS FETCH NEXT ... ROWS ONLY` on `sqlserver` and `oracle`.
  - **Parameters.** Each parameter has a `name`, a `type` (a built-in type or a database type of the same database),
    optional length, precision and scale, `collection: true` for a list (an `in` or `notIn` right side), a `default`
    the generated method uses when the caller passes none (a value of the parameter's type; another is MQ4043, as is a
    number too large to hold), and a description. Parameter names differ ignoring case (MQ3001). In SQL a parameter is
    a placeholder, `@name` by default. In a query written as SQL text the placeholder is written `:name`.
  - **Removed in 0.28.0: a query's entity and collections.** A query used to name an `entity` for the shape of its rows,
    and to fill `collections` (lists per row, from nested queries). A database knows nothing about entities, so both
    are gone, with a select field's `attribute`. A file that still has one does not load: error MQ4127 names what it
    has. No setting turns this error off. To fix the file:

    - Give each select field a `name` of its own instead of an `attribute`, and remove `entity`.
    - If an entity should read the rows, bind it to the query: the binding's `source` names the query, and each field
      names a column (see "A read-only entity over a query").
    - Remove `collections`. Read lines and other parts through composition: the invoice owns its lines, `entity.parts`
      lists them for templates, and each part reads through its own binding or table (see "The parts of a record, and
      what a copy carries over").
  - **Queries written as SQL text.** Some SQL a query builder cannot say: a ranking, a running total, an upsert, a feature
    one database has. Write it yourself. The query is the same `query` file, with `sql` where a built query has `from` and
    `select`. You declare what the generated code needs, and the code generation packs write the same typed method they
    write for a built query. Maquettiste never runs the SQL, never connects to your database and does not parse the text.

    ```json
    {
      "kind": "query", "id": "01K9QRY0000000000000000002", "name": "TopCustomersByRegion", "database": "01K6DB00000000000000000001",
      "description": "The best customers of each region by revenue between two dates.",
      "parameters": [
        { "name": "fromDate", "type": "date" }, { "name": "toDate", "type": "date" },
        { "name": "perRegion", "type": "int32", "default": 5 }
      ],
      "sql": { "postgresql": "SELECT region, customer_id, revenue, place\nFROM (\n  SELECT c.region, c.id AS customer_id, SUM(i.total) AS revenue,\n         RANK() OVER (PARTITION BY c.region ORDER BY SUM(i.total) DESC) AS place\n  FROM billing.invoices i\n  JOIN billing.customers c ON c.id = i.customer_id\n  WHERE i.issued_on BETWEEN :fromDate AND :toDate\n  GROUP BY c.region, c.id\n) ranked\nWHERE place <= :perRegion" },
      "columns": [
        { "name": "region", "type": "string" },
        { "name": "customer_id", "type": "uuid", "nullable": false },
        { "name": "revenue", "type": "decimal" },
        { "name": "place", "type": "int64", "nullable": false }
      ],
      "reads": ["<id of invoices>", "<id of customers>"]
    }
    ```

    - **The two forms are kept apart.** A query written as SQL text has none of `with`, `from`, `joins`, `select`,
      `where`, `groupBy`, `having`, `orderBy`, `distinct` or `paging`; a built query has none of `sql`, `columns`,
      `reads` or `writes`. A file that mixes them, or has neither, is MQ1002. Its rows have their own shape, and an
      entity reads through the query by a binding (see "A read-only entity over a query").
    - **`sql`** holds the text per dialect: `{ "postgresql": "...", "*": "..." }`. A dialect's text is its own entry,
      else the `"*"` entry. The database's dialect must have one (MQ4029). Most queries have one entry; more serve a pack
      that renders for several dialects, and a team that moves between databases. Each text is read with the rules of
      its own dialect (`"*"` with the database's).
    - **Parameters** are the query's `parameters`, as for a built query, and are written `:name` in the text, in every
      dialect. Each pack turns that into its own style (`@name`, `:name` or `$1`). A placeholder is a `:` followed
      directly by a name (a letter or `_`, then letters, digits or `_`), outside comments, string literals and quoted
      identifiers, where the `:` is not half of `::`, and the character before it is not a letter, digit, `_`, `]`, `)` or
      a quote. So `x = :id`, `(:id)` and `IN :ids` are placeholders. `a::text`, `arr[1:n]`, `arr[a : b]`, `label:` and
      `:=` are not. `arr[a :b]` is one (a space before the colon only), and MQ4024 then names it. A placeholder that
      names no parameter is MQ4024, with its line and column in the text. A parameter that appears as `:name` in none
      of the texts, or not in each of them, is MQ4096 (warning). The engine skips `--` and `/* */` comments in all five
      dialects (nested in PostgreSQL and SQL Server); `'...'` strings (with `''`) and `"..."` identifiers in all five;
      PostgreSQL `E'...'` and `$tag$...$tag$`; SQL Server `[...]` and `N'...'`; MySQL `#` comments, backslash escapes in
      strings and `` `...` ``; SQLite `[...]` and `` `...` ``; Oracle `q'x...x'` and `N'...'`. A list parameter
      (`collection: true`) is not expanded for you: write `IN :ids` for a library that expands lists, or `= ANY(:ids)`
      for an array.
    - **`columns`** declare the rows the statement returns, in the order the code reads them: each has a `name` (the name
      the SQL returns; an alias in the SQL gives any other), a `type` (a built-in type or a database type of the same
      database, MQ4018 otherwise), `nullable` and a `description`. **`nullable` defaults to true**: a column may be null
      unless you say `false`. Say `false` only where the SQL guarantees a value. A wrong `true` costs generated code a
      null check; a wrong `false` fails at run time on a null. Maquettiste cannot infer it. Column names differ ignoring
      case (MQ3001), and may not collide once Pascal-cased or start with `mq_` (MQ4040). **No columns** means the
      statement returns no rows the code reads.
    - **`reads`** lists the tables, views, routines, sequences and database types of the query's database that the SQL
      reads or calls. **`writes`** lists the tables it changes (tables only). Both take ids, as `from.source` does (a
      table file's id, a table key, or an entity id for its table there); anything else is MQ4021. A table may be in
      both. Each entry is a reference like any other: changing the table lists the query, and a plain delete of the
      table is refused while the query names it.
    - **Commands.** A query that lists `writes` changes data: an `INSERT`, `UPDATE`, `DELETE` or an upsert. With
      `columns`, it returns those rows (`RETURNING`, `OUTPUT`). **Without `columns`, it returns the number of rows
      changed**: the generated method for it is a command that returns the rows changed, where a query with columns
      returns its rows. What a count of 0 or -1 means is up to your system. A built query never writes.
    - **What the rendered text is.** The text as written, with white space at both ends removed and the placeholders
      rewritten. Nothing else changes: comments, case, line breaks and a final `;` stay. Keep a `;` where your database
      needs one (SQL Server requires it after a `MERGE`; an Oracle block ends with `END;`) and leave it out where it
      refuses one (Oracle refuses it after a plain statement). Only where a pack wraps the text in another statement, as
      an entity's binding does (`FROM (<your text>) q`), is one final `;` left out, with any comments after it; a `;`
      inside a string, a quoted name, a comment or parentheses is never touched. **A pack that
      runs the statement uses this rendered text**, `query_sql query` (or `query.sql` in the resolved model), which has
      the placeholders in the pack's style. `query.sql_text` is your text exactly as written, with `:name`, for
      documentation and display.
    - **In a template.** A query written as SQL text has no tree: `query.from` is null, and each declared column in
      `query.select` has a null `expression`. Reading a member of a null value stops the unit (MQ6006), so a template
      branches on `query.form` (`"structured"` or `"sql"`), or tests `f.expression` for null, before it reads into
      them. The shipped `csharp-dapper` pack does. **If your team keeps its own copy of an older `csharp-dapper`, update
      it:** the older copy stops with MQ6006 on the first query written as SQL text.
    - **What Maquettiste reads from the text, and what it never reads.** It reads four things, by scanning, not parsing:
      where the placeholders are; the statement's verb (the first word, or, after a leading `WITH`, the first of
      `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `MERGE`, `REPLACE`, `VALUES` or `TABLE` outside parentheses); which names
      appear (compared with table and view names, ignoring case: `Invoices` and `invoices` are one table); and whether
      `ORDER BY`, `OFFSET`, `FETCH` or `TOP` appear outside parentheses. It **never** reads which tables or columns the
      SQL uses, its structure, its result columns or whether it is valid. The declarations say those, and your database
      judges the SQL.
    - **The checks** are in the rules table below. MQ4098 is one warning that covers three cases, so one entry in
      `validation.rules` turns them all off: a table or view in `reads` or `writes` whose name appears in none of the
      texts (a table was renamed, or declared by mistake); a statement whose verb changes data (`INSERT`, `UPDATE`,
      `DELETE`, `MERGE`, `REPLACE` or `TRUNCATE`, directly or after a leading `WITH`) with no `writes`; a statement
      whose verb returns rows (`SELECT`, `VALUES` or `TABLE`) with no `columns`, which would be generated as a
      command. A text with a verb it does not know is not checked.
    - **Renames, deletes and when output changes.** Renaming a table changes no text: MQ4098 then warns that the text no
      longer names it. Deleting a table that a query lists, with `remove-references` or `delete-dependents`, removes the
      entry and **keeps the query**, since the text is your own work and the engine cannot tell whether it still needs the
      table. The delete plan warns that the text may still name the table. The query's generated unit renders again when
      its own file changes, when a table it lists is a designed table (its columns live in its own file) and a column of
      it changes, and when a name it prints changes. For a table whose columns come from entities and relations, a
      column change does not render the query again: the declared columns are what the code is built from. Impact still
      lists the query as a referrer of the table, which tells you to look.

    The model states what is below. It gives nothing else a runtime meaning.

    | Capability | Where it is written | What it means | What reads it | Left to your system |
    | --- | --- | --- | --- | --- |
    | Two forms of query | The `query` file | Built from parts (a tree the engine renders), or SQL text (your text, rendered as written) | The checks, the resolved model, templates (`query.form`), the editor | Which form to use |
    | SQL text per dialect | `sql` | The text for a dialect is that dialect's entry, else `"*"`. The database's dialect must have one | MQ4029; `query.texts`, `query.sql_text` and `query_sql`; the SQL text tab | Correct SQL, and statements the database accepts |
    | Parameters | `parameters` | Each is a typed value the caller passes, written `:name` in the text | MQ3001, MQ4018, MQ4024, MQ4040, MQ4043 and MQ4096; the resolved model; the Parameters tab | How a list parameter is passed (expanded or as an array) |
    | Result columns | `columns` | Each row has these columns, by name, with these types; a column may be null unless `nullable` is false. No columns: the statement returns no rows the code reads | MQ3001, MQ4018 and MQ4040; `query.select`; the Columns tab | That the SQL returns exactly these. Nothing checks it against a database |
    | What the SQL reads | `reads` | The SQL reads or calls these tables, views, routines, sequences and database types | MQ4021 and MQ4098; impact and deletes; `query.uses`; the Tables tab | Completeness: the engine cannot see what the text reads |
    | What the SQL writes | `writes` | The SQL inserts into, updates or deletes from these tables | MQ4021, MQ4044 and MQ4098; impact and deletes; `query.writes`; the Tables tab | Transactions, locking, and the order between commands |
    | Rows changed | Worked out | A query with no columns returns the number of rows changed | Templates (`query.select` is empty); `csharp-dapper` | What a count of 0 or -1 means to the caller |
    | Entity over SQL text | A binding's `source` | The entity reads its rows through the query | MQ4044 and MQ4097; `binding_sql` | Writes: the binding writes its own table or nothing, as for any query source |

  - **Named queries (WITH).** A built query may start with named parts and read them like tables. This covers a ranking
    over a grouped result, a step you use twice, and a tree or a chain. The query's `with` is a list; each entry has a
    `name`, then `from`, `joins`, `select` (at least one field, each with a `name`), `where`, `groupBy`, `having` and
    `distinct`, as a query has. It has no `orderBy` or `paging`: an order inside a named query means
    nothing, and SQL Server refuses one. Its columns are its select fields' names, with their inferred types, as a
    view's columns. Only the top query has `with`: a nested query or a named query has none of its own.

    - **Where one is read.** A source (`from` or a join) may be a named query's **name** instead of a table's id. Read
      its columns as `alias.name`. The top query, its nested queries (`exists`) and the named queries
      listed after it may read it. Reading one listed later, or reading itself outside `recursive`, is MQ4099. A named
      query may not be named as a table or view the query reads (ignoring case), or the SQL would read one for the other
      (MQ4099). Two named queries with names that are equal ignoring case are MQ3001. Renaming a named query or one of its
      fields in the editor renames the references to it in the same save; a hand edit that misses one is MQ4023.
    - **Recursion.** An entry with `recursive` repeats over itself, for a tree or a chain. The entry's own select is the
      **anchor**: the rows to start from. `recursive` is the **repeating part**: `{ union, from, joins, select, where }`.
      It reads the named query's own name once, and its rows are added with `union` (`all`, the default, or `distinct`)
      until it adds none. The repeating part has no `groupBy`, `having` or `distinct`. It must fit the anchor:
      - the same number of fields, with the same names in the same order, and each field of the same type as the anchor's
        (a built-in type; an unknown type on either side passes, so cast when in doubt);
      - its own name read exactly once, in its `from` or a join, never in a nested query, and never on the side of an
        outer join that is padded with nulls: the right side of a left join, the left side of a right join, either side
        of a full join. So `FROM chain LEFT JOIN categories` is allowed and `FROM categories LEFT JOIN chain` is not;
      - no aggregate function (`count`, `sum`, `min`, `max`, `avg`);
      - on SQL Server, no outer join and no nested query at all; and on SQL Server and Oracle, only `union: "all"`.

      Each break is MQ4099 (error), with a message that says what the repeating part may not do. A column of the named
      query is typed as the anchor's, and may be null when either part's may.

    The ancestors of a category, walked up the tree (the billing sample has no such table; the example is invented):

    ```json
    {
      "kind": "query", "id": "01K9QRY0000000000000000001", "name": "CategoryAncestors", "database": "01K6DB00000000000000000001",
      "parameters": [ { "name": "categoryId", "type": "int64" } ],
      "with": [ {
        "name": "chain",
        "from": { "source": "<id of categories>", "alias": "c" },
        "select": [
          { "name": "id", "expression": { "column": "c.id" } },
          { "name": "parentId", "expression": { "column": "c.parent_id" } },
          { "name": "depth", "expression": { "value": 0 } } ],
        "where": { "op": "eq", "left": { "column": "c.id" }, "right": { "param": "categoryId" } },
        "recursive": {
          "from": { "source": "chain", "alias": "ch" },
          "joins": [ { "source": "<id of categories>", "alias": "p",
                       "on": { "op": "eq", "left": { "column": "p.id" }, "right": { "column": "ch.parentId" } } } ],
          "select": [
            { "name": "id", "expression": { "column": "p.id" } },
            { "name": "parentId", "expression": { "column": "p.parent_id" } },
            { "name": "depth", "expression": { "op": "+", "args": [ { "column": "ch.depth" }, { "value": 1 } ] } } ] } } ],
      "from": { "source": "chain", "alias": "a" },
      "joins": [ { "source": "<id of categories>", "alias": "c",
                   "on": { "op": "eq", "left": { "column": "c.id" }, "right": { "column": "a.id" } } } ],
      "select": [
        { "name": "id", "expression": { "column": "a.id" } },
        { "name": "name", "expression": { "column": "c.name" } },
        { "name": "depth", "expression": { "column": "a.depth" } } ],
      "orderBy": [ { "expression": { "column": "a.depth" } } ]
    }
    ```

    Read it in three steps. The **anchor** starts at the category you ask for (`depth` 0). The **repeating part** reads
    the rows found so far (`chain`), joins each one's parent (`p.id = ch.parentId`) and adds the parent with `depth + 1`.
    It stops when a category has no parent, since the join then finds nothing. The **main query** reads the chain and
    joins `categories` again for each name. For `postgresql` it renders as:

    ```sql
    WITH RECURSIVE chain (id, parentId, depth) AS (
        SELECT c.id AS id, c.parent_id AS parentId, 0 AS depth
        FROM shop.categories c
        WHERE c.id = @categoryId
        UNION ALL
        SELECT p.id AS id, p.parent_id AS parentId, (ch.depth + 1) AS depth
        FROM chain ch
        INNER JOIN shop.categories p ON p.id = ch.parentId
    )
    SELECT a.id AS id, c.name AS name, a.depth AS depth
    FROM chain a
    INNER JOIN shop.categories c ON c.id = a.id
    ORDER BY a.depth ASC
    ```

    - **How it renders.** The `WITH` clause comes before the statement, each entry with a column list, which all five
      dialects take and Oracle requires for a recursive one. Parameters are numbered in text order, so a
      parameter used in a named query comes first. A query without `with` renders as it always did. A binding over a
      built query with named queries puts the `WITH` first: `WITH ... SELECT <fields> FROM (<query>) q`.

      | | PostgreSQL | SQL Server | MySQL | SQLite | Oracle |
      | --- | --- | --- | --- | --- | --- |
      | Keyword | `WITH RECURSIVE` when one is recursive | `WITH` | `WITH RECURSIVE` when one is recursive | `WITH RECURSIVE` when one is recursive | `WITH` |
      | `union: "distinct"` in a repeating part | yes | no (MQ4099) | yes | yes | no (MQ4099) |
      | Outer join or nested query in a repeating part | not on its own name (MQ4099) | none at all (MQ4099) | not on its own name | not on its own name | not on its own name |
      | Default recursion limit | none | 100 levels | 1,000 levels | none | none |
      | Oldest version that runs named queries | all supported | 2005 | 8.0 | 3.8.3 | 11g R2 |

    - **Recursion limits and cycles.** Maquettiste adds no recursion limit and does not look for cycles. SQL Server stops
      a recursion after 100 levels and MySQL after 1,000, with an error; PostgreSQL, SQLite and Oracle run until a round
      adds no row, so a cycle (a category that is its own ancestor) runs forever. To stop one, select a depth column,
      add 1 to it in the repeating part, and filter on it (`where ch.depth < 20`). Maquettiste checks no version: a
      feature newer than your database is for you to avoid.

    The model states what is below.

    | Capability | Where it is written | What it means | What reads it | Left to your system |
    | --- | --- | --- | --- | --- |
    | Named queries | `with` | Each is a named select the query, its nested queries and later named queries may read as a source | MQ3001, MQ4021, MQ4022, MQ4023 and MQ4099; `query.with`; the Named queries (WITH) tab | Performance: the database decides how to run them |
    | Recursive named queries | `with[].recursive` | The anchor rows, joined by `union` with the rows the repeating part reads from the rows so far, until it adds none | MQ4099; `query.with`; the Named queries (WITH) tab | Depth limits and cycles |

  - **The SQL preview.** `GET /api/model/queries/{id}/sql` and the MCP tool `preview_query_sql` return the query's
    statement, with the parameters it names, for the database's dialect or another
    (`dialect`); `placeholder` picks `@name` (the default), `:name` or `$1`, and `lists` picks `expand` (`IN @ids`, the
    default) or `any` (`= ANY(@ids)` with an array parameter on `postgresql`). The database view lists every query with
    its SQL for the database's dialect. An `sql` expression without a text for the dialect asked for is written `NULL`
    in the preview, and MQ4029 comes with it; for the database's own dialect it is an error of the model, and the query
    has no SQL until it is fixed.
  - **Generation.** A pack unit `for` `each query` runs once per query of every database, with the template variable
    `query`; `query_sql query` renders its statement, taking a dialect and options (`{ placeholder: ":", lists: "any" }`)
    as further arguments; `query_sql_parameters query` (with the same arguments) lists the parameter names in placeholder
    order, the order `$1`, `$2`... number them. The csharp-dapper pack writes one query class per query
    (`Queries/<Name>Query.g.cs`, the name Pascal-cased, with `Q` in front when it would start with a digit; two queries
    of a database whose class names are equal are MQ4040, as are two fields of a row whose names are equal once
    Pascal-cased). The sql-ddl pack has nothing
    to write for a query, and the schema diff does not see queries.
  - **Deletes.** A query refers to its database, its sources and the ids in its column keys. Deleting one of these is refused while the query names it; with its dependents
    (`delete-dependents`) the query is deleted whole, since its aliases tie its parts together. A query written as SQL
    text is the exception: it names its tables in `reads` and `writes`, and deleting a table removes that entry and keeps
    the query, with a warning that its text may still name the table.
  - **Problems.** The resolver checks a query, where the columns are known, and points at the node:

    | Rule | Severity | Finding |
    | --- | --- | --- |
    | MQ4021 | error | a source that is not a table or view of the query's database (nor a named query of its `with`), or a call of an id that is not one of its routines; in a query written as SQL text, a `reads` entry that is not a table, view, routine, sequence or database type of the database, or a `writes` entry that is not a table of it |
    | MQ4022 | error | an alias declared twice, or a column naming an alias no source declares (a named query's source too) |
    | MQ4023 | error | a column its source does not have, or a name without an alias that no source or several sources have (a named query's columns too) |
    | MQ4024 | error | a parameter the query does not declare (in an expression or the paging), or a `:name` placeholder in SQL text that names none (the message gives its line and column in the text) |
    | MQ4028 | error | a nested query naming an alias no enclosing query declares |
    | MQ4029 | error | an `sql` expression, or a query written as SQL text, without a text for the database's dialect (nor `*`) |
    | MQ4030 | error | paging by a parameter that is not an integer |
    | MQ4031 | error | a comparison with the wrong right side (two values for `between`, none for `isNull`, one otherwise) |
    | MQ4034 | error | a function name that is neither an identifier (or `schema.name`) nor a routine id |
    | MQ4035 | error | a join other than cross without `on`, or a cross join with one |
    | MQ4036 | error | a full join on a MySQL database |
    | MQ4037 | warning | a right or full join on a SQLite database (it needs SQLite 3.39) |
    | MQ4038 | error | a distinct query ordering by an expression its select list does not have (or by nulls on `sqlserver` and `mysql`) |
    | MQ4039 | error | a list parameter used other than as the whole right side of `in` or `notIn` |
    | MQ4040 | error | names that collide in generated code (a row's fields, a SQL text query's declared columns, queries of a database, once Pascal-cased) or start with `mq_` |
    | MQ4042 | error | an operation with fewer than two operands (`-` may take one) |
    | MQ4043 | error | a number too large to hold, a typed literal that is not a decimal number, or a default that does not match its parameter's type |
    | MQ4096 | warning | a parameter of a query written as SQL text that appears as `:name` in none of its texts, or not in each of them (the message names the dialects) |
    | MQ4097 | warning | a binding of a SQL Server database reads a query written as SQL text that SQL Server cannot nest as a derived table: its text starts with `WITH`, or has an `ORDER BY` outside parentheses with no `OFFSET`, `FETCH` or `TOP` |
    | MQ4098 | warning | a query's SQL text and its declarations disagree, by name and verb only: a table or view in `reads` or `writes` whose name appears nowhere in the text (ignoring case); a statement that changes data (`INSERT`, `UPDATE`, `DELETE`, `MERGE`, `REPLACE` or `TRUNCATE`, directly or after a leading `WITH`) with no `writes`; or one that returns rows (`SELECT`, `VALUES` or `TABLE`) with no `columns` |
    | MQ4099 | error | a named query does not fit: it reads a named query listed after it, reads itself outside `recursive`, or has the name of a table or view the query reads (ignoring case); or its repeating part does not fit its anchor: another number of fields, other names or another order, a field type that differs from the anchor's, its own name read other than once, in a nested query or on the null-padded side of an outer join, an aggregate call, or on SQL Server any outer join or nested query, or `union: "distinct"` on SQL Server or Oracle |
    | MQ4127 | error | a query file with a key removed in 0.28.0: `entity`, `collections` or a select field's `attribute` (once per file, at the first one); the file does not load, and no setting changes the error (see "Removed in 0.28.0: a query's entity and collections") |

    A parameter type that is neither a built-in type nor a database type of the database is MQ4018 (a declared column's
    type too); two parameters, fields, declared columns or named queries with one name, or two queries of a database with
    one name, are MQ3001. A file that mixes the two forms of query is MQ1002. MQ4096, MQ4097 and MQ4098 leave the
    query rendered; they are warnings you may set to another severity, or `off`, in `validation.rules`. Any error, MQ4099 and
    the new cases of MQ4021, MQ4024 and MQ4029 among them, leaves the query without SQL until it is fixed.
  - **Building a query in the editor.** **New query…** (see "Creating a table, a view, a sequence or another database
    object" above) creates the query and opens its editor; the Databases explorer lists it in the database's Queries
    folder and the Database screen under its **Queries** chip, where picking one shows its SQL in the preview pane. The
    inspector sums it up (how many fields each row has, and how many sources and parameters it has) with **Show the SQL**, which opens the editor on its SQL tab. In a query built from parts,
    nothing in the editor is SQL text but the SQL per dialect form: every cell writes the query's data, and every change
    is one save and one step Undo takes back. **New query** first asks **Written as**: **Built from parts** (the dialog
    asks for the table it reads first) or **SQL text** (a name only; the query opens on its SQL text tab with a `SELECT`
    for the database's dialect to start from). The tabs of a query built from parts:
    - **General**: the name, marks and description. The editor says nothing about entities: an entity binds to the
      query from its own Storage tab.
    - **Sources**: the **From** source and its alias, then the joins, each with its kind (inner, left, right, full or
      cross), its source, its alias and its **on** condition. **Add join** adds a source not read yet, one that shares a
      foreign key with a source already read first. **Join by foreign key** fills the condition from the foreign key
      between the joined source and one before it (when several link them, it lists them). Renaming an alias renames every
      column reference through it.
    - **Select**: the fields are the row: name, expression, **Declared type** and **Nulls** (inferred unless you say),
      moved up and down; **Add field** adds one.
    - **Expressions**: each cell picks a form, then what the form needs. A **Column** is picked from the columns of the
      aliases in scope, shown as `alias.column` and written as the column's key (so a rename does not break it); a
      **Parameter** from the query's own; a **Value** is typed (a number, true or false, or a text, quoted when it would read
      as a number: `'1'`; a number with a fractional point keeps its digits, `2.0`, written as a typed decimal literal); a **Function** names one of lower, upper, coalesce, count, sum, min, max, avg, length and now,
      any other function, or a routine of the database, with its arguments; an **Operation** is +, -, *, /, % or concat
      over its arguments; a **Conversion** converts its operand to a built-in type; **SQL per dialect** holds one text per
      dialect (or * for any), for what the other forms cannot say: it starts as `NULL`, a new dialect's text too, and
      clearing a text removes that dialect (the form keeps one). A **Case** is edited as JSON for now.
    - **Filter**: the where condition as a tree. **Add condition** adds a comparison (left, operator, right; the right
      side follows the operator: nothing for is null, a list or a list parameter for in, the two bounds for between),
      **Add group** a group whose conditions all hold (and) or any of which holds (or), **Add exists** a condition on a
      nested query, edited as JSON for now (its from, joins and where; it may name the aliases around it). Every node
      has **Negate** (not) and **Remove**.
    - **Group and order**: **Distinct**, the **Group by** expressions, the **Having** condition, the **Order by** terms
      (direction, and where the nulls go, the database's order by default) and the query's **Paging**: an offset and a
      limit, each none, a number, or an integer parameter.
    - **Named queries (WITH)**, after Sources: one card per named query, with its **Name**, its own Sources, Select and
      Filter (the same panels as the query's), and a **Repeats** switch. Switched on, a second panel, **Repeating part**,
      holds its own Sources, Select and Filter and a **Union** choice (**All rows** or **Distinct rows**); its select
      starts with the anchor's field names. Every source picker in the query lists
      **Named queries** as a group above Tables and Views, and the column pickers of a named-query source list its
      column names. Renaming a named query or one of its fields rewrites the references to it in the same save.
      MQ4099 shows on the card and row it is about.
    - **Parameters**: a grid of name, type (a built-in type or a database type), length, precision, scale, **List** (a
      list for in and not in), **Default** (a number for a number type, true or false for bool) and description, with
      **Add parameter**, move and delete. Renaming a parameter renames its uses and the paging's.
    - **SQL**: the statement as the engine renders it for the database's dialect, or the one picked in **Dialect**, with
      the parameters it names; it renders again after each change, and another
      dialect shows nothing until its own SQL comes. What stops it (a column the source does not have, an undeclared
      parameter) is listed above it with its rule and the node it points at, and shows in Problems too; while it stands
      the SQL is not rendered. A dialect other than the database's without an SQL text renders `NULL` in its place, with
      MQ4029 listed above.
    - **JSON**: the query's file, edited as text.

    A query written as SQL text has these tabs instead of Sources, Select, Filter, Group and order and Named queries: General, **SQL text**, **Parameters**, **Columns**, **Tables**, **SQL**, JSON, Code generation and
    References.
    - **SQL text**: one code editor per dialect the text holds, with **Add dialect**, as views and routines have. Each
      `:name` placeholder is marked, and one that names no parameter is underlined with the MQ4024 text as its hover.
      The marks show as you type, with no call to the server.
    - **Parameters**: the same grid as a built query's. A parameter the text never uses shows MQ4096 in its row.
    - **Columns**: a grid of **Name**, **Type** (built-in and database types), **Can be null** (checked by default) and
      **Description**. Renaming a column renames it in the bindings that read the query by that name, in the same batch.
    - **Tables**: two lists, **Reads** and **Writes**, each with an **Add** picker of the database's tables and views
      (Writes: tables only). **Find in SQL** lists the tables and views whose names appear in the text, unticked, for you
      to add. It reads the model's index and the open text only. MQ4098 shows on the row it is about.
    - **SQL**: the same preview as for a built query: the statement a pack receives, for any dialect and placeholder style.
- **Diagrams**: the saved diagrams outside the domains.
- **Seed data**: an entity's or a relationship's initial rows, in its editor's **Seed data** tab and in the domain's
  Seed data folder; a reference type's rows are its Rows tab. A seed lists its columns once and holds one row per line,
  each with its own id; a cell that names a row of another seed holds that row's id, and a reference-typed cell holds the
  row's **code**. A seed belongs to its element: deleting the element deletes its seeds and its translations in the same
  change, and removing an attribute drops its column. A delete is refused only while other elements point at the element
  or at its rows.

  **Editing seed data.** An entity's **Seed data** tab is the same Rows grid as a reference type's Rows tab. With no seed
  yet it offers **New seed**: nothing is created until you ask, and the seed lists every column the grid shows, so its
  CSV export doubles as a template. The columns are the entity's attributes (a base entity's first), then one per
  to-one relationship end (a relationship with seeds of its own keeps its links there). An end cell names a row of the
  other entity's seed data: Enter opens a picker over those rows, labelled by their first two filled cells. A
  relationship that has attributes has the same tab, with both ends first. The keys are the Rows tab's: Enter or F2
  edits, Tab moves right, Ctrl+Enter inserts a row, Ctrl+D duplicates, Ctrl+Delete deletes the selected rows,
  Alt+Up/Down moves them, Ctrl+C copies, pasting tab-separated cells adds rows past the end, Ctrl+Z undoes, and
  Shift+Enter (or a double click on a row's number) opens the row editor described under Reference data. Every seed
  grid's header has **Import CSV** (paste or pick a file, preview what it adds, changes and removes, then apply it as
  one change you can undo) and **Export CSV** (the seed as `<seed name>.csv`). In the Domain model explorer, an entity's
  Seed data child opens this tab, and the entity's menu has **Edit seed data** and **Import seed CSV…** (which creates
  the seed first when there is none). A seed sits in its element's domain and moves with it, so its menu has no
  **Move to domain…**.

  **All seed data at once.** The Reference data explorer's header menu (…) has **Export all seed data**, which
  downloads `seed-data.zip` with one CSV per seed of the model, named after the seed (`<name>.<id>.csv` when two seeds
  share a name); a domain's menu in the Domain model explorer has **Export this domain's seed data**, the same for the
  seeds whose entity, reference type or relation sits in that domain or its sub-domains (`<domain> seed data.zip`).
  Both menus have **Import seed data…**, which takes such a ZIP or several CSV files, matches each file to the seed its
  name names, previews every seed's changes, then imports the rows of every seed together as one change and one undo
  step. Files that match no seed are listed and skipped; no seed is written when one of the files has an error or a seed
  changed since the preview. Translation columns (`@label:<locale>`, `@description:<locale>`) are saved after the rows,
  one save per seed and locale: if one of those saves fails the rows stay imported, and Undo takes back the rows, not
  the translations (fix or remove them in the Translations section or with `maquettiste l10n`).

  **A table's own rows (table seeds).** A table file's editor has a **Data** tab: the same grid over the table's columns
  (less those the database fills: identity, generated and computed columns), for the rows the database itself needs, such
  as catalogs or allowed values, with no entity in between. Cells are column values. New seed creates one, as for an
  entity. A table seed belongs to its table and goes with it. When reference types keep their rows in the table (Stored in
  a table, on the type's Storage tab), a line above the grid names them, each a link to the type: their rows come first,
  and the table's own rows may not repeat their codes.

  **How rows are applied.** Under every seed grid, each seed has its settings:
  - **Environments**: the environments its rows belong to (`dev, test`); empty means every environment.
  - **Apply**: **Insert once** (the default: a row whose key is missing is inserted, a row that is there is left alone, so
    edits made in a database survive) or **Keep as the model has them** (the rows are also updated to the model's values on
    the next run).
  - **Delete rows the seed does not hold** (with Keep as the model has them): the table holds exactly the seed's rows.
  - **Row key** (a table seed): the primary key, or a unique constraint, that finds a row again on the next run.
  - **Rows in a CSV file**: the rows move to `<seed>.csv` beside the seed file (a header of `@id` and the column ids, one
    row per line), which suits seeds of thousands of rows and spreadsheet editing; the grid, validation and generation read
    it the same way, and a save writes it back. Untick to bring the rows back into the seed file.

  An entity's seed reaches the table its binding writes: the field map gives the columns and the binding's constants are
  added to every row (a read-only binding writes none). With a table per type, the base's table gets the row first, with the
  entity's type code; each child table gets a row per list item (or one for a single value object), with the owner's key and
  the position from 0. A relationship's seed between bound entities writes the rows of its junction table, or, stored on a
  foreign key, updates each row the entity seeds wrote with the key and the relationship's attribute columns. Validation checks a table seed's cells against their columns (type,
  length, precision, NOT NULL), its row keys, and its foreign keys against the referenced table's seeds (MQ7107 to MQ7116),
  and warns when a table receives rows both from its own seeds and from a bound entity's (MQ7113).

  **Natural keys, stable ids and scripted rows.** A table seed may list a foreign key of its table in `columns`, in
  place of the key's own columns, and give in each cell the referenced row's natural key (an email, an invoice number;
  an array for a key of several columns); the engine fills the columns from that row (MQ7111 when no row has the key,
  MQ7126 for a misplaced entry). A `uuid` column with `stableId` gets a value derived from the table and the row key for
  every row the table receives (RFC 9562 version 5, so any tool computes the same; MQ7124, MQ7125). A seed may take its
  rows from a script, `rowsFrom: { "script": "seeds/<name>.js" }` (MQ7127, MQ7128). The grids have no controls for the
  three yet: set them in the seed's or the column's JSON form. The [reference data
  guide](guides/reference-data-and-seeds.md#12-name-a-referenced-row-by-its-natural-key) walks through them, and
  `maquettiste seed preview` shows one seed's rows as a database receives them.

  **Where the rows go.** `sql-ddl`'s `seed.sql` writes the rows of every environment (inserts that skip existing keys, or
  upserts per dialect for Keep as the model has them, and the deletes), and `seed.<environment>.sql` an environment's own
  rows for each environment its `environments` parameter names. The `seed-data` pack writes them as files for a loader:
  per database a `manifest.json` and one CSV per table, or one `seed-data.json` (`format`), in database terms and foreign
  key order; `csharp-dapper` with `seedLoader` generates a `SeedDataLoader` that applies them. See `packs/seed-data/README.md`.
- **Generate**: Plan renders every template unit and shows what would change, grouped by unit with the reason each
  renders (see "How the plan explains itself" below); pick a file to see its diff; Apply writes the plan. Generation runs as a job and reports progress; the run history stays in the panel. Clear, beside the Run history heading, deletes the finished runs and their stored plans (not while a run is queued or running), so a plan you have not applied must be made again. The Generate
  explorer and the pack editor (below) show and change what each pack does.
- **Settings**: the project's settings, one tab each; the tab you left is the one Settings opens on next time.
  - **General**: the project's name and branding (below).
  - **Tags**, **Categories**, **Stereotypes**: the global vocabularies (a domain's own are on its editor's tabs).
  - **Conventions**: the naming conventions, for the project (every database) or for one database picked at the top;
    they name what **Create a table for this entity…** and **Create tables…** write and the name the foreign key dialog
    proposes; they never decide which entities a database stores.
    **comments** says where the database comments of tables and columns come from when none is written: with
    **descriptions** (the default) a column takes its own description, else its attribute's, and a table its own
    description, else its entity's (a junction table its relationship's); with **none** only explicit comments are
    written. The sql-ddl pack writes them (`COMMENT ON` for PostgreSQL and Oracle, a description property for SQL
    Server, `COMMENT` in the definitions for MySQL, a `--` line for SQLite) while its `comments` parameter is on.
  - **Locales**: the content locales (see "Translating the model in the editor").
  - **Validation**: the severity of each built-in rule (see "Settings › Validation" below).
  - **Type maps, outputs, formatters**: the output allowlist (`outputs.allow`), the type maps, the formatters and the
    packs, shown read-only; edit `maquettiste.json` to change them. A type map entry changes the native type of every
    value of a built-in type in a dialect (`typeMaps.postgresql.binary`); to change it for one kind of value only, give a
    custom type its own native types instead, which win over the type map.
  - **Explorer**: your preferences in this browser (Highlight related elements), your saved scopes and the team scopes
    from `maquettiste.json`.
- **Settings › Verbs** holds the verbs that events, automatic moves and operations may name. See [Verbs](#verbs).
- **Settings › General** names and brands the project and holds its own properties.
  - **Project name**: the name in the top bar and the browser tab, `name` in `maquettiste.json` (the field
    `maquettiste init --name` writes). The top bar and the tab follow as you type; Save writes it.
  - **Properties**: key to text values every pack's templates read as `project.properties.<key>` (a base namespace, a
    company name); see "Project properties" under the pack reference. Add property, then Save; a key that a template
    could not name (a dot, a leading digit) or a key used twice is refused before the save.
  - **Icon**: an SVG or a PNG of at most 512 KB, shown in the top bar, the browser tab and the sign-in page; without one
    the M mark is used. Upload stores it under a new name, `.maquettiste/branding/icon-<hash>.svg` (or `.png`), so the
    saved icon stays until you save; Save points `branding.icon` at it and removes the uploads it no longer names, and
    Discard keeps the saved icon. An SVG is stored without its scripts, event handlers and external references (the page lists what was
    removed). **Use the default mark** goes back to the M.
  - **Primary color**: one per theme, `branding.colors.light` and `.dark`, as `#rrggbb` (or `#rgb`). The accent, focus
    rings and selection follow it, and it is also a text color and the fill behind button text. A color with less than
    4.5:1 contrast against the theme's surfaces gets a warning (below 4.5:1 accent text is hard to read, below 3:1 the
    accent, focus rings and selection are hard to see), and so does one whose button text reaches less than 4.5:1; the
    warning states the ratios. **Reset** goes back to the built-in accent.
  - The rules: MQ8001 for a color that is not hex, MQ8002 for an icon that names no `.svg` or `.png` file under
    `branding/`, MQ8003 for an icon that is not a safe SVG or a PNG of at most 512 KB. A save that breaks one is refused
    with the message; a hand edit shows it in Problems.
- **Settings › Validation** <a id="settings-validation"></a> lists every built-in rule, grouped by family (Model files,
  References and vocabularies, Model structure, Databases and mappings, Migrations, Extensions and script rules, Packs
  and generation, Reference types, Seeds, Localization, Branding, Processes, Actors and gates, Lifecycles, Scenarios,
  Process import and export, Process expressions and simulation), with its id, description and default severity. Each row's
  picker is **Default** (the engine's severity), `error`, `warning`, `info` or `off`; the model file rules (MQ1xxx) have
  no `off`. The filter box matches an id or a word of the description; a changed row shows a dot until you save, the
  count says how many rules are overridden, and **Reset all** sets every picker back to Default. Save writes only the
  overrides to `validation.rules` in `maquettiste.json` (Default removes the rule's entry) and the Problems panel
  revalidates; Discard drops the unsaved changes. The rows take the keyboard: the arrow keys move between rows, Enter
  moves into the picker, whose arrows change the value. The same catalog is `GET /api/validation/rules`; the MCP tool
  `list_validation_rules` summarizes it by family and pages its entries.

## Binding entities to tables, views and queries

A database knows nothing about entities: it holds tables, views, routines, types and queries, each with its own columns. An
entity says how it reads from and writes to a database in its own file, with a **binding** per database (`bindings` in the
entity's JSON). A binding is written down whole: where the entity reads, the columns that carry a fixed value, which column each
field reads, what happens to the columns no field maps, where it writes back and how it deletes. No table follows an entity: a database holds
only the tables written for it.

In the editor, all of this is done from the entity side (below, [Storage: binding an entity](#storage-binding-an-entity)); the
database side shows tables, views and queries and never the entities stored in them. The file shape, the rules and the command
line follow.

### The file shape

```json
{
  "kind": "entity",
  "id": "01K6BND0000000000000000010",
  "name": "InvoiceNote",
  "key": { "attributes": ["01K6BND0000000000000000011"], "strategy": "uuid-v7" },
  "attributes": [
    { "id": "01K6BND0000000000000000011", "name": "id", "type": "uuid", "required": true },
    { "id": "01K6BND0000000000000000012", "name": "invoiceId", "type": "uuid", "required": true },
    { "id": "01K6BND0000000000000000013", "name": "body", "type": "text", "required": true },
    { "id": "01K6BND0000000000000000014", "name": "createdAt", "type": "datetimeoffset", "readOnly": true }
  ],
  "bindings": [
    {
      "id": "01K6BND0000000000000000015",
      "database": "01J92P0V1QRN2181XM2ZWE02W4",
      "source": "01K6BND0000000000000000001",
      "constants": [{ "column": "01K6BND0000000000000000003", "value": "invoice" }],
      "fields": [
        { "attribute": "01K6BND0000000000000000011", "column": "01K6BND0000000000000000002" },
        { "attribute": "01K6BND0000000000000000012", "column": "01K6BND0000000000000000004" },
        { "attribute": "01K6BND0000000000000000013", "column": "01K6BND0000000000000000005" },
        { "attribute": "01K6BND0000000000000000014", "column": "01K6BND0000000000000000006" }
      ],
      "columns": [{ "column": "01K6BND0000000000000000006", "status": "database" }]
    }
  ]
}
```

- `database`: the database. One binding per database (two are MQ4050).
- `source`: what the entity reads, the id of a table, a view or a query of that database.
- `constants`: columns with a fixed value, as many as you need (an entity type, a tenant): every read filters on them and
  every insert sets them. A value is a string, a number or true/false; leaving it out means NULL.
- `fields`: each field names an attribute of the entity (inherited and stereotype attributes included), a member of a value
  object attribute as `attributeId.memberId` (deeper for a value object nested in it, `attributeId.memberId.memberId`; a path
  that ends at a nested value object or a list maps a JSON column), or the relation end a to-one navigation leads to (for its
  key), and the source column it reads, by the column's id or key or by its name.
- `columns`: the source columns no field maps, each with why: `ignored` (the entity does not use it), `database` (the
  database fills it, by a default or a trigger, and it is never written) or `computed`. A field's column may be listed too:
  `database` or `computed` then means the field is read but never written, as `created_at` above.
- `write`: `{ "table": <table id> }` or `"none"`. Without it the entity writes its source when that is a table and nowhere
  when it is a view or a query. A write table other than the source matches each field's column by key, then by name.
- `delete`: `"key"` (the default when the entity writes), `{ "soft": { "column": <column>, "value": <value> } }` (sets the
  column instead; reads then leave out the rows it marked) or `"none"`.
- `discriminatorColumn`: on a base entity's binding, the column that holds each row's type when the base and the entities
  derived from it share one table (see [A base and its subtypes in one table](#a-base-and-its-subtypes-in-one-table)).
- `discriminatorValue`: the entity's type code in this database, a string or a whole number. Without it the code is the
  entity's name.
- `baseForeignKey`: on a derived entity's binding to a table of its own, the foreign key of that table that references its
  base's table (see [A table per type](#a-table-per-type)).
- `childTables`: the list attributes and single value objects kept in a table of their own (see
  [An attribute in a table of its own](#an-attribute-in-a-table-of-its-own)).
- `provenance`: `{ "columns": { "<column id>": "<name part>:<type part>" } }`, what each column of a table file looked
  like when an operation last followed it (see [Provenance and drift](#provenance-and-drift)). The engine writes it; you
  never need to, and removing it stops the drift report for that binding.
- `checks`: the ids of the entity's checks that the write table enforces (see [Checks a binding
  enforces](#checks-a-binding-enforces)).
- `description`, `tags` and `properties` annotate the binding like any other part of the model.

Every column of the source must be accounted for: a field, a constant, a `columns` entry, or a column that fills itself (an
identity, a computed column, a column with a default). Any other column is warning MQ4047, so nothing a table holds goes
unnoticed.

### One table, several entities

The billing sample keeps notes on invoices and on customers in one table, `notes (id, entity_type, entity_id, body,
created_at)`. `InvoiceNote` above and `CustomerNote` both bind to it; their constants (`entity_type = 'invoice'` and
`entity_type = 'customer'`) tell their rows apart: reading invoice notes never returns a customer note, inserting one sets the
type, and updates and deletes find their row by key and type. The editor shows the two bindings on each entity's Storage tab;
for tools, the API's and the agent server's database view shows `boundBy` on each table, view and query, with each binding's
constants.

### A base and its subtypes in one table

When entities derive from a base and all keep their rows in one table, name the type column once, on the base's binding,
with `discriminatorColumn`. Every derived entity's binding to the same database then uses that column. Each entity's type
code is its binding's `discriminatorValue`, or its name when there is none. Take a table `notes (id, kind, entity_id, body,
created_at)` that holds `Note` and the notes derived from it:

```json
{
  "kind": "entity",
  "id": "01K6BND0000000000000000020",
  "name": "Note",
  "bindings": [
    {
      "id": "01K6BND0000000000000000024",
      "database": "01J92P0V1QRN2181XM2ZWE02W4",
      "source": "01K6BND0000000000000000001",
      "discriminatorColumn": "kind",
      "discriminatorValue": "note",
      "fields": [
        { "attribute": "01K6BND0000000000000000021", "column": "id" },
        { "attribute": "01K6BND0000000000000000022", "column": "body" },
        { "attribute": "01K6BND0000000000000000023", "column": "created_at" }
      ],
      "columns": [
        { "column": "entity_id", "status": "ignored" },
        { "column": "created_at", "status": "database" }
      ]
    }
  ]
}
```

```json
{
  "kind": "entity",
  "id": "01K6BND0000000000000000030",
  "name": "InvoiceNote",
  "base": "01K6BND0000000000000000020",
  "bindings": [
    {
      "id": "01K6BND0000000000000000032",
      "database": "01J92P0V1QRN2181XM2ZWE02W4",
      "source": "01K6BND0000000000000000001",
      "discriminatorValue": "invoice",
      "fields": [
        { "attribute": "01K6BND0000000000000000021", "column": "id" },
        { "attribute": "01K6BND0000000000000000031", "column": "entity_id" },
        { "attribute": "01K6BND0000000000000000022", "column": "body" },
        { "attribute": "01K6BND0000000000000000023", "column": "created_at" }
      ],
      "columns": [{ "column": "created_at", "status": "database" }]
    }
  ]
}
```

- Reading `InvoiceNote` returns the rows with its code: `WHERE t.kind = 'invoice'`. When other entities derive from it and
  keep their rows in the same table, reading it returns theirs too: `WHERE t.kind IN ('invoice', 'urgent')`.
- Its updates and deletes find their row by key and by the same codes, so they never touch a row it cannot read.
- Its insert writes its own code.
- Reading the base returns every row of its hierarchy, subtypes included: `WHERE t.kind IN ('note', 'invoice', ...)`, its
  own code and those of the entities derived from it in that table. Rows another entity keeps in the same table stay out.
  Its updates and deletes find their row by key and the same codes. Its insert writes its own code. A base is saved only
  when its binding writes, so give an abstract base `"write": "none"`.
- A field on the type column is read but never written, as a field on a constant's column is. A soft delete may not set
  the type column (MQ4124), since that would overwrite the code.
- A derived entity that keeps its rows in the base's table inherits the column and may not name its own (MQ4126). A
  derived entity bound to another table may name its own `discriminatorColumn` there; it and the entities below it in
  that table then use it.

Constants still work beside the type column, for a tenant for example. The database view's `boundBy` shows each binding's
type column, code and filter codes beside its constants. A relation end with several types whose targets share the table
picks each target's rows by its code too. Templates find the column and the codes on the
binding: `discriminator_column` (with `column_name`, `value` and `codes`) in a template, and `discriminatorColumn` in the
resolved model.

**In the editor.** Open the entity, then its Storage tab. Each binding card has a Type column section, shown only for an
entity in a hierarchy (one with a base, or with entities derived from it):

- On a base entity, pick the column from the Column list (the columns of the binding's source) and fill Type code, the
  base's own code (it defaults to the entity's name). Choose None to remove the column. A line beside them reads "Reads
  keep" and lists the codes its reads, updates and deletes keep: its own and those of the entities derived from it that
  read the same table.
- On a derived entity, the section says "Type column `kind`, from Note": the column is the base's and is read only. Its own
  Type code field shows the entity's name until you type a code; empty it to go back to the name. "Reads keep" lists the
  codes it reads.
- An entity outside a hierarchy has no Type column section. A derived entity that keeps its rows in another table than
  its base, or whose bases name no column, picks its own column like a base. If a derived entity's binding names a
  column while a base's binding in the same table does too, the card says the base's applies and offers to remove it.
- A numeric code is written as a number when the column holds integers, as text otherwise.

Problems with the column or the codes (MQ4122 to MQ4126) appear in the Problems panel as for any binding.

### A table per type

A derived entity can keep its own attributes in a table of its own, joined to its base's table. Each row of that table is
one row of the base's table: its primary key is also a foreign key to the base's key. The derived entity's binding names
that foreign key in `baseForeignKey`.

Say every payment is a row of `payments (id, kind, amount)`, with an identity `id`. A card payment adds a row to
`card_payments (payment_id, last4)`, whose foreign key `fk_card_payments_payment` references `payments (id)`. `Payment`
binds to `payments` and names its type column, as in the section above. `CardPayment` binds to `card_payments`:

```json
{
  "kind": "entity",
  "name": "CardPayment",
  "base": "01K6BND0000000000000000040",
  "bindings": [
    {
      "id": "01K6BND0000000000000000052",
      "database": "01J92P0V1QRN2181XM2ZWE02W4",
      "source": "01K6BND0000000000000000011",
      "baseForeignKey": "01K6BND0000000000000000013",
      "discriminatorValue": "card",
      "fields": [{ "attribute": "01K6BND0000000000000000051", "column": "last4" }]
    }
  ]
}
```

- The base's binding maps the inherited attributes and the to-one relation ends the base holds, with its constants and its
  type column. The derived binding maps only what the entity adds. A field for an inherited attribute is MQ4132.
- The key is the foreign key's columns, named after the base's key fields: `payment_id` is the field `id`. The binding maps
  no field for it, and the column counts as mapped.
- Reading a card payment joins the tables: `FROM card_payments t JOIN payments b1 ON b1.id = t.payment_id`, with the base's
  fields first. When the base has a type column, the read keeps the card payment's code and those of the entities derived
  from it: `WHERE b1.kind IN ('card', 'corporate-card')`.
- Inserting writes the `payments` row first, with the card payment's own code (`'card'`) and the base's constants. The id the
  database makes comes back (`RETURNING`, `OUTPUT INSERTED`, `LAST_INSERT_ID()` or `RETURNING … INTO`, by dialect), and the
  `card_payments` insert takes it as `@id`.
- An update writes each table. A delete removes the `card_payments` row first, then the `payments` row (or the foreign key's
  `onDelete: cascade` does). A soft delete is the base's: it marks the `payments` row and leaves the other. Leave `delete`
  out of the derived binding and it follows the base. Reads leave out the rows the base's soft delete marked, whatever the
  derived binding deletes, a read-only one included.
- Deleting through the base's binding removes only the `payments` row. When the base deletes by key, give the foreign key
  `onDelete: cascade`, or that delete fails for a card payment (warning MQ4136).
- Reading `Payment` returns every payment, card payments included, without joining `card_payments`. With a type column the
  code says which kind each row is. Without one, the derived binding's `exists` statement tells whether a payment has a
  `card_payments` row.
- The chain can go on: `CorporateCardPayment` binds to `corporate_card_payments`, whose foreign key references
  `card_payments`. Its reads join both tables above it, and its insert writes all three, root first.
- A hierarchy can mix the two ways. A bank transfer can keep its rows in `payments` with its own code, while card payments
  join a table of their own. Each binding says which it is.
- A subtype can also share a table-per-type table: an entity derived from `CardPayment` bound to `card_payments`, with no
  `baseForeignKey`, maps its key and the card columns there and shares `CardPayment`'s join to `payments`.

Binding an entity this way changes no table. The tables, keys and DDL are what the table files say.

Templates find the joins on the binding: `base_foreign_key`, and `bases`, the tables above its own, nearest first. Each base has
`binding` (the base's binding), `foreign_key` and `discriminator_column` (the base's type column with this entity's code).
`binding_sql(binding.bases[i], "insert")` renders that table's insert for the derived entity; `update` and `delete` work the
same way. The binding's own `insert`, `update` and `delete` write its own table only, and `binding_sql(binding, "exists")` is
the probe. The binding's SQL preview shows the probe and each base's statements, by level. In the resolved model the binding has `baseForeignKey`, `key` and `bases`.

**The rules.** MQ4128: the foreign key is not one of the binding's table, or does not reference the base's table. MQ4129:
its columns are not the table's whole primary key, or it does not reference the base's key. MQ4130: no base of the entity
is bound to the database. MQ4131: the binding writes while the base's binding writes no table (a base read from a view or
query leaves the derived binding read only). MQ4132: a field maps what the base's binding maps. MQ4133: the binding keeps its
rows in its base's table. MQ4134: under a base that deletes softly, a binding that writes deletes by key or never; or it
deletes softly under a base that does not. MQ4135: a check the binding lists reads an attribute a base's table stores, since a
check goes into one table. MQ4136 (a warning): the foreign key does not cascade on delete while the base deletes by key.

**In the editor.** Open the derived entity's Storage tab. When a base is bound to the same database, the binding card has a
**Base table** section:

- The list offers only the foreign keys of the binding's table that reference the table of the base's binding and whose
  columns are the table's whole primary key. Pick one to set `baseForeignKey`; **None** removes it. A binding that keeps its
  rows in the base's table says there is no join.
- Under the pick, a table shows the joined key columns: the column, the base's column it references and the base's key
  attribute it carries. The key comes from this foreign key, so the field map offers no field for it. Picking a key also drops
  fields that map what the base's binding maps, which the engine refuses beside it (MQ4132).
- The inherited attributes and to-one ends are "stored by the base's binding": the field map leaves them out and says so, and
  the base's binding keeps mapping them.
- MQ4128 to MQ4136 show under the section as you edit; MQ4131 shows with the binding's other problems. The editor checks
  MQ4128 to MQ4131 and MQ4133 itself as far as the tables tell it; the engine's findings fill in the rest.

### An attribute in a table of its own

A list attribute, or a single value object, can live in a table of its own: a child table. A list has one row per item. A
single value object has at most one row. Each row holds the owner's key and the item's value or members, and a list can keep
each item's position.

Say a quote's notes are rows of `quote_notes (quote_id, position, text, author)`. The foreign key `fk_quote_notes_quote`
references `quotes (id)`. The binding of `Quote` names the child table in `childTables`:

```json
"childTables": [
  {
    "id": "01K6BFX0000000000000000161",
    "attribute": "01K6BFX0000000000000000116",
    "table": "01K6BFX0000000000000000140",
    "ownerForeignKey": "01K6BFX0000000000000000145",
    "orderColumn": "01K6BFX0000000000000000142",
    "fields": [
      { "attribute": "01K6BFX0000000000000000116.01K6BFX0000000000000000109", "column": "01K6BFX0000000000000000143" },
      { "attribute": "01K6BFX0000000000000000116.01K6BFX0000000000000000110", "column": "01K6BFX0000000000000000144" }
    ]
  }
]
```

- `attribute`: the entity's list or value object attribute. An inherited one is allowed when the base's binding does not
  store it. A binding with `baseForeignKey` then owns the rows from its own table.
- `table`: the child table. `ownerForeignKey`: a foreign key of the child table that references the binding's write table
  (else its source), on its primary key or a unique key. With a unique key, the binding maps a field for each of its columns.
- `fields`: each path starts with the attribute, then names members, as far down as the value objects go. A list of single
  values (text, numbers, an enum, a reference type) has one field whose path is the attribute itself.
- `orderColumn`: lists only. An integer column that holds each item's position, from 0.
- `constants` and `columns`: as on the binding, for the child table. A child row's own generated id is `database`.

The statements, per entry: `select` reads one owner's rows, ordered by the order column; `delete` removes one owner's rows;
`insert` writes one row. The owner's values are parameters named `owner` plus the owner field (`@ownerId`), and the position
is `@position`. A list of single values names its value `@value`; a member's field is named after its path below the
attribute (`@text`, `@geoLatitude`).

- Writes replace an attribute's rows: delete the owner's rows, then insert the items in order. A template that wants to
  compare and change rows instead has the same columns.
- Insert the owner first, then its child rows. Delete the child rows first, unless the foreign key cascades. A soft delete of
  the owner leaves them.
- A read-only binding reads its child tables and writes none.
- A copy carries an attribute's rows with the copied owner. When the entity's `copy` block says `clear` or `reset` for the
  attribute, the copy has none.
- A child table is not a part: `entity.parts` stays about composition.
- Entries that store different attributes in one table through one owner foreign key each need a constant on one column,
  with different values (MQ4142). Entries of one attribute, in a hierarchy's bindings, share its rows.
- With a table per type, a derived binding's `bases` carry each base's child tables (`child_tables`, each with `child_table`
  and `on_copy`, the derived entity's own merged `onCopy`); the rows go with the derived entity's row.

**Paths of any depth.** A field of a binding, or of a child table, can name a member of a value object nested in a value
object: `<billingAddress>.<geo>.<latitude>` maps `billing_latitude`. A path that ends at a nested value object or a list maps
a JSON column, such as `<billingAddress>.<deliveryNotes>`; another column type is MQ4045 (MQ4140 in a child table), and so
is mapping a value object both whole and member by member. The field is named after the whole path
(`billingAddressGeoLatitude`).

Binding this way changes no table. Templates find the entries on the binding: `child_tables`, each with `attribute`, `is_list`,
`table`, `owner_foreign_key`, `owner` (each column with `referenced_column`, `field` and `parameter`), `fields`,
`order_column`, `constants`, `columns`, `writes` and `on_copy`. `binding_sql(binding.child_tables[i], "select")` renders the
entry's select; `insert` and `delete` work the same way. A field's `members` lists the value object members its path walks.
The binding's SQL preview shows each entry's statements, labelled by its attribute. In the resolved model the binding has
`childTables`, and a field of a nested path has `memberPath`.

**The rules.** MQ4137: the attribute is not the entity's, is neither a list nor a value object, is stored twice, is also a
field, or the base's binding already stores it. MQ4138: the table is not one of the database's, or the owner foreign key is
not the child table's, does not reference the owning table, or references neither its primary key nor a unique key. MQ4139:
no field maps a column the owner foreign key references, or a field maps a column of the owner foreign key. MQ4140: a field
path names no member, a path or column is mapped twice, a value object is mapped both whole and member by member, or a
column is not the child table's, or a constant names a column the entry already uses. MQ4141: the order column is missing,
is not an integer, belongs to the owner foreign key, or is set on a single value object. MQ4142: two entries share a table
and owner key with no constant telling their rows apart. MQ4143 (a warning): the owner key references a unique key whose
field the binding updates, without `onUpdate: cascade`. MQ4144 (a warning): a single value object's table has no primary key
or unique constraint on exactly the owner columns. A child table column nothing accounts for is MQ4047, and a member no field
maps is MQ4058.

**In the editor.** The binding card has a **Child tables** section when the entity has a list or a value object to store, or a
binding already stores one:

- **Add child table** takes the attribute picked beside it (the entity's own and inherited lists and value objects that no entry
  stores and the base's binding does not store). Each entry then shows, for that attribute:
  - **Table**: the child table. Picking it starts the entry: the owner key when exactly one foreign key fits, the item's members
    mapped to columns of the same name, and for a list an integer column named like a position as the order column.
  - **Owner key**: the foreign keys of the child table that reference the owning table's primary or a unique key; no other is
    offered.
  - **Order column** (lists only): the integer columns not otherwise used. **None** keeps no position.
  - **Members** (a list of single values shows the attribute itself): a column for each, to any depth (`geoLatitude` for a
    value object nested in a value object), with its status. A nested value object or list can take one JSON column.
  - **Constants**, as on the binding, so several attributes can share one table.
  - **Columns**: every column of the child table with what accounts for it: mapped, constant, **owner key** or **item
    position** (read only), ignored, filled by the database, computed, an identity, a default, or unaccounted.
- The remove button takes the entry away and leaves the table; the attribute is then in the binding's field map again. Adding
  an entry removes the binding's fields that mapped the attribute.
- MQ4137 to MQ4144, MQ4047 and MQ4058 for an entry show inside it, where they point. The editor checks the table, the owner key,
  the fields, the order column, unaccounted columns and unmapped members itself; the engine's findings fill in the rest.

### A read-only entity over a query

An entity can read a query of the database: its fields name the query's columns (its select list's names). The billing
sample's `RevenueMonth` reads the `RevenueByMonth` query (month, invoice count, revenue); a query source does not write, so
the generated repository has `GetAsync` and `ListAsync` (taking the query's parameters first) and no insert, update or delete.

A query written as SQL text can be the source too, and the entity's repository then runs your own SQL. Its fields name the
declared columns. The binding wraps the text as a derived table, `FROM (<text>) q`, with the query's parameters first. The
query must return rows and change none: one that lists `writes`, or declares no columns, is MQ4044. On a SQL Server
database a derived table may not start with `WITH`, and may not end with an `ORDER BY` unless `OFFSET`, `FETCH` or `TOP`
goes with it; MQ4097 warns before the statement fails there. A built query with named queries is read too: the binding
puts its `WITH` first. On the entity's Storage tab the source picker lists written-as-SQL queries with the others, and
a query that changes data or has no columns shows one line: "This query changes data; an entity can only read through a
query that returns rows."

### What the statements look like

The engine renders each binding's five statements for any dialect: `select`, `select-by-key`, `insert`, `update` and
`delete`. Parameters are named after the fields, and a query source keeps its own parameters' names, so none may share a
field's name (MQ4121). Constants and type codes are literals, and a field on a column a constant or the type column
writes is read but never written: the value goes in once. The columns the database fills are never written, and a
generated key comes back from the insert (`RETURNING`, `OUTPUT INSERTED`, or `SELECT LAST_INSERT_ID()` on MySQL):

```sh
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:8080/api/model/entities/01K6BND0000000000000000010/bindings/01K6BND0000000000000000015/sql?dialect=postgresql"
# {"preview":{"select":{"sql":"SELECT t.id AS id, t.entity_id AS invoiceId, t.body AS body, t.created_at AS createdAt\nFROM billing.notes t\nWHERE t.entity_type = 'invoice'", ...},
#  "insert":{"sql":"INSERT INTO billing.notes (id, entity_id, body, entity_type)\nVALUES (@id, @invoiceId, @body, 'invoice')", ...}, ...}}
```

Templates use the same text through `binding_sql binding "insert"` (and `binding_sql_parameters`), with `entity.bindings["main"]`;
the csharp-dapper pack builds a bound entity's repository from it.

### Checks a binding enforces

An entity's checks, written in the [expression language](#expressions), hold for every record of the entity, and the
generated code can check them before a write. A table enforces one only when a binding lists it, since a database holds
only what is mapped to it. To make the `invoices` table of the billing sample enforce the check `dueAfterIssue`
(`issuedOn <= dueOn`, pointing at `issuedOn`):

1. Write the check in the entity's `checks` (see [Where expressions go](#where-expressions-go)).
2. List its id in the binding's `checks`:

   ```json
   "bindings": [
     {
       "id": "<the binding's id>",
       "database": "01J92P0V1QRN2181XM2ZWE02W4",
       "source": "<the invoices table's id>",
       "fields": [ ... ],
       "checks": ["<the dueAfterIssue check's id>"]
     }
   ]
   ```

3. Validate, then generate. The check is lowered through the binding's field map onto its write table and named by
   the naming conventions from the check's name, so sql-ddl writes
   `CONSTRAINT ck_invoices_due_after_issue CHECK (issued_on <= due_on)` into `invoices.sql`, with no template change.

A listed check that reads an attribute the binding does not map to its write table, or maps to a fixed-length column,
and a binding with no write table, are MQ3110: the generated code reads the value without padding, so a padded column
could answer otherwise. A check that no binding lists, while a binding with a write table maps every attribute it
reads, is the warning MQ3115, so a check added to the entity is not left out of the table without a word; set its
severity to `error` to require every such check in a table, or `off` to check in the generated code only. A binding
that lists nothing adds no check.

### Materialize, both ways

**A table for each entity** (`materialize-tables`; in the editor, **Create a table for this entity…** and **Create
tables…**). `materialize-tables` writes designed tables shaped by the naming and type conventions (columns, keys, uniques,
indexes, foreign keys, comments, key sequences) and binds each entity to them, every column mapped. It proposes the tables
itself, only when you ask; it never makes the model follow storage. The tables follow these shapes:

- **A hierarchy** is named whole: a base with every entity derived from it. Part of a hierarchy is refused, and so is a
  hierarchy with an entity already bound to the database. The
  `hierarchy` parameter says how it is stored: `one-table` (one table with a type column; the base's binding names it in
  `discriminatorColumn`), `per-concrete` (a table per concrete entity holding every attribute, inherited ones too; an
  abstract base gets no table) or `per-type` (a table per entity; each derived table's key is also its foreign key to the
  base's table, and the derived binding names it in `baseForeignKey`). Give one shape for every hierarchy, or one per
  hierarchy by its base entity's id. Without one, a hierarchy takes the conventions' shape (one table by default). The binding holds each entity's type code.
- **A list attribute** goes to a table of its own, one row per item, with the owner's key and a `position` column (the
  `childTable` and `orderColumn` conventions name them), and the binding gets a `childTables` entry. With `listStorage`
  `json` it goes to a JSON column instead. Give one storage for every list, or one per attribute id. Without one, a list
  takes the conventions' storage, else a table. A single value object stored as a table gets a child
  table too, and a list of a reference type gets the table the sql-ddl pack used to make for it (one code column).
- **Relationships.** A many-to-many relationship between entities in the request (or one in the request and one already
  bound) gets a designed junction table, and its relation mapping names it, each end's foreign key and the columns of its
  own attributes. A one-to-many relationship's mapping names its foreign key. An existing relation mapping is updated, never
  duplicated.
- **Defaults.** An attribute's default expression (`now`, `today`, `new-uuid`) becomes the column's SQL default for the
  database's dialect, so the table states it.

The committed schema snapshot follows, so the schema does not change. The next run writes one migration that holds only the write's `rekey` fact: its ledger rows, wrapped in a
transaction, and no other schema change. That fact also adopts what the sql-ddl pack had created outside the snapshot (a lookup
table, a list's table, a reference column's constraint, a default expression) so the run reads it as already there; an undo
before that run gives it back to the pack. Since seed.sql no longer creates those tables and constraints, the migration creates
them where they are missing (`CREATE TABLE IF NOT EXISTS` and the dialect's guards): a database built from the migrations alone
gets them, with a lookup table's rows before the foreign keys that reach them, and one where the earlier seed.sql made them is
left as it is. The reference type's seed is set to `apply: converge` and `delete: true` (when it has one seed), so seed.sql keeps
updating its rows by code and deleting retired codes, as it did for the lookup table. Undone and run again, it gives the tables, their columns and the key sequences the ids they
had the first time (the snapshot remembers them), so the snapshot still reads them as the same tables. From then on the
tables are yours. An entity already bound to the database is refused (MQ4055), so running it twice is harmless.

The preview answers `choices` beside the plan: each hierarchy with the shape it used and its default, and each list
attribute with its storage and default, so a tool can offer them.

A column that holds a reference type's codes becomes a plain column of the code's type, and the table declares the
constraint the database has today, under the name the sql-ddl pack gave it: a foreign key into the type's table (the table a
type binding names, or its lookup table, which becomes a designed table bound to the type), or a CHECK listing today's codes.
A PostgreSQL enum column keeps its type when a database type of that name exists; without one, materialize refuses. It never
guesses a pack's setting: a reference type with no storage strategy (the pack falls back to its own parameter) or a strategy
key of the project's own is refused, naming the type; set `conventions.referenceStorage` (or the type's own storage) to
`lookup-table`, `check` or `native`. A list of a reference type the pack kept in an enum array, a list attribute of a
relationship kept in a table, a table inside a child table, and a relationship to an abstract base stored as a table per
concrete entity (it has no table; store the hierarchy as one table or a table per type) have no binding form yet:
materialize refuses them, naming the attribute or relationship. The preview still answers its `choices`, so another shape
or storage can be picked.

**An entity for each table** (`materialize-entities`; in the editor, **New entities from tables…**). For designed or
imported tables (or views), `materialize-entities` writes an entity per table in the package you name: the singular of
the table name in Pascal case, one attribute per column, the key from the primary key, and a binding to the table.
Foreign keys between the picked tables, or to a table an entity is already bound to, become many-to-one relations naming
those foreign keys. Each attribute takes its column's physical type and facets: a table names no enum, reference type or
scalar type, so retype an attribute yourself when its column holds codes or kinds. A table an entity is already bound to
is refused.

**Attributes from the table's columns** (`materialize-attributes`; in the editor, on the binding card of the Storage tab,
**Add attributes for the unmapped columns**, or **New attribute** in a column's *Account for*). An entity you made yourself and
bound to a table takes an attribute per column its binding leaves unmapped, named and typed by the same rule, each mapped to its
column; a column you marked ignored keeps its listing until you name it. Its key, constants, write and delete stay as they are.
An entity with no binding to the database, a query source, or a column already mapped is refused.

**Columns for the entity's attributes** (`materialize-columns`; in the editor, in the field map, **Add columns for the
unmapped attributes**, or **New column** in an attribute's *Column*). The other way round: a bound entity whose table is a table
file gets a column per attribute its binding leaves unmapped, named and typed as your conventions would project it, each mapped to
its attribute. A column name the table already has is left for you to map; a to-one navigation's column gets no foreign key (add
it in the table editor).

```sh
maquettiste model materialize tables --database main Invoice Customer --dry-run   # what it would do
maquettiste model materialize tables --database main Invoice Customer             # do it
maquettiste model materialize entities --database main --package Billing suppliers supplier_contacts --dry-run
maquettiste model materialize attributes --database main Supplier                 # every unmapped column
maquettiste model materialize attributes --database main --column note Supplier   # just that one
maquettiste model materialize columns --database main Supplier                    # a column per unmapped attribute
```

Over the API: `GET /api/model/databases/{id}/materialize` lists the entities with no binding to the database and the tables and views with the entities bound to each; `POST /api/model/databases/{id}/materialize/preview`
with `{ "op": "materialize-tables", "entities": [...] }` or `{ "op": "materialize-entities", "tables": [...], "package": "..." }`
shows the plan (creates, updates, deletes, notes, diagnostics) without writing; `POST /api/model/batch` applies it with
`{ "op": "materialize-tables", "database": "...", "entities": [...] }`. The agent tools are `get_materialize_status`,
`preview_materialize` and `apply_batch` (docs/mcp.md).

Deleting a table, view, query or database a binding names is refused while the binding names it; with **remove references**
or **delete dependents**, the binding goes and the entity stays.

### Provenance and drift

Tables you bind to keep changing: a migration adds a column, someone renames one, a type widens. The binding keeps
working, because it names columns by id, but the entity stops following the table. So a binding records its
**provenance**: for each column of its source, two short hashes, one of the name (ignoring case and separators) and one
of the type (type, subtype, length, precision, scale, native type, nullable). It is never a copy of the
table, and it holds no date or author, so model files stay the same byte for byte. Only a designed or imported table has
provenance; a view, a query or a table the database makes from an entity has no column ids to record.

The engine's operations write it: `materialize-tables` and `materialize-entities` record every column of the table they
bind; `materialize-attributes`, `materialize-columns` and `map-by-name` record the columns whose fields they write
(every column when the binding has none yet); `resync-binding` records every column again. A save by hand leaves it as
it is, and the editor's Auto-map and **Map by name…** do not record it yet. A stereotype fold moves its keys with the
column ids it rewrites, so a fold reads as no drift.

**Drift** compares the table with what was recorded:

- **added**: a column not recorded that nothing in the binding names (no field, constant, listing or soft delete),
  whatever the database fills;
- **renamed** and **retyped**: a column a field maps whose name or type changed;
- **removed**: a recorded column the table no longer has.

A column that changed but that no field maps (a constant, a listed column) is not drift: nothing in the entity follows
it.

How the rules split the work: MQ4047 stays as it was, on every binding, for a column nothing accounts for, new or old.
MQ4087 is for a binding with provenance: a column a field maps that was renamed or retyped since it was recorded, one
warning per binding listing the columns. MQ4088 says the provenance does not describe the source (the binding was
pointed at another table by hand, or its source is not a table file); the provenance is then read as none. An added
column the database fills is accounted for, so no rule reports it; the drift report and a re-sync list it. A removed
column a field still maps is MQ4045. All three take the severity `validation.rules` sets; at `error` they fail
validation and stop generation, while a save that renames a column is never refused for drift.

**Re-sync** (`resync-binding`) brings each named binding into step with its table file in one batch, all or nothing:

1. an attribute whose name followed its column's old name takes the column's new name, as materialize names attributes;
   an attribute that never followed its column keeps its name, and `keepNames` keeps every name;
2. an attribute whose column's type changed keeps its reference type, enum or scalar type when the new type still fits,
   and otherwise takes the type materialize would write; its facets and `required` follow the column;
3. the attributes the binding leaves unmapped are mapped by name to free columns;
4. each added column still free gets an attribute, mapped to it;
5. the field of a removed column goes; its attribute stays;
6. the provenance is recorded again (only the named columns' entries with `columns`).

A renamed or retyped attribute keeps its id, so every link holds; renaming it changes generated names, and when the
entity is also bound in another database the dry run lists the migration facts that change would record.
Attributes from a base entity or a stereotype are never renamed or retyped; a note names them. A binding already in step
is skipped with a note, and a re-sync of bindings that are all in step is refused (MQ4089). Re-sync never deletes
attributes and never adds or changes columns: the entity follows the table, never the reverse.

**Map by name** (`map-by-name`) maps every attribute a binding leaves unmapped to a free column of the same loose name:
lowercase, with every character that is not an ASCII letter or digit dropped. An attribute matches by its name, a member
of a value object attribute as `attributeMember`, and a to-one navigation's key as the navigation's name plus `Id` (or
without `Id`). Each column matches once, in the table's column order. Fields name a table file's columns by id and a
view's by name; a query source is refused.

```sh
maquettiste binding drift                                       # bindings with something to report
maquettiste binding drift --database main Invoice --all         # also the ones in step
maquettiste binding drift --check                               # exit 2 when a listed binding drifts
maquettiste binding map --database main Supplier --dry-run      # map by name, and record provenance
maquettiste binding resync --database main Invoice --dry-run    # what a re-sync would change
maquettiste binding resync --database main Invoice --keep-names
maquettiste binding resync --database main Invoice --column due_on
```

`--column` takes a column's key or physical name and serves one entity. The drift report reads files only. Over MCP,
`get_binding_drift` answers the same report in pages; `preview_materialize` and `apply_batch` take `map-by-name` and
`resync-binding` (with `keepNames`), and so does `POST /api/model/databases/{id}/materialize/preview`. These operations
read the named entities and their tables only, never the whole model.

### Column comments as descriptions

An attribute with no description of its own shows the comment of the column its entity's binding maps it to: the text
the database gets, which is the column's own comment, or its description by the `comments` convention. With bindings to
several databases, the first by database name that has a comment gives it. The resolved model names that column in
`descriptionColumn`, and generated code documents the attribute with the text (csharp-dapper writes it as the property's
summary). Write a description on the attribute and it replaces both; the comment stays on the table. Value object
members and relation keys take none, since a member is shared by every entity that uses its value object. Materialize
writes no description, so the text stays in one place.

### The rules for bindings

| Rule | Severity | When |
| --- | --- | --- |
| MQ4044 | error | the source is not a table, view or query of the binding's database, or is a query written as SQL text that writes tables or declares no columns, or the write table is not a table of it |
| MQ4097 | warning | a SQL Server binding reads a query written as SQL text that cannot be a derived table there (it starts with `WITH`, or has an `ORDER BY` outside parentheses with no `OFFSET`, `FETCH` or `TOP`) |
| MQ4121 | error | the source query has a parameter with the name of one of the binding's fields (ignoring case); rename the query's parameter, since the statements name their parameters after the fields |
| MQ4122 | error | the type column is not a column of the source or of the write table: the one `discriminatorColumn` names, or the one a derived entity's binding takes from its base |
| MQ4123 | warning | a binding names `discriminatorColumn`, but no entity derived from it has a binding to the database that shares the column in the same table |
| MQ4124 | error | a constant or a soft delete is on the type column, which already holds the entity's type code |
| MQ4125 | error | two entities that share the type column in one table have the same type code, or a type code does not fit the column |
| MQ4126 | error | a derived entity's binding names `discriminatorColumn` while a base's binding in the same table already names one; remove the key, since the column is inherited |
| MQ4128 | error | `baseForeignKey` is not a foreign key of the table the binding writes (else its source), or does not reference the table of the base's binding |
| MQ4129 | error | the base foreign key's columns are not the binding's table's whole primary key, or the columns it references are not the key of the base's binding |
| MQ4130 | error | a binding names `baseForeignKey`, but no base of the entity has a binding to the database |
| MQ4131 | error | a binding with `baseForeignKey` writes, but the base's binding writes no table; the binding is read only |
| MQ4132 | error | a field of a binding with `baseForeignKey` maps an attribute or a to-one end the base has; the base's binding maps it |
| MQ4133 | error | a binding with `baseForeignKey` keeps its rows in its base's table; remove the key |
| MQ4134 | error | the delete of a binding with `baseForeignKey` does not agree with its base's: under a soft-deleting base it deletes by key or never, it deletes softly under a base that does not, or its soft delete names another column |
| MQ4135 | error | a binding with bases lists a check that reads an attribute a base's table stores |
| MQ4136 | warning | the base foreign key does not cascade on delete while the base's binding deletes by key, so a delete through the base fails for that subtype |
| MQ4137 | error | a child table stores an attribute that is not the entity's, is neither a list nor a value object, is stored twice, is also a field, or is stored by the base's binding |
| MQ4138 | error | a child table is not a table of the database, or its owner foreign key is not the child table's, does not reference the owning table, or references neither its primary key nor a unique key |
| MQ4139 | error | no field of the binding maps a column the owner foreign key references, or a child table field maps a column of the owner foreign key |
| MQ4140 | error | a child table field names no member path of the attribute, a path or column is mapped twice, a value object is mapped whole and member by member, or a column is not the child table's |
| MQ4141 | error | a child table's order column is missing, not an integer, part of the owner foreign key, or set on a single value object |
| MQ4142 | error | two child table entries store different attributes in one table through one owner foreign key, with no constant telling their rows apart |
| MQ4143 | warning | a child table's owner key references a unique key whose field the binding updates, and the key does not cascade on update |
| MQ4144 | warning | a single value object's child table has no primary key or unique constraint on exactly the owner columns (and constants' columns) |
| MQ4045 | error | a field names nothing of the entity, a column the source does not have, a listed column of no table the binding uses, or maps an attribute or a column twice |
| MQ4046 | error | a binding that writes maps no field for a key attribute |
| MQ4047 | warning | a column of the source or write table is accounted for by nothing |
| MQ4048 | error | a constant names a column the source does not have |
| MQ4049 | error | a binding that writes has a constant whose column is not in the write table |
| MQ4050 | error | two bindings to one database |
| MQ4051 | warning | a constant (or soft-delete value) does not fit its column |
| MQ4052 | error | a write table other than the source has no column for a key field |
| MQ4053 | error | a key delete from a table without a primary key, or a delete with no table to write |
| MQ4055 | error | a materialize operation is refused (something already bound, part of a hierarchy without the rest of it, an unknown hierarchy shape or list storage, a name taken) |
| MQ4087 | warning | a column a binding maps was renamed or retyped since its provenance was recorded |
| MQ4145 | error | a model file still has a key of the older projection format (`byConvention` set to `all` or `packages`, `packages`, an entity mapping's `entity`, `table`, `schema`, `ignore`, `inheritance` or `discriminatorValue`, an attribute's `storage`, `prefix` or `ignore`, a table's `origin`, `entity`, `attribute` or `relation`, a column's `attribute`, `shape: promoted`); one error per file, naming the key and what replaces it; no setting turns it off |
| MQ4146 | warning | a database file has no `byConvention` while some entity is not bound to the database (a new entity, say); the quick fix writes `"byConvention": "none"`; it never blocks a save and no setting turns it off |
| MQ4088 | warning | a binding's provenance does not describe its source: the source is not a table file, or none of the recorded columns belongs to it |
| MQ4089 | error | a `map-by-name` or `resync-binding` operation is refused: an entity with no binding to the database, a source it cannot read, `columns` for more than one entity or naming a column the source lacks, or nothing to map or re-sync |

### The rules for bound and sensitive columns

| Rule | Severity | When |
| --- | --- | --- |
| MQ4082 | error | a column of a table or stereotype file has `typeRef`, removed in 0.28.0; the file does not load. Remove it, and bind the column to an attribute of the type |
| MQ4083 | error | a column a binding maps to an attribute of an enum, a reference type or a scalar type has a type or a facet that cannot hold that type's values: the codes, an enum's stored values, or a scalar type's base and facets |
| MQ4084 | error | a declared foreign key from a column a binding maps to an attribute of a reference type does not point at the code column of the type's bound table, or the type has no binding in that database |
| MQ4085 | warning | a column and an attribute it stores, or that a binding maps to it, state different sensitivities (reported on the binding field) |
| MQ7014 | error | a table seed cell, a column's literal default or a binding constant written into a column a binding maps to an attribute of an enum or a reference type is not a code or stored value of that type |
| MQ7019 | error | a table seed cell or a column's literal default names a former code of the column's reference type (as an attribute's default, `allowedValues` entry or seed cell does); write the code of the row that replaced it |

## Storage: binding an entity

An entity is either **domain only** (it has no binding: it is not stored in any database) or bound to one or more databases,
each binding saying where it reads, which column each field reads, where it writes and how it deletes. Everything about that is
on the entity side: the entity's **Storage** tab, the Domain model's storage actions, and a relationship's **Storage** tab.

### The Storage tab

Open an entity and pick **Storage**. With no binding it says **Domain only: not stored in any database.** (no warning: that is a
choice). When a database still makes a table for it by its conventions (the older format), the note says so and points at
**Create a table for this entity…**, which makes that table explicit.

Each binding is a card, one per database:

- **Source**: the table, view or query the entity reads, grouped as Tables, Views and Queries. Changing it keeps the fields,
  constants and listed columns the new source has. A plain SQL statement as a source is not available yet: write it as a
  view or a query of the database.
- **Constants**: rows of a column and a value (several if you need them, such as an entity type and a tenant). Every read
  filters on them and every insert sets them. A value that reads as a number or true/false is stored as one; an empty value is
  NULL. **Add constant** takes the first free column.
- **Base table** (a derived entity whose base is bound to the same database): the foreign key that joins the binding's table
  to its base's table, for a table per type. See [A table per type](#a-table-per-type).
- **Child tables**: one entry for each list or value object the binding stores in a table of its own. See
  [An attribute in a table of its own](#an-attribute-in-a-table-of-its-own).
- **Field map**: every attribute the binding can map, own, inherited, from a stereotype, each member of a value object
  attribute (`totalAmount`, `totalCurrency`; for value objects nested in value objects, every member at any depth, such as
  `shipToGeoLatitude`) and the key of each to-one relationship (`customerId`), with a column picker. A value object, a nested
  one and a list can each take one JSON column: their row says "as one JSON column", is optional, and Map by name leaves it
  alone. Once a value object is held whole, its members read "held whole above", and mapping a member as well is MQ4045.
  Attributes a child table stores are left out, and so is everything a base's binding stores once the binding names a base
  foreign key; a line under the title names them. The unmapped warning (MQ4058) and this list agree: what is not offered is not
  expected. **Map by name…** lists the attributes without a field whose name matches a free column (case and underscores
  ignored, so `customerId` reads `customer_id`); untick any you do not want, then **Map**.
- **Columns of the source**: every column with what accounts for it: mapped by a field, a constant, ignored, filled by the
  database, computed, an identity, a column with a default, the soft-delete column, **key from the base** (a column of the base
  foreign key), **a relationship's attribute** (a column a relationship's mapping names for its attribute on this table's foreign
  key), or **unaccounted** (in the warning color). The key and relationship statuses are read only.
  **Ignore** accounts for an unaccounted column at once; **Account for** sets ignored, filled by the database or computed,
  or takes the listing away.
- **Write**: **The source table** (the default for a table source), **None (read-only)**, or another table. **Delete**: **By
  key**, **Soft delete** (a column and the value it is set to; reads then leave those rows out) or **None**; a read-only
  binding deletes nothing.
- **SQL**: the binding's five statements (select, select by key, insert, update, delete) for the database's dialect or another,
  then **Exists** (the probe by key), each table above the binding's own with its insert, update and delete (labelled "Table
  above, level 1" and up), and each child table's select, insert and delete (labelled by its attribute).
- Problems: the binding's findings (MQ4044 to MQ4055) show on the card as you edit. A stored attribute no field maps is
  warning MQ4058, with the names: own, inherited and stereotype attributes, each member of a value object attribute (to any
  depth; a field on the value object, or on a nested one, stores it whole), on a read-only binding too. A collection, a
  derived attribute that is not stored, an attribute a child table stores and the key of a to-one relationship are not
  expected; a child table's members no field maps are reported for that table.

**Add binding…** picks a database without a binding and its source; the fields start empty, so **Map by name…** is the next
step. The trash button removes a binding (the table, view or query stays). Every gesture on the tab is one save of the entity
and one undo step.

### Create a table for this entity

**Create a table for this entity…** on the Storage tab, or **Create tables…** on one or several selected entities or on a
domain (its entities and its sub-domains') in the Domain model explorer, asks for the database (and the schema, when the
database has several), shows the plan (the tables it writes, the bindings, the relation mappings, the
relationships whose foreign key or junction table it names) and applies it as one batch and one undo step. Each entity gets a
table of its own with the shape its conventions give it, every column mapped; from then on the table is yours. Entities
already bound to that database are left as they are.

Below the plan, the dialog asks once per hierarchy in the selection how to store it (**One table for the hierarchy**, **A
table per concrete entity**, **A table per type**) and once per list attribute where it goes (**In a table of its own**, **In
a JSON column**), each with its default picked. A change shows the new plan. Select a base with every entity derived from it.

### Auto-map to existing tables

**Auto-map to existing tables…** (on entities, a domain, or the Storage tab) picks a database and matches each entity to a
table by name through the naming conventions (the table case does not matter, and the plural the conventions prefer is tried
first), then its attributes to the table's columns by name. The review list shows each entity as a **match**, a **partial
match** (with the attributes no column matched) or **no table by that name**; pick a table or view for a miss, untick a row to
leave it out, then apply: each included entity gets a binding, in one batch and one undo step.

### Remove bindings

**Remove bindings…** (on entities or a domain) removes their bindings to one database, or to every database; the entities
become domain only there, and the tables, views and queries stay. One batch, one undo step.

### New entities from tables

**New entities from tables…** (the Domain model's New menu, or a domain's menu) picks a database, lists its tables and views
no entity is bound to, and the domain the new entities go to. Each picked table or view becomes an entity named after it (the
singular, in Pascal case), one attribute per column, its key from the primary key, bound to it; a foreign key between the
picked tables becomes a many-to-one relationship that names it. Preview, then apply: one batch, one undo step.

### Relationship storage

A relationship's **Storage** tab has a section per database. When both ends' entities are bound to tables there, **Foreign key**
lists the foreign keys that can realize it: the keys held by the dependent end's table (the many end of a one-to-many; of a
one-to-one, the optional end, or either end when both are alike, the pick then naming which) that reference the other end's
table. A key held the other way is not offered, and when it is the only one, the hint says which table must hold one. The
key you pick is written to the relationship's mapping in that database; the pickers wait until the relationship's mappings
are read, so a pick never makes a second mapping. A many-to-many names its **Junction table** and, for each end, the junction
table's foreign key for it. Two bound ends with nothing named is MQ4011, shown in the section. While the ends are not both
bound, the section says "Bind both ends to a table to name the foreign key"; a shape the mapping names that the picker does not offer shows there read only. For a
relationship with an end of several types, see [Storing a relationship with several types](#storing-a-relationship-with-several-types).

**A relationship's own attributes on its foreign key.** A one-to-many relationship can carry attributes, stored as columns of
the table that holds its foreign key. Say a customer has many invoices and the relationship has a `termsNote`, kept in
`invoices.terms_note`. The mapping names the foreign key and the column:
`"foreignKey": invoices.fk_invoices_customer, "attributes": [{ "attribute": termsNote, "column": invoices.terms_note }]`.
Naming the foreign key makes the relationship a foreign key, attributes and all. The column must be one of that table's, not
one of the key's own columns (MQ4009). The resolved mapping lists it in `attributes`, and the invoice's binding counts the
column as the relationship's (status `relation`), so it needs no field.

In the editor, open the relationship's Storage tab. Once a foreign key is picked, **Attribute columns, in the table that holds the
key** lists one picker per attribute that one column can hold. Each lists the columns of that table except the key's own;
**(none named)** removes the column. Each pick is one save of the mapping, and the entity's Storage tab then shows the column as
"a relationship's attribute".

### Relationships with several types at an end

Most relationships link one entity to another. Sometimes one end can be several things: a Comment attached to a Part, an
Assembly or a controlled document. Give that end several types instead of adding a shared base entity or one relationship per
type.

In the relationship's editor, each end has a **Type** choice:

- **One entity**: today's choice. The end covers that entity and the entities derived from it.
- **Several types**: a list of entities and stereotypes, shown as chips. Add one with the picker, which lists entities, then a
  **Stereotypes** group. A stereotype covers every entity that carries it, and the entities derived from them. A stereotype
  nothing carries yet covers nothing, so you can model the relationship first and mark the types later. Remove a chip with its
  button.
- **Any entity**: the end may be any entity of the model.

The role, cardinality, navigation and **On delete** are one per end. "At most one of Part, Assembly or document" is one maximum
of 1. The navigation the end names appears on the other end's entity as usual. The other end's navigation appears on each type.

**Limits.**

- **Both ends** of a two-ended relationship may have several types or be any entity, in every combination, up to any entity at
  both ends. Cardinality stays a minimum and a maximum per end. The model, the rules, the Storage tab and the mapping all accept
  this, and so does the relationship's form: each end has its own **Type** choice.
- An n-ary relationship keeps One entity at every end.
- A composition's owner end may have several types. Its part end may list types, but can't be **Any entity**: that would make
  every entity a part of one owner. The form says so in a tooltip.
- A list that holds one entity means the same as One entity (MQ3042, with a quick fix). An entry another entry already covers is
  MQ3043, a warning (a derived entity beside its base, or an entity beside a stereotype it carries). A warning, because carriers
  change without any edit to the relationship.
- An end needs at least one type. Remove the last chip, and the form asks you to choose One entity or Any entity instead.

**In guards and sign-off.** A path through such an end reads what every type holds under one id: the attributes and
navigations of a base they share. Types that share nothing offer nothing beyond the end itself. A stereotype's own attributes
are not read through a navigation. Paths still follow to-one ends only.

`in_state(path, ...)` through such an end is valid when the lifecycle can govern at least one type the end covers (MQ3116
otherwise). In a run, an object whose type the lifecycle doesn't govern has no state in it, so the answer is **unknown**. Unknown
is not "no". It means the engine can't tell:

- A guard is true only when its condition is true. A guard that reads `in_state(...)` or `not in_state(...)` is false for such an
  object. `not in_state(...)` is not true there.
- A signature's **Needed when** treats unknown as needed. Such a signature is needed.

Scenario links and connect steps through such an end are checked against its types: an object may link through the end only to an
object of an entity the end covers (MQ9305). Rights, trigger points and freezing name the end by id, so they speak for every type.

**On the canvas.** The editor picks the first look:

- **Two types:** bundled lines. One line leaves the other end's card with the relationship's label and forks to each type.
- **Three or more:** a junction node. One line runs to the node, and one from the node to each type.
- **A stereotype or Any entity:** one line to a box. A stereotype's box says how many entities it covers, as "3 entities".

**Several types at both ends:** one node, with a line from it to each type card or box of either end. Each line shows its end's
role and cardinality, and a stereotype or Any entity box sits on its end's side of the node. **Collapse lines** turns it into one
box that lists each end's entries under its role, with no lines; **Expand lines** brings the node back.

Each line shows its end's role and cardinality. A type that isn't on the diagram gets no line, and the node or box says
"+N not shown" (point at it for the names). Drag the node or box to move it; Auto-layout places it again.

**Collapse lines** (on the label, the node, or the line's menu) draws one line to a box that lists the types. **Expand lines**
draws them again. The toggle is offered when the end has two or more entries. It changes only the drawing, never the model, and is
saved in the diagram with positions and zoom.

In an entity's editor, the Relationships tab says "through stereotype approvable" for a relationship it reaches through a
stereotype, and "any entity" for one that reaches it as any entity.

**Still refused.** Part of the model reads through a single table, so these stay errors:

- an entity seed's column for such an end, and a seed of such a relationship (MQ7105).

A binding field may now name such an end (see below).

**Storage is optional.** A relationship with several types stores nothing until a mapping says how. Your entities and your tables may
stay separate models. A code generation pack can read the relationship and the tables on their own and join them its own way. The
sections below cover what Maquettiste itself checks and shows when you do describe the tables.

### Storing a relationship with several types

Maquettiste is a modeling tool. It stores nothing itself. A mapping describes how **your database's tables** already hold each
link, or will hold it. The engine never adds a table, a column or a check for this, and it never reads the entity's key attributes
for a link: a link points at a unique column of each type's table, which may be a surrogate id no attribute maps.

**Where the choices live.** Open the relationship's **Storage** tab. It has a card per database with two choices.

- **Held in** says which table holds the link: **The other end's table**, **Each type's table**, **A link table**, **A table per
  type** or **Not in this database**.
- **Linked by** says how that table points at an end with several types: **A key**, **A column per type**, **A type and an id**,
  **An id unique across types** or **A key to the shared base table**.

A mapping that matches no pair of choices shows **As written**, with every end's entry open to edit. A many-to-many offers only **A
link table**, **A table per type** and **Not in this database**. An end that is any entity never offers **A column per type**,
because each new entity would need a new column. **A key**, **A column per type** and **A key to the shared base table** all name
foreign keys that already exist on your tables. Pick them from the lists; the lists show only keys that lead to the right table.

**The ten usual ways.** The examples are invented. A Comment attaches to a Part or an Assembly. Names in the mappings stand for the
ids the file holds.

1. **A key on each type's table.** The end with several types holds the key. A Folder holds Parts and Assemblies, and each of their
   tables has a `folder_id`. Held in **Each type's table**. The mapping names one key per table:
   `{ "end": folder, "foreignKeys": [parts.fk_folder, assemblies.fk_folder] }`. The database enforces each key.
2. **A column per type.** The Comment's table has `part_id` and `assembly_id`. Held in **The other end's table**, Linked by **A
   column per type**:
   `{ "end": attachedTo, "types": [{ "entity": Part, "foreignKey": comments.fk_part }, { "entity": Assembly, "foreignKey": comments.fk_assembly }] }`.
   The database enforces each key. A check that only one is set is yours to add.
3. **A type and an id.** The Comment's table has `attached_type` and `attached_id`. Linked by **A type and an id**:
   `{ "end": attachedTo, "typeColumn": comments.attached_type, "idColumn": comments.attached_id }`.
4. **An id unique across types.** Only `attached_id`, and no id repeats between Parts and Assemblies. Linked by **An id unique
   across types**: `{ "end": attachedTo, "idColumn": comments.attached_id }`.
5. **A key to a shared base table.** The Comment's table has `item_id`, a key to an `items` table that holds every Part and
   Assembly. Linked by **A key to the shared base table**: `{ "end": attachedTo, "foreignKey": comments.fk_item }`. The database
   checks the key, not the type.
6. **A link table with attribute columns.** `comment_links (comment_id, target_type, target_id, note)`. Held in **A link table**.
   The mapping names the table, a key for the Comment end, a type and an id for the other end, and a column for the relationship's
   attribute:
   `"junctionTable": comment_links`, `{ "end": comment, "foreignKey": comment_links.fk_comment }`,
   `{ "end": attachedTo, "typeColumn": comment_links.target_type, "idColumn": comment_links.target_id }`,
   `"attributes": [{ "attribute": note, "column": comment_links.note }]`.
7. **A table per type.** `comment_parts` and `comment_assemblies`. Held in **A table per type**. Each table has a key to the
   Comment and a key to its type:
   `{ "end": comment, "foreignKeys": [comment_parts.fk_comment, comment_assemblies.fk_comment] }` and
   `{ "end": attachedTo, "types": [{ "entity": Part, "foreignKey": comment_parts.fk_part }, { "entity": Assembly, "foreignKey": comment_assemblies.fk_assembly }] }`.
8. **One link table for several relationships.** Any way that uses a link table, plus fixed values (see below) that pick this
   relationship's rows.
9. **Both ends: a type and an id at each side.** A Link from a Comment or a Note to a Part or an Assembly, in
   `links (from_type, from_id, to_type, to_id, note)`. Held in **A link table**, and each end is Linked by **A type and an id**:
   `"junctionTable": links`, `{ "end": source, "typeColumn": links.from_type, "idColumn": links.from_id }`,
   `{ "end": target, "typeColumn": links.to_type, "idColumn": links.to_id }`.
10. **Both ends: an id unique across types at each side.** `links (from_id, to_id)`. Held in **A link table**, and each end
    names only an `idColumn`.

When both ends have several types, **A link table** is the only way to hold them (besides **Not in this database**). In a link
table you may mix ways: a key at one end and a type and an id at the other.

**What an id refers to.** An id column refers to the primary key of each type's table when that key is one column. When it
isn't, or when you want another unique column, pick **Refers to** for the type. It names a column that is unique in that table. A
column that is neither the primary key nor unique is MQ4117.

**Fixed values: Rows of this relation.** When one link table holds the links of several relationships, add a column with a fixed
value for each of them, such as a `relation_code` column that holds `AttachedTo`. The Storage tab calls this **Rows of this
relation**. The file key is `constants`: `{ "column": links.relation_code, "value": "AttachedTo" }`. The value is a filter on the
links read and a value on every link written. It works for any relationship with a designed link table, one type or several. A
**column** for a relationship's own attribute works the same way, on a link table, and for a many-to-one it may sit on the table
that holds the links.

**Type codes.** A type column holds a code for each type. The code is the `discriminatorValue` of the entity's binding in that
database, else the `discriminatorValue` of its mapping, else the entity's name. Two types with one code are MQ4117; give one a
`discriminatorValue`. A code its column can't hold is also MQ4117. If a code changes after the baseline you compare against,
MQ4119 (warning) says links stored with the old code won't find their object. Its quick fix, **Keep the stored code**, writes the old
code as the `discriminatorValue`.

**Binding fields.** An entity bound to the table that holds a link can map the link's columns. For an end that has an entry in the
mapping, a binding field's attribute may be:

- `<endId>`: the id column;
- `<endId>.type`: the type column;
- `<endId>.<entityId>`: the key column for one type, with a column per type.

Map by name finds them. The entity's field map and the drift report name them after the navigation, else the role: `attachedToType`,
`attachedToId` and `attachedToPartId`.

**What the database can't enforce.** A foreign key only works when each link has one target table. A type and an id, an id alone
and a key to a shared table can't stop a link to a missing object. Several keys in a link table can't refuse a duplicate link. The
Storage tab lists these under **What the database can't enforce**, each with the check or the unique constraint to copy into your
table, and a **Copy** button. Maquettiste doesn't write them into your table for you. MQ4118 (info) carries the same text.

**Left out and not stored.** The Storage tab lists two kinds of type that no link reaches:

- **Left out (not in this database):** a type the end covers that has no table in this database. That is no finding. It includes an
  entity whose binding is read-only, because it writes nothing (its write is `none`, or its source is a view or a query).
- **Not stored:** a type that has a table here, with no key or column that points at it. That is MQ4120 (warning), and the quick
  fix opens the Storage tab. It fires only when a mapping does state some storage.

**The findings, in plain words.**

- **"Nothing is stored in this database."** (MQ4115, info) The relationship has several types, and no mapping there stores it. This
  is fine if you keep the model apart from your tables. A quick fix offers **Not in this database**.
- **MQ4117**: what the mapping names doesn't fit together. A key leads to the wrong table, a referenced column isn't unique, two
  types share a code, or an any-entity end has a key per type.
- **MQ4118**: what the database can't enforce, with the check to copy.
- **MQ4119**: a type code changed since the baseline.
- **MQ4120**: a type with a table that no key or column points at.

**What waits.** A link table for each pair of types, and one column that points into tables spread over several types, wait for a
later release. So do a button that adds the check to your table for you, and queries, seeds and a binding for the links. A pack
joins them, for now. Attribute values stored as rows, partitioned table sets and one table of documents for every entity are shapes
a pack handles; Maquettiste doesn't describe them.

### A database holds only what is written for it

A database holds tables, views, routines, types and queries, each written for it. Entities are never turned into tables on
their own, and **a new database starts empty** (New database asks only its name, schemas and dialect; the Databases explorer
shows "Empty: New table…, New view… or New query… adds one here" under it). Bind each entity on its Storage tab, alone or in
bulk with **Create tables…** and **Auto-map to existing tables…**. The editor writes `"byConvention": "none"` on a new
database, and the file may keep it. A database file with no `byConvention` gets warning MQ4146 while some entity is not bound
to it, because before 0.29.0 such a database laid out a table for every entity not bound to it. Its quick fix writes
`"byConvention": "none"`. A file that still has an older key (`byConvention`
set to `all` or `packages`, `packages`, an entity mapping's `table`, `inheritance` and the like, a table's `origin` or
`entity`) does not load: MQ4145 names the key and what replaces it. See [the 0.29.0 release](releases.md) for the upgrade steps.

### Finding domain-only and bound entities

The Domain model explorer's **Filters** menu has **Storage**: **Domain only (no binding)** keeps the entities with no binding
to any database, **Bound to a database** the others. A bound entity's row has a **Storage** folder listing its bindings,
"main › invoices" (the database, then the table, view or query it reads), each going to its source; a domain-only entity has
none. Generation treats a domain-only entity as stored nowhere: the C# pack writes no repository for it.

## Processes, actors and scenarios

A **process** is a statechart: a **lifecycle** describes the states of one or more entities (its subjects), each usually
bound to the attribute that holds its state; an **orchestration** coordinates work
and needs no subject. **Actors** are the people, roles, groups, organizations and systems that raise events and sign gates.
**Scenarios** are recorded runs of a process, step by step, with what each step is expected to lead to; the engine
replays them to check the process still behaves as written. A process is drawn on its **chart** (a statechart canvas)
and tried out in the **simulation panel** under it; its grids edit the same document.

### The Processes explorer

The rail's **Processes** icon (after Domain model) opens it. Processes are grouped by domain (domains without processes
are hidden). In each domain they sit in **Lifecycles**, **Orchestrations** and **Libraries** folders; empty folders are
hidden. A lifecycle's row names the entities it governs. A library shows only its parts. Library parts that a process uses
are listed under that process, with their library.

Under a process come its **States** (the state tree, nested), **Events**, **Guards and actions**, **Gates** and
**Scenarios**, failed ones first, each with its last replay status (not run, passed, or failed at step N). Opening a
state, event or scenario row opens the process editor on that tab with the row selected. A guard or a gate opens the first
transition that uses it. A library's parts open in the inspector.

The **Actors** folder follows the domains, with **People**, **Roles**, **Groups**, **Organizations** and **Systems** folders
(the actor type stays external system; "Systems" is only the folder's label). A folder shows only when it has actors. The
project's own system actor, if it has one, sits in **Automatic**. Actors taken from the object sit in **From the object**.
Under a role, group or organization, its members are listed, nested at any depth. An actor's row says where it acts, as
"acts in N processes". A scenario's participants sit under the scenario.

Search, the selection that follows you, related highlighting, favorites and Problems all reveal a process or an actor in
this explorer. They no longer switch to the Domain model. In the Domain model explorer, an entity has a **Lifecycles**
folder listing the lifecycles that govern it, through a base entity too, and through a stereotype it carries (the row says "through Approvable"). Its **Processes** kind folder lists the same
process rows.

Right-click a process for **Open**, **Open in new tab**, **Simulate** (opens its chart with the simulation panel),
**Verify scenarios**, **Export XState**, **Used**, **Move to domain…**, **Rename**, **Add to favorites** and
**Delete** (its scenarios and its chart's diagram go with it). Right-click a domain group for **New process…** and
**Import XState…**. The header's **+** offers New process…, New actor… and New scenario…. An actor or a scenario row
offers **Open**, **Open in new tab**, **Used**, **Rename**, **Add to favorites** and **Delete**. New scenario… from a
process's Scenarios folder starts on that process.

A process's chart is a diagram like any other: once you have arranged it, the **Diagrams** explorer lists it under the
process's domain as "statechart of <process>", and opening it there opens the process editor on its Chart tab. It has
no **Duplicate** (a process has one chart), and renaming the process renames its chart too while the chart still
carries the process's name.

### New process…

**Name**, **Domain** and **Use**:

A sentence under the choice says what each one means. A **lifecycle** describes the states one entity goes through (a
sales order from Draft to Completed): it has a subject entity, and its root states can be bound to an enum attribute
of that entity so the two never drift. An **orchestration** coordinates work across people, roles, systems and other
processes (a purchase approval with parallel checks, tasks and signatures): a subject entity is optional. The same
sentence is the tooltip of **Use** in the process editor.

- **Lifecycle**: pick the **Subject entity**, then its **Bound attribute**: one of the subject's enum-typed attributes,
  or **New status attribute and enum**, created in the same change (its default is `Initial`, the first state). With
  an existing enum, the lifecycle starts with one root state per member, so the enum and the states agree. When the
  subject already has a lifecycle, the dialog says so, and that process becomes an orchestration in the same change.
  The new lifecycle is written with `subjects` (see [Lifecycle subjects and state codes](#lifecycle-subjects-and-state-codes)).
- **Orchestration**: the subject entity is optional (None).

The line under the fields says what the process starts with: one state per member, or one state, `Initial`. The new
process opens in its editor, and Undo removes it.

### New actor…

**Name**, **Type** (person, role, group, organization, external system, or Automatic) and the project's actor
**Stereotypes**; a persona stereotype shows its **Goals** field (one per line). See
[Actors](#actors-types-membership-and-the-object).

### New scenario…

**Process**, **Name** and **Start**: **Record from simulation** creates nothing yet: it opens the process's chart with
the simulation panel recording under that name, and **Record to scenario…** in the panel saves what you raise.
**Empty** creates the scenario with one step to fill in.

### Actors: types, membership and the object

An actor has one of six **types**:

| Type | Use it for |
| --- | --- |
| person | One person, such as a clerk |
| role | A job someone does, such as Reviewer |
| group | A set of actors, such as a night shift |
| organization | A unit with a place in a hierarchy, such as a supplier or a plant |
| external system | Another system that acts in a process |
| **Automatic** | The system itself, for moves nobody makes |

The engine treats a role, a group and an organization alike. The type tells readers and packs which one it is.

**Automatic** is optional, and a project may have only one (MQ9605). In a simulation, it makes a move when the step names
no actor, such as a timer, an eventless move or a finished invoke. It never completes a human task. A step's trace names
the actor only when Automatic made the move. Other automated agents are external systems.

**Membership.** An actor may be a **member of** a role, group or organization. Open the actor and use **Member of**. On a
role, group or organization, **Add members…** lists the actors that can join, and **Members** shows who is in, how many
directly and how many in all. Roles, groups and organizations nest, so a department can be a member of its division. A
person, an external system and Automatic have no members. The file keeps the link on the member, as `memberOf`, so a
role's members are never stored twice:

```json
{ "kind": "actor", "name": "SeniorReviewer", "type": "role", "memberOf": ["…Reviewer"] }
```

An actor in a list stands for itself and all its members, at any depth. This holds for an event's actors, a gate's
signers and required actors, and a human task's actors. If Reviewer may raise an event, so may a SeniorReviewer. A
required actor counts as signed when a signature's actor is it or one of its members. Memberships may not form a cycle
(MQ9602). With no `memberOf` anywhere, every actor stands only for itself and nothing changes.

**Taken from the object.** Some actors are not one fixed actor. They depend on the object the process runs for, such as
the order's account manager. The actor editor's **Taken from the object** section sets this with **Worked out as**. There
are three forms, and an actor has exactly one:

- **The object's owner.** Where it is held is set on the subject (see the next part).
- **A field of the object.** The actor that a field names, through to-one ends if needed. For example `requestedBy`, or
  the requester's manager, through `requester` then `manager`. The picker lists the fields of the subjects of the
  processes that use the actor.
- **Members of a role within a context.** The members of a role, group or organization within a context object reached by
  a to-one path, such as "Reviewer on the item's project". Leave **Within** empty for the object itself.

Such an actor can be named in any list that takes an actor, with no other change. Its type says what it yields: person for
an owner, role for "reviewer on this project". It can't be a member and has no members. Where a role is held matters. A
role held with no context satisfies a plain `Reviewer` and nothing that asks for a reviewer on a project. A role held within
a project counts only within that project. A list that should accept both names both. A path must resolve on every
subject of each process that uses the actor, and end at a single-valued attribute or a to-one end (MQ9604).

In the Processes explorer these actors sit in **From the object**. The file keeps the form under `relative`:

```json
{ "kind": "actor", "name": "Owner", "type": "person", "relative": { "owner": true } }
{ "kind": "actor", "name": "ProjectReviewer", "type": "role",
  "relative": { "membersOf": "…Reviewer", "within": ["…Item.project"] } }
```

**The subject's Owner.** In a lifecycle's subject entry, the **Owner** picker names the single-valued attribute or to-one
end that holds the object's owner. Each subject names its own, so one Owner actor serves a lifecycle over several types
that hold their owner differently. It is optional. Without it, the owner is held by the team's system, and no finding
asks for it (MQ9606 checks a name that is given). It is allowed on an orchestration's subjects too.

```json
"subjects": [ { "id": "…", "entity": "…Item", "owner": "…Item.ownerLogin" } ]
```

### Scenario participants

A scenario names who takes part in its run. A **participant** is a person in the story, not an actor of the model, so
participants never reach generated production code. Open the scenario and use its **Participants** tab. A participant has:

- a **Name**, and optionally a display name;
- **Signs as**, the value the team's system would hold for them, such as a login (the name when left empty);
- **Is**, the person, external system or Automatic actor they are, with that actor's memberships;
- **Holds roles**, the roles, groups and organizations they hold, each optionally within an object of the scenario, such as
  "Reviewer within Project1". Pick them from the pencil button in the cell: a role, then an optional object;
- **Record object**, the scenario object that is their own record, such as an employee.

On the **Objects** tab, an object may also name its **Owner** participant. It may do so only when the process names no
owner field for that object. Otherwise the owner comes from the object's own values and links, and naming both is MQ9305.

A step names its **Participant**. The engine then works out which actor the step acts as, from the moves the event can
make at that moment:

- For a move that needs signatures, the participant acts as a required actor of that move that has not signed yet, if
  they can be that actor. Otherwise they act as a signer they can be that the event's actors also accept, and otherwise
  as the first signer they can be. A move whose signers they can be none of is skipped.
- For a move without signatures, or a task, they act as the first of the event's or the task's actors they can be.
- If that list is empty, they act as the actor they stand for.

The step shows it as "acting as" that actor. If the step names an actor too, the participant must be able to be it
(MQ9305). The signer defaults to the participant's identity. A step with no participant works as before.

A participant satisfies:

- a plain actor, when their actor is it or one of its members, or they hold it, or one of its members, with no context;
- the owner, when the subject's owner field holds their identity or links to their record object;
- an actor from a field, when the path ends at their identity or record object;
- members of a role within a context, when they hold the role, or one of its members, within the object the path reaches.

In the simulation panel, **Enabled** has a **Participant** picker beside the actor. Pick one, and the panel shows the actor
it acts as (the engine's answer, shown as "acting as"), or says the participant can be none of the actors the move
needs. The step's row reads like "approve by SalesApprover, acting as Approver, signed by erin". A recorded step keeps the
participant, and recording turns the participant names you give into ids.
`simulate_process` and `record_scenario` take `participants` and a step's `participant`. When the participant satisfies
none of the list, the step is refused, and MQ9301 names the participant and the list.

```json
"participants": [
  { "id": "…ann", "name": "ann", "holds": [ { "id": "…", "actor": "…Reviewer", "within": "…apollo" } ] },
  { "id": "…bea", "name": "bea", "actor": "…Clerk" }
],
"steps": [ { "id": "…", "event": "…Submit", "participant": "…bea" },
           { "id": "…", "event": "…Approve", "participant": "…ann" } ]
```

Here Bea may submit as the item's owner, and Ann may approve as a reviewer on project Apollo.

### Lifecycle subjects and state codes

**State codes.** Any state may carry a **code**: a string or a whole number that is the state's stable stored value. A code is
optional and needs no binding. Codes are unique within a lifecycle, and all strings or all whole numbers (`1` and `"1"` are
the same code). A history or choice state has none, since nothing rests in it. A code is a plain value, not a row id, so it
works where there are no rows. A state has one code for every subject. A type that needs another encoding gets its own lifecycle.

The codes **form a map** when no two coded states sit on one path from the root and no coded state sits inside a parallel
region. Then any configuration has at most one code. Output that turns states into codes needs a map. A state with no coded state
on its path just has no code. Codes that do not form a map are allowed while nothing is bound, and the code packs write
constants only. Once an attribute is bound they are an error (MQ9206).

**Subjects.** A lifecycle lists what it governs in `subjects`. Each entry has its own id, an `entity` and an optional
`boundAttribute`:

```json
"subjects": [
  { "id": "…", "entity": "…Order", "boundAttribute": "…Order.status" },
  { "id": "…", "entity": "…Quote", "boundAttribute": "…Quote.state" }
]
```

- One lifecycle may cover several entities, and an entity may follow several lifecycles at once. Its objects follow all of them.
- An entry covers its entity and the entities derived from it.
- An orchestration may list subjects for what its flow is about. It binds nothing.
- Deleting a listed entity removes its entry. A lifecycle left with no subject gets MQ9201.
- Two lifecycles may not bind the same attribute of an entity or a stereotype that both list by name (MQ9202).
- An entry may name a stereotype instead of an entity (next).

**A stereotype as a subject.** An entry may hold a `stereotype` (its key) in place of an `entity`. Say "every Approvable type
follows the approval lifecycle", and the next type that gets the stereotype follows it too. The key is the stereotype's key,
as in every other stereotype list.

```json
"subjects": [
  { "id": "…", "stereotype": "approvable", "boundAttribute": "…approvable.approvalStatus", "owner": "…approvable.requestedBy" },
  { "id": "…", "entity": "…Contract", "boundAttribute": "…Contract.status" }
]
```

- **What it covers.** Every entity that carries the stereotype, and every entity derived from one. An entity carries a
  stereotype when it lists it, when its package gives it by default, or when another stereotype it carries implies it, less
  what it excludes. A derived entity stays covered even if it excludes the stereotype as a default, since it holds its base's
  attributes. If no entity carries it yet, there is no finding. The explorer and `process-docs` say so.
- **Which entry wins.** When several entries of one process cover an entity, an entry that names the entity, or a base of it,
  wins. The nearest base comes first. Stereotype entries come after, in the order written. So "every Approvable type, but
  `Contract` keeps its state in `status`" needs no error. A base named by its own entry wins even over a stereotype the
  derived entity carries directly.
- **Binding and owner.** `boundAttribute` and `owner` beside a stereotype name one of the stereotype's own attributes. Every
  carrier holds it, so each reads the same field. The binding rules are the same as for an entity.
- **Only for entities.** A stereotype that does not apply to entities is refused in a subject entry (MQ9211). An unknown key is MQ2003.
- **Reading a stereotype's attributes.** A guard condition, an owner field, an actor taken from the object and a scenario
  object's `values` may read a stereotype's attributes. An entity entry offers its own and inherited attributes and those of
  the stereotypes it or a base carries. A stereotype entry offers the stereotype's own attributes and no navigations. When
  entries are mixed, only what every entry holds under one id is in scope. An actor path on a stereotype entry is one step to
  a stereotype attribute, with no `within`. The bound attribute is still out of scope. So is a stereotype's attribute on an
  object reached by navigation.
- **Deleting** a stereotype removes the entries that name it. A lifecycle left with no subject gets MQ9201.
- **Tools.** `set-lifecycle` is still about one entity. It adds no entry when a stereotype entry already covers the entity, and
  clearing never touches a stereotype entry. `sync-enum` and `sync-codes` take `stereotype` (the key) in place of `entity`.
  `sync-codes` binds only the stereotype's own attribute.
- **Output.** Templates see one subject per covered entity, each saying which stereotype brought it. `entity.lifecycles` also
  lists the lifecycles that cover the entity through a stereotype. `process-docs` says "through stereotype approvable".
- **Teams upgrade together.** An older engine refuses a file with a stereotype entry.

**The deprecated one-subject form.** `subject` and `boundAttribute` on the process itself still work, with the same rules, and
every process that uses them gets the warning MQ9209. You can turn that warning off. Nothing converts a file on its own, and a
file keeps its form through every edit and re-import. To convert, use the quick fix on MQ9209, or the batch operation
`use-subjects` with `elementIds`. The one-subject form and `subjects` may not appear in one file. New lifecycles are always
written as `subjects`. An engine from before 0.13.0 cannot read them, so a team upgrades together.

With `subjects`, an entity need not name the lifecycle back. `entity.lifecycle` still names one of its lifecycles, and MQ9201
checks that back-link only in the one-subject form.

**The state attribute of a subject.** Each subject may bind the attribute that holds its state. It is a single-valued attribute
of the subject, and may be typed by:

- an **enum**, as before: its root-level states match the members (MQ9203). A state's code, when it has one, must equal its
  member's key, whole-number value or name (MQ9207);
- a **reference type**: each code must be a live code of the type (MQ9207). A code under this binding counts as a use of the
  type's row. So a rename, merge or retire of that code rewrites it, and deleting the row is refused while a state uses it;
- a **plain status**: a `string`, `text`, `int16`, `int32` or `int64` attribute, directly or through a scalar type. Each code
  must fit its type, length, pattern and `allowedValues` (MQ9207).

Under any binding the codes must form a map (MQ9206). Under a reference-type or plain binding, states with no code are a warning
(MQ9210), one per binding that names them, so adding a state before its code is never refused. An enum binding needs no
codes, since the member is the value; a code that is given is still checked (MQ9207). Values the attribute can hold that no state's code covers are a
warning too (MQ9208), once per binding. Subjects of one lifecycle may share an enum without MQ9204 warning about each other.

**Several instances of one lifecycle per object.** A lifecycle follows one object at a time. When one parent has many things that
each go through their own states, model each thing as a detail entity and make that entity the subject. A project that
staffs people has `ProjectAssignment`, a detail of `Project` and `Person`. Each assignment goes from `Proposed` to `Confirmed` to
`Ended` on its own, while the project has its own lifecycle. So `AssignmentLifecycle` lists `ProjectAssignment` as its subject, and
binds `ProjectAssignment.status`. A project with five assignments has five instances of that lifecycle, and one of the
project's. Nothing in the file format is needed beyond the detail entity.

**Sync codes.** The batch operation `sync-codes` proposes codes and binds them: it takes the lifecycle (`id`), the subject
(`entity`, or `stereotype` for a stereotype entry), the attribute and, for states it cannot match, `stateCodes` keyed by state id. A state keeps a code it already has.
Otherwise it takes a code equal to its name (ignoring case, `_` and `-`), then the row whose label equals its display name or name. An
ambiguous match is left unmatched and listed. It creates no rows. **Sync enum** takes an optional `entity` or `stereotype` too, the subject whose enum to sync. Without it, it
uses the lifecycle's one enum binding. A dry run lists the states that found no code.

**Scenario objects.** A scenario may name the objects its run is about. `objects` is its cast. Each object has an `id`, a `name`,
an `entity`, `values` keyed by attribute id and `links` by relation end. `subject` names the object the process runs for, and
is required once there are objects. Here an order and its customer, linked by the order's relation end:

```json
"objects": [
  { "id": "…cust", "name": "customer", "entity": "…Customer", "values": { "…Customer.since": "2024-03-01" } },
  { "id": "…ord", "name": "order", "entity": "…Order", "values": { "…Order.total": 120 },
    "links": [ { "end": "…Order.customer", "object": "…cust" } ] }
],
"subject": "…ord"
```

- Objects are parts of the scenario. Delete and **Find usages** see them, and a scenario's name forms reach them as
  `<scenario>.<object>`.
- Deleting an object's entity removes the object and its links. If that leaves `subject` pointing at nothing, the delete is
  refused, unless the scenario goes too.
- A value you do not give reads as the attribute's default, then null. A value that does not fit its attribute is a replay
  finding (MQ9305), not a refused save.
- An invoked sub-process sees no object.
- An object may list **States**: the states it is in, in lifecycles other than the one the scenario runs. See "Object states and
  expected values" below.
- Changing an object's entity, its base entities or a link's relation replays the scenario.

**Guards that read the object.** A guard `condition` may read `subject.<attribute>` and to-one navigations such as
`subject.customer.since`. Which attributes are in scope depends on the subjects:

- With one subject, its own and inherited attributes.
- With several subjects, what every subject holds under one id: the attributes of a base entity they all derive from.
- A stereotype's attributes are in scope too: an entity entry offers those of the stereotypes it or a base carries, and a
  stereotype entry offers the stereotype's own (see "A stereotype as a subject").
- Out of scope: the bound attribute, since the chart already knows the state. Naming it is MQ3102. If a context attribute is named `subject`, that attribute keeps its meaning and the object is not read.

A path ends at the attribute that declares it. In simulation and replay a missing value reads as the default, then null, and
only true passes. With no objects, a guard that reads the object sees defaults, then null. `csharp-dapper` cannot translate such
a guard. It writes a partial method and puts the condition in a comment for a person to write.

**Object states and expected values.** `in_state` asks about an object's state in a lifecycle, and the simulator cannot know
the state of a linked object. So a scenario object may list `states`. In the editor, use the **States** column of the Objects
tab. The simulator reads an object's state in a lifecycle from, in this order:

1. The object's `states`: state ids, one active configuration for each lifecycle. A compound state enters its default states, and a
   parallel state with no region named enters each region's initial state.
2. Else the value of the attribute that the lifecycle binds on that object's entity, mapped to its state by the state codes.
3. Else the lifecycle's initial state. The bound attribute's default comes first, when it maps to a state. The trace notes each
   state it assumed.

`states` that disagree with a bound value the object gives is MQ9305, as is a state of a lifecycle that cannot govern the object,
or two states of one lifecycle that cannot be active together. Giving the state of the process the scenario runs, on its own
subject, is MQ9305 too: that state comes from the run. Other objects keep their states for the whole run.

A step may expect the values its actions set. `expect.values` is keyed by attribute name, like `expect.context`, and lists
exactly the attributes the step changed (MQ9307). **Update expectations from replay** fills it in, and recording writes it
only for a step that changed a value. In the editor it is the **Expected values** field of the step.

```json
"objects": [
  { "id": "…", "name": "ann", "entity": "…Employee", "states": ["…Employment.Active"] }
],
"steps": [
  { "id": "…", "event": "…Submit", "participant": "…bob",
    "expect": { "states": ["…Review"], "values": { "submittedBy": "bob" } } }
]
```

**Simulating and recording with objects.** `simulate_process`, `record_scenario` and the CLI take `objects` and `subject`.
Simulating a saved scenario uses its objects. The simulation panel shows a loaded scenario's cast as a read-only list, and
recording saves it back into the new scenario.

### The process editor

A process opens in a document tab with its top controls: name and domain, **Use**, **Subject**, **Bound attribute**
(with a drift badge when the enum and the states differ, and **Sync enum** beside it), stereotype, tag and category
chips. **Use** and **Subject** change both sides of a lifecycle at once: making a process a lifecycle (it needs a
subject first), moving it to another entity, or turning it back into an orchestration also updates the entity's
lifecycle and releases the entity's previous lifecycle, as one change. **Lifecycle** can be chosen only once a subject
is set; until then the option reads "Lifecycle (choose a subject first)". With one subject, in either form, the two controls
edit the form the file has. With two or more subjects they show them read-only (a stereotype as "Approvable (stereotype)"), and the JSON view edits them.
The **Subject** picker lists entities, then a **Stereotypes** group of the stereotypes that apply to entities. Picking one writes
`stereotype` and drops `entity`. The bound attribute and owner stay only if they are the stereotype's own, and their pickers then list
the stereotype's own attributes. Clearing the subject never removes a stereotype entry that covers the entity, and the control says
"Still covered through stereotype Approvable". The **Bound attribute**
picker lists enum, reference type and plain status attributes. The **States** tab has a **Code** column: type a code per state, and
the cell writes a string or a number as the bound type needs. Its quick fixes are listed below. The display names, the description and the
top controls start folded away so the chart has the room (the inspector shows the same fields); the chevron at the
right of the title row shows them. It opens on **Chart**. The tabs:

- **Chart**: the statechart canvas with the simulation panel docked below it (both described next).
- **States**: the state tree as a grid: name, type, initial, history, entry and exit actions, invokes, and the bound
  enum member (read-only). Below it, the selected state's **Invokes** grid: name, type (process, service, human task),
  the invoked process, the **Operation** of a service step (locked for the other types) and the human task's actors. An invoke a transition still waits on is not removed.
- **Transitions**: source, trigger, event or duration, **Verb** (only for a move with no event; a move with an event shows its
  event's verb, greyed), guard, targets, actions, external and the gate badge; below it
  the **Guards** and **Actions** grids. An expression that does not parse is marked MQ9501 at once. Ctrl+G on an event
  transition adds a gate, or removes the one it has (the row's shield button does the same).
- **Events**: name, **Verb**, actors allowed to raise it (none listed: any actor), where it is used, and the selected event's
  payload attributes.
- **Gates**: one form per gate: its name, the required count out of the signers (saved when you leave the field or press
  Enter), signers, required actors, **Allow repeat signer**, **Reason required**, the meanings and the audit attributes.
  **Use named signatures** turns a gate into an approval, with a grid of signatures (see "Approvals").
- **Context**: the process's context attributes, in the attribute grid.
- **Scenarios**: the process's scenarios with their status; each row's buttons **Replay**, **Open** and **Refresh the
  expectations** (from a replay); Enter opens a scenario, R replays it, Shift+R refreshes its expectations and
  Ctrl+Delete deletes it.

Every grid is keyboard-driven like the attribute grid: arrows move, Enter or F2 edits, Escape cancels, Tab moves to
the next cell, Ctrl+Enter adds a row (on States a sibling, and Ctrl+Shift+Enter a child), Ctrl+Delete removes one. In
a list cell, the arrow keys move through the choices
and Enter, Tab or leaving the cell saves the one chosen. F12 on a cell that names something (a source or target state,
an event, a guard, an action, an actor, an invoked process, a scenario) goes to it, and Shift+F12 lists where it is
used. Each change is one undo step (Ctrl/Cmd+Z).

An **actor** opens in its own editor (name, type, chips; General lists the processes that use it). A **scenario** opens
in its editor: process, outcome and the **Steps** grid, each step with its replay status; **Replay** runs it and shows
the first failure.

### The chart

The **Chart** tab draws the process as a statechart. States are boxes with a 24 px header; a compound state is a box
holding its children, a parallel state holds its regions side by side, separated by dashed lines; the initial state is
marked by a filled dot with an arrow, a final state is a ringed dot, a history state a circled H (H* for deep), a choice
state a diamond. A transition is an edge labelled `event [guard] / actions`, `after 5d`, `done` or `always`; a transition
that waits for approvals carries a badge such as "2 of 3" (hover it for the signers). A lifecycle's root states show
their enum member in muted text. A state or an edge with a problem (unreachable, a dead end, overlapping guards) shows a
badge; hover it for the message. Clicking a state or an edge selects it, and the inspector shows its State or Transition
section; clicking the background shows the process's own fields.

**Arranging the chart.** A chart you have not arranged yet is drawn with an automatic layout; nothing is saved by
looking at it. The first drag, **Layout**, pan or zoom, or collapse creates the process's diagram (named after the
process, in its domain) and saves the arrangement there: from then on every state keeps the place you gave it, and only
**Layout** (the toolbar button, or Ctrl+L, Cmd+L on a Mac) moves states again. Layout arranges the whole chart, or only
the states inside the selected compound or parallel state. A new state (from the chart or the States grid) is placed
inside its container without moving anything else; the container grows to hold it. A compound or parallel state can be
collapsed to one box that says how many states it hides; selecting a state it hides (on the States grid, say) opens it
again. Undo takes an arrangement back like any change.

**Keys on the chart.** The arrow keys move the selection to the nearest state in that direction inside the same
container; Enter enters a compound state (its initial child), Escape goes back to its parent; Tab and Shift+Tab walk the
selected state's outgoing transitions. N adds a sibling state and Shift+N a child; T starts a transition from the
selected state (pick the target with the arrows or the mouse, Enter or a click confirms, Escape cancels); F2 renames;
Delete removes the selection, and when transitions enter the state from elsewhere a dialog lists them: each loses the
state as a target, and one left with no target is deleted with it. While the process has changes that could not be saved (they do not
validate, or someone else changed the process), a delete is refused until you fix or discard them. F12 on an edge
opens its gate, guard or event on the matching tab; Shift+F12 lists where the selected state or transition is used.
Shift-click states, or hold Shift and drag a box, to select several; they move and delete together. Each gesture is one
undo step. Right-click a state for the same actions as a menu (Add state, Add child state, Draw a transition, Rename,
and on a container Lay out its states and Collapse or Expand, then Delete); right-click a transition for Go to
definition and Delete. A screen reader announces the state or transition selected while
the focus stays on the chart.

**Drawing a transition with the mouse.** Every state has a dot on its right edge; it grows when the pointer is on it.
Drag the dot onto the target state and let go: the transition is created on a new event and selected, so the
Transitions tab or F12 opens it to name the event, add a guard or a gate. Letting go on empty canvas draws nothing. The
same drag works between a state and one inside a compound state, in either direction. The keyboard route (T, then the
arrows or a click on the target) draws the same transition. From the Domain model explorer, a process row under
**Processes** opens its editor with a double click; a single click only shows it in the inspector.

**How transitions are drawn.** A transition runs from the right side of its source to the left side of its target
(the other way round when the target lies behind), as a stepped line with its label on a pill. When that run would
pass through other states, the transition is lifted over them (a backward one runs below), and transitions that share
the stretch take separate lanes, the longer one outside: in a chain Draft, Issued, Paid, Void, a transition from Draft
to Paid arcs over Issued and one from Draft to Void arcs over both, so the alternative paths through a lifecycle stay
visible. Layout puts the states of a chain in one row on purpose; the lifted transitions are what shows the branches.
Routes are not saved: they follow the states wherever you move them.

### The simulation panel

Under the chart, the **simulation panel** runs the process through the engine: the browser only sends the inputs and
shows the answer, so what you see is what the interpreter does. It starts folded to its title row so the chart keeps
its room; expand it with the chevron on that row (the choice is remembered in this browser), or open it with
**Simulate** on the process's row or **Record from simulation** in New scenario…. Its sections (each collapses):

- **Start**: the context attributes as a form, with their defaults, and the **Clock start**. Editing a value restarts
  the simulation. **From scenario…** loads a scenario's start and steps as the inputs.
- **Enabled**: one row per input the process can take now: an event with its actor (only the actors the event allows),
  its payload fields, and for a gated event the signer, the meaning and the reason (for an approval, also the response and the signature); a guard without an expression shows
  a true/false toggle whose value is recorded as an assumption. **Raise** (Enter on the row) sends it; the keys 1 to 9
  raise the first nine rows. A refused input stays in the trace with its reason.
- **Time**: the next timer due, and **Advance** by a duration (the next timer by default); the clock starts at
  2000-01-01 unless the Start says otherwise.
- **Pending**: the service and human tasks waiting for a result, with **Done** and **Error**.
- **Configuration**: the active states by path; the chart highlights them, and the edges just taken flash once.
- **Last step**: the guards evaluated (with their result and where it came from: an expression, an assumption, or
  missing), the actions run and what they changed in the context, the sets each action ran and the values the step changed
  on the object, any notes (a state the run assumed, an identity that did not fit the type `current_actor()` met, sets an invoked
  sub-process could not apply), the gate's signatures and audit records, or the
  refusal and its reason.
- **Trace**: the inputs so far. Selecting one shows the state after it (the chart follows); Delete removes it and every
  input after it. The title row's restart button (**Restart from the start**) clears them.

While the process has unsaved edits, the simulation runs on the draft, so a chart edit is tried at once; an edit that
does not validate is reported in the panel instead. Record and Replay work on the saved process, so they save your edits
first and refuse while changes that could not be saved remain. **Record to scenario…** (on the title row, available once
an input exists) saves the inputs as a scenario of the process (name, and the outcome prefilled: final when the
process ended, active otherwise), with each step's expected states and context filled from the run; one undo removes
it. While New scenario… is recording, the title row shows **Recording <name>** with a button that stops it. **Replay
scenario…** steps through a scenario: the engine verifies it, each step shows passed or failed, and the replay stops at the first failure with the expected and actual
states side by side; the chart follows the selected step.

A step's trace holds three members that appear only when they apply. Each action run lists its `sets` (the values it gave the
object, by attribute id). The step has `valuesChanged` (the object's attributes it changed, by id) and `notes` (what the run
assumed or could not do, in order). An action run's `source` is `sets` for an action with sets and no expression.

### The inspector for processes

The inspector follows the selection inside the process editor: with a state selected it shows the **State** section
(with **Entry and exit**, **Invokes**, **Bound member**, **Description** and **Properties**); with a transition
selected, the **Transition** section (with its **Gate** and **Actors**); otherwise the **Process** section (the binding,
**Code generation hints** and the **Source** JSON). An actor shows its type and the processes that use it; a scenario
its process, outcome, steps and status.

### Verify scenarios, Export XState and Import XState

- **Verify scenarios** (a process's menu) replays every scenario of the process and writes one line per scenario to the
  Output panel; the explorer's statuses follow.
- **Export XState** downloads the process as an XState machine config (`<name>.xstate.json`). What has no XState
  equivalent travels under `meta`, so importing the file back gives the same process.
- **Import XState…** (a domain's menu) takes a pasted config or a file, previews what the import creates and the
  diagnostics (**Preview**), then **Apply** writes the new process as one change.

### Sync enum and the quick fixes

When a lifecycle's bound enum and its root-level states differ (MQ9203), **Sync enum** (beside Bound attribute, or the
fix in Problems) first shows the plan (members added, removed, reordered, and the removals it keeps because something
still uses them), then **Apply** makes the enum follow the states. With several subjects, pick the subject whose enum to sync. For a lifecycle whose
states have no codes yet, **Sync codes** (the fix for MQ9210) shows the codes it would write and the states left unmatched, then
**Apply** writes and binds them.

The **Problems** panel is live: every save re-validates the model and the panel shows the result, so a finding leaves
as soon as its cause does, and nothing in it is stale. Its header has one chip per severity (**Errors**, **Warnings**,
**Information**) with the count of each: untick a chip to hide that severity, and the tab's badge counts only what is
shown; the choice is kept in this browser. Information findings are notes, not faults (a lifecycle that never completes,
a locale's missing counts); a rule can also be set to `off` under Settings › Validation. **Validate again** runs every
rule over the whole model now, for the times you want to see it happen.

The panel shows a fix button beside a diagnostic whose rule has one. Each fix is one change with one undo
step, and the panel re-validates after it:

| Rule | Fix button |
| --- | --- |
| MQ9001 | **Set initial**: asks which direct child (the first one preselected); **Remove initial** when the state is not compound |
| MQ9203 | **Sync enum**: the plan first, then Apply |
| MQ9302, MQ9303, MQ9304 | **Update expectations from replay**: rewrites the scenario's expectations and outcome from a replay |
| MQ9013 | **Remove** the unused event, guard, action or invoke |
| MQ9016 | **Remove the member** from the process diagram |
| MQ9102 | **Add to signers**: the gate's missing required actor |
| MQ9105 | **Add the signer to the event's actors** |
| MQ9205 | **Set default to** the initial state's name, on the subject's bound attribute |
| MQ9201 | **Set lifecycle on the subject** (the subject names another lifecycle), or **Make it this entity's lifecycle** (an entity names an orchestration) |
| MQ9701 | **Add the verb** to the project's verbs, or **Clear the verb** |
| MQ9702, MQ9706 | **Use the built-in verb** (a `rename-verb` to it) |
| MQ9703 | **Remove the entry** from the hidden list |
| MQ9704 | **Show the verb again** |
| MQ9705 | **Move the verb to the event** (when the event names none), or clear it |
| MQ9209 | **Use subjects**: lists the one subject in `subjects` and clears the one-subject keys |
| MQ9210 | **Sync codes**: proposes codes from the bound attribute and binds them |
| MQ1003, MQ1010 | **Rewrite in canonical form**: rewrites that file (an element file, a locale file or `maquettiste.json`) the way the editor writes it, as `maquettiste format` does; `maquettiste.json` also loses the retired `commit` flags |
| MQ3108 | **Convert expressions to trees**: stores the element's expressions written as text as trees of ids (`text-to-trees`), so renames follow them |

**Rewrite in canonical form** changes no content, only the file's layout, so it adds no undo step: there is nothing to
put back. A file that does not pass its schema is left as it is (the notice says so); fix its other problems first.
Settings › Validation has the same for every file at once: **Rewrite all model files in canonical form**, with the
number of files the report flags.

Undo reverts a fix like any change, with one limit that applies to every save: a change that would bring an error back
is refused, so undoing the fix of an error (Sync enum, Set initial) reports "Cannot undo" and the model stays fixed.

### Guards in the expression language

A guard holds either `expression`, a JavaScript expression, or `condition`, a condition in the [expression
language](#expressions), never both (MQ3107); a guard with neither stays a stub. A `condition` reads the context
attributes by name and a payload attribute as `event.amount`, which every event whose transitions use the guard must
have (MQ3102). `now()` reads the simulation's clock, so replays stay the same. Only true passes: an unknown answer
fails the guard, and MQ9504 never occurs for it. The simulation panel, scenario replay and **Verify scenarios**
evaluate it the same way, and the C# example pack renders it in the handlers. A lifecycle's guard may also read the object
as `subject.<attribute>`: see [Lifecycle subjects and state codes](#lifecycle-subjects-and-state-codes).

Nothing converts the JavaScript guards a model already holds: a rewrite changes what a guard answers for null values
and for JavaScript's loose rules, so a person decides each one. To rewrite one by hand:

1. Write the condition as text and preview it at the guard's own site, whose scope includes the payloads of the events
   that use the guard: MCP `preview_expression` with `element` the process's id, `text` and `site` the guard's pointer,
   or, for a process of your own whose context holds the dates `issuedOn` and `dueOn`,
   `maquettiste expression preview --text "issuedOn <= dueOn" --on <your process> --site /guards/0/condition`.
2. Try it with the values the process's scenarios use (`values`: the context by name, the payload under `event`), and
   compare its answers with the JavaScript guard's in `simulate_process` or the simulation panel.
3. Check every value that may be null. JavaScript reads null as 0 in a comparison or a sum (`null >= 0` is true,
   `null + 5` is 5), where the language answers unknown, and a guard fails on unknown. `!` on a boolean that may be null
   and loose `==` differ from JavaScript too: `!null` is true in JavaScript and unknown here, and `==` converts one type
   into another where the language refuses to compare values of different types (MQ3103). Write `coalesce(x, false)`
   for a boolean `x` that may be null, or `dueOn is null or …`, where the old guard relied on those rules.
4. Save `condition` and remove `expression` in one write (a guard with both is MQ3107), then run **Verify scenarios**
   (`verify_scenarios`, or `maquettiste process verify`).

### Actions that set the object's data

An action may list **sets**. A set names one attribute of the object and gives it a value, written in the
[expression language](#expressions). Use it to record what a move did: who submitted a request, and when. Actions
without sets work as before.

```json
"actions": [
  { "id": "…", "name": "RecordSubmission",
    "sets": [
      { "id": "…", "attribute": "…PurchaseRequest.submittedBy", "value": { "currentActor": true } },
      { "id": "…", "attribute": "…PurchaseRequest.submittedOn", "value": { "now": true } }
    ] }
]
```

- **What can be set.** An attribute that every subject of the process holds under one id: the same attributes a guard reads as
  `subject.<attribute>`. A process with no subjects has nothing to set (MQ9801). A value object's member, a collection, a to-one end
  and an attribute of a linked object cannot be set (MQ9801). A derived attribute cannot be set, nor can an attribute that holds a
  lifecycle's state (MQ9802). The chart owns the state. One action sets an attribute once (MQ9803).
- **What the value reads.** What a guard reads: the context, the object as `subject.<attribute>` (to-one paths too), the
  payload of the events whose moves list the action, `now()`, `current_actor()` and `in_state`. An entry or exit action reads no payload,
  since several events may enter or leave a state. The value must fit the attribute (MQ3103). Null is allowed, and clears the
  attribute.
- **When sets run.** Where actions run: on a move (the transition's `actions`), when a state is entered (`entry`) and when it is
  left (`exit`). The order is exit actions, then the move's actions, then entry actions. A guard that picks the move sees the
  values from before it.
- **What values read.** The object as it was when the action started, not as the action's own earlier sets left it. So setting
  `a` to `b` and `b` to `a` in one action swaps them. The next action sees the new values.
- **A library's action** cannot have sets (MQ9020).
- **An invoked sub-process** sees no object, so its sets change nothing. The trace says so.
- **An action's JavaScript** still reads only the context and the event. It never reads the object.

Simulation and replay run sets. A later guard sees the new values, and a later step's actor taken from the object sees them too.
Without scenario objects, sets write into the object's row, which starts at each attribute's defaults.

**In the editor.** The **Transitions** tab's Actions grid has a **Sets** column. Its button opens a small form: one row per
set, an **Attribute** picker that offers only what can be set, and a **Value** box with a live preview.

**Generated code.** Maquettiste is a modeling tool. A pack writes the output. `csharp-dapper` keeps an action with only sets as
the team's stub, as it keeps any action without an expression. Beside it the generated code adds a `Record<Action>` hook, a
partial method that the team's half fills in, with each set printed in the comment. The generated action calls the hook before
it returns the context. A new hook fails the build until the team writes it. An action that also has an expression keeps its
generated code. A guard that uses `current_actor()` or `in_state` is left to a person. `process-docs` adds a **Sets** column. Templates
read `action.sets`, `set.attribute` and `set.value`, so a pack with an object to write to can write the assignments itself.

### Actions that call an operation

An action may have one **call**. It says which [operation](#operations) the action calls, and gives a value for any of the
operation's inputs, written in the [expression language](#expressions). Use it to say which command makes a move. An action
may have any mix of an expression, sets and a call. With none it is a stub, as before.

```json
"actions": [
  { "id": "…", "name": "RequestIssue",
    "call": { "operation": "…issue",
      "inputs": [ { "id": "…", "member": "…issue.dueDays", "value": { "path": ["…termsDays"] } } ] } }
]
```

- **Typed inputs.** A value is typed like a set's value, against the input member's type: it reads the context, the object
  as `subject.<attribute>`, the payload of the events whose moves list the action, `now()`, `current_actor()` and
  `in_state`. An entry or exit action reads no payload. The value must fit the member (MQ3103). Null fits any member, as for
  a set's value, even a required one, and the input still counts as given, so MQ9026 does not report it.
  In printed text a context value shows bare (`termsDays`) and a payload value as `event.issuedOn`.
- **What can be given.** Not a file member, not a collection member, not the record key of an entity with a composite key or
  no key, and not a member whose type the expression language has no values of (binary, float or a value object, for
  example). Giving one a value is MQ9025, and your system supplies those. Naming a member the operation does not have, or one
  member twice, is MQ9025 too.
- **Unlisted inputs are yours.** A required input with no default that the call leaves out is warning MQ9026, once per
  member, unless a call can't give it (the members above). An optional input, or one with a default, may be left out with
  no finding. The model says nothing about its value.
- **Which record.** For a record-level operation whose subject the process governs, the record is the process's object. If
  the subject is another entity, MQ3032 warns, and the record is yours. A collection-level operation, or one with no subject,
  acts on no one record, and its inputs say everything. A process with no subject (an orchestration) gives no finding.
- **When the call runs.** The model says when the action runs, and that your system then asks for the operation, with the
  listed values worked out from the object and the context as they were when the action started. It does not say whether the
  call comes before, during or after the commit, whether the move waits, or what an outcome or error means for the process.
- **A library's action** cannot have a call (MQ9020).
- **What the simulator does.** Nothing. A call runs nothing: the operation's guards don't run, its events are not sent and
  the context and the object don't change. The trace lists the call, the operation and the input values by member, and
  notes "recorded, not run". A value that fails to work out is recorded as null with a note, and never stops the run. A
  call-only action is still a stub (`is_stub`, an action with neither an expression nor sets). Scenarios expect nothing of a
  call, so replays and their expectations are unchanged.

**A service step's operation.** A service step (an invoke of type `service`) may name the `operation` that does its work.
On any other invoke type it is MQ9025. MQ3032 applies when the operation is record-level. It has no inputs yet: how the
step starts the operation, what its outcomes and errors mean for the step's moves, and timeouts are your system's. The
simulator still completes a service step from outside, by an `invoke` step, and its panel shows the operation beside the
pending step.

**In the editor.** The Actions grid has a **Calls** column after Sets. Its button opens a dialog: pick an **Operation**
(those on the process's subjects come first, or **None**), then fill the **Inputs** grid, one row per input with **Input**,
**Type**, **Required** and **Value**. An empty value means not given. File and collection inputs read "Supplied by your
system". The dialog says it runs nothing in the simulator. The Invokes grid has an **Operation** column for service steps.

**Generated code.** `csharp-dapper` reads none of these links, so its output does not change: it treats a call-only action
exactly as it treats any stub. Templates read `action.call`, `invoke.operation`, `operation.called_by` and
`operation.invoked_by`, so a pack can write a handler that sends the event, a page that says which move a command makes, or a
step that calls the service.

### Approvals: named signatures, rejection and "not by"

A plain gate asks for a count of signatures from one list of signers. An **approval** is a gate that asks for several **named
signatures**, each with its own signers and count. Use it when, for example, a release needs one engineer and one controller, and
a quality lead too when the cost is high.

A gate with today's fields works exactly as before. Nothing changes until you turn a gate into an approval.

**Turning a gate into an approval.** In the process editor's **Gates** tab, press **Use named signatures**. The gate becomes one
stage, named after the gate, holding one signature that takes the gate's signers, count, required actors and repeat setting. Add
more signatures with **Add signature**. **Back to one list of signers** reverses it while the approval has one signature with no
**Needed when** and no **Not by**. The gate keeps its meanings, its reason setting and its audit attributes, which apply to every
signature. An approval may hold several stages (see "Stages and rounds").

**What a signature says.** Each row of the grid has:

- **Name** and **Why**, so a reader knows what the signature is for.
- **Signers**: the actors whose members may give it.
- **Required**: how many signatures it needs.
- **Required actors**: actors that must each give at least one of them.
- **Repeat signer**: whether one person may count twice on this signature.
- **Needed when**: a condition on the object. The signature is needed unless the condition is false.
- **Not by**: people who may not give it (see below).
- **Details**: the delegation, reminder, escalation and password settings (see below).

A signature is **complete** when it has its count and each required actor has signed. The approval is complete when every needed
signature is complete. The signature that completes it makes the move, as with a plain gate.

**Needed when.** The condition reads the object (`subject.cost > 10000`), the process's context, `in_state` and `now()`. It is
judged when the object enters the state the move leaves, after the move that brought it there has run its actions and sets, and
again after a rejection. It is not judged again at each signature. When the engine can't work it out, the signature is needed:
missing data never drops a signature. When no signature is needed, the approval is complete at once and the next occurrence of
the event makes the move. A gate policy's signature takes no condition.

**Not by.** The list names verbs and moves, such as the verb `promote` or the move **Submit**. Whoever did one of them since the
object entered the state may not give this signature. The move that brought the object there counts. So "not the person who
submitted it" is a **Not by** of the verb or move that entered the review. An automatic move is done by nobody, so it excludes
nobody. Only verbs and moves the lifecycle itself sees can be named: moves, signature verbs, `complete`, and verbs its events
name. A gate policy may name verbs only, since its moves belong to no one lifecycle. A person who signed the approval that made a
move counts as having done that move, so "the release approvers are not the review approvers" is a **Not by** naming the reviewed
move.

**Stages and rounds.** An approval may hold several **stages**, each with its own signatures. Press **Add stage** to add one. Each stage
has a **Round** number. Stages in the same round run side by side: people may sign them in any order. Rounds run one after another:
round 2 starts when every stage of round 1 is done. Keep the stages in round order, top to bottom. Completing a round never moves the
object. When a signature completes a round that is not the last, the next round starts and the object stays where it is. Only the
last round's completion makes the move. There is one exception. If every later round is skipped or needs nobody, the signature that
finished the current round has finished the approval, so it makes the move. A rejection clears every round, and round 1 starts again.
Withdraw works in the current round only.

**Skip unless.** A stage may carry a condition, **Skip unless**. It is judged when the stage's round starts. If it is false, the stage
is skipped and nobody signs it. If it is true, or can't be worked out, the stage runs. Empty means the stage is never skipped. The
signatures of a stage that runs still use their own **Needed when**. A round with every stage skipped, or with nothing needed, is done
at once, and the next round starts in the same step. A gate policy's stages take no **Skip unless**.

**Delegation.** In a signature's **Details**, **May be delegated to** lists the actors a signature may be handed to. Then a signer who
may give the signature can answer **Delegate**, naming the person it goes to. That person must be one of the listed actors. The
delegator is finished on that signature and counts as having given their one response. Delegating never moves the object. The person
it went to may then answer on that signature **on behalf of** the delegator. Their answer counts as the delegator's actor, so a
required actor is still met. The record keeps both names. **Not by** and the rights are checked on the person who answers. A
delegation can't be passed on again. A rejection, or the object leaving the state, ends every delegation. A withdraw reopens one.
The model says who may be delegated to. Who is away, and from when to when, is for the running system.

**Reminders and escalation.** In **Details**, **Remind after** and **Escalate after** are durations (for example `PT24H`), counted from
when the signature's round started. **Escalate to** lists the actors an escalation goes to. A reminder goes to the people who may still
answer. Each is due once per round start, and not at all once the signature is complete. Give **Escalate after** and **Escalate to**
together, and make the escalation later than the reminder. The model only says when and to whom. The running system sends them. An
escalation is a notice only: the people it reaches gain no right to sign, unless they are among the signers or the delegation actors.
A move on a timer is still an ordinary `after` move.

**Sign again with a password.** Turn this on in **Details** for a signature that wants the person's identity checked again for every
response on it. The model never sees a password. The running system does the check. In the simulation, and in scenarios, the check
counts as done.

**`route` still does nothing.** Sending the object to people at run time is the running system's job.

**One person, one signature.** One person gives one response that counts on an approval, across all its signatures. Turn on **One
person may give several signatures** on the gate to allow more. **Repeat signer** is separate: it lets one person count twice on
one signature.

**The four responses.** Anyone who may sign may answer an approval in one of four ways:

| Response | What it does |
| --- | --- |
| **Sign** | Gives a signature. The default. |
| **Reject** | A veto. It clears every signature gathered and moves nothing. The approval starts again, so **Needed when** is judged again. One rejection is enough. A person who signed may still reject; a person who ignored may not. |
| **Ignore** (abstain) | Finishes that person on the signature and leaves the count as it is. It does not meet a required actor. If a required actor can then never sign, the approval waits until someone rejects or the object leaves the state. |
| **Withdraw** | Takes back that person's latest signature. They may sign again. With no signature of theirs, it is refused. |

A move on rejection is an ordinary move whose verb is `reject`, with its own guard and rights. So one input is either the veto or
the move. A team that wants both sends the response, then the move. Leaving the state discards the signatures, as with a plain
gate. Rights and trigger points on `sign`, `reject`, `ignore` and `withdraw` run for these responses. A signature's signers count
as allowed for all four.

A gate without named signatures takes `sign` only.

**Which signature a response answers.** A step may name the signature. When it doesn't, the engine picks one, the same way every
time. For sign and ignore, it picks the first needed, incomplete signature the person may fill, preferring one where they meet a
required actor that has not signed. For withdraw, it picks the person's latest signature. For reject, the first needed signature
whose signers the person meets.

**Refusals.** An approval adds two refusals to the ones a gate has: a person kept off by **Not by** is refused as excluded, and a
withdraw with nothing to take back is refused as not signed. A person who has already answered is refused as a repeat.

**In a scenario.** On a step for a gated event, the **Response** cell offers Sign, Reject, Ignore (abstain), Withdraw and, when a
signature may be delegated, Delegate (the project's hidden verbs are left out). **Delegate to** names the person a delegation goes to,
and **On behalf of** the person whose delegation the step answers. A step's expectations gain **Notices**: the reminders and escalations
that fell due at a time step, by signature and kind, compared as a set. Update expectations from replay fills it in. The **Signature**
cell names the signature, or shows "Picked by the engine". A step's
expectations gain **Signatures**: the count after the step, for each signature you list. A difference is MQ9311, and **Update
expectations from replay** fills it in. Recording writes it for each step that answers an approval. The **Refusal** cell offers
the two new refusals. Both cells are offered only on a step whose event is gated by an approval; anywhere else a response or
signature is MQ9305. The audit records each response with its signature and stage (`signed`, `rejected`, `ignored`, `withdrawn`).

**In the simulation panel.** For each approval, the panel lists its signatures: whether each is needed, how many are counted, how
many are required and who has answered. Each stage shows its round, and "skipped" when its condition skipped it. A signature that was
delegated shows to whom. When a time step passes a reminder or an escalation, the panel lists the notice that fell due. The enabled
input offers Reject, Ignore, Withdraw and Delegate beside Sign, with a signature picker. After a rejection, the panel shows that the
approval was cleared.

**Generated code and documents.** `csharp-dapper` writes approvals only for a process that has one. Each **Needed when** becomes a
method you write, in `<Process>ApprovalConditions`; answer true when you can't tell. The command's envelope takes the response
(`Response`) and the signature (`Signature`). With rounds, a stage's condition becomes a method you write too, named
`<Gate><Stage>Stage`. With delegation, you answer for each delegation actor whether a person is that actor. With reminders, your
scheduler calls `ApprovalNotices.Due` and sends the notices, dropping repeats by their id. With a password, you pass `Reauthenticated`
once you have checked it. The pack's README has the steps. `process-docs` shows a table of signatures for each
approval, and what each response does.

**Limits.** Generated code can't tell when an instance that was already waiting entered its state, so **Not by** misses what was done
before the gate got stages. The model keeps no list of absent people, and no standing substitutes. Generated code does not send
notices, does not check passwords, and does not remember which notices it handed out. The simulation lists due notices only when a
time step passes them. Observers, weighted votes and counts such as "all" or "a share" are not offered.

### Libraries: shared guards, actions and gate policies

Once a team models more than one process, the same checks and effects recur. A process with `use: library` holds them once, in
a package, and any process names them by id. A library holds `guards`, `actions` and `gates`, and nothing that runs: no states,
initial state, transitions, context, events, subject or bound attribute, and its actions raise no events (MQ9020).

```json
{
  "kind": "process",
  "id": "01JF00000000000000000000L1",
  "name": "BillingChecks",
  "use": "library",
  "guards": [ { "id": "01JF00000000000000000000G1", "name": "amount_positive", "expression": "context.amount > 0" } ]
}
```

A transition of any process then says `"guard": "01JF00000000000000000000G1"`. `transition.actions`, `state.entry` and `state.exit`
name a library's actions the same way, and `transition.gatePolicy` names a library's gate in place of an inline `gate` (MQ9021).

- **What runs where.** A library's expression runs in the using process and reads that process's `context` and `event`. Nothing checks
  that the context has the names an expression reads, so a scenario is the way to prove it. A library's guard holds an `expression`,
  not a `condition`, since a condition names one process's attributes by id.
- **Gates.** One policy on several transitions keeps separate signature counts, since signatures count per transition. A scenario step's
  `meaning` may name a meaning of the policy. The transition's trigger and its event's actors are judged on the using process, and the
  gate's own rules (MQ9101, MQ9102, MQ9104) on the library.
- **Names.** Guard, action and gate names stay unique across a process's own and the library members it names (MQ3001), so a pack does
  not generate two methods of one name.
- **Links.** These are ordinary references: `get_references` lists each user, a delete refuses while one is used, and a process in another
  package needs that package in `dependsOn` when layers are checked.
- **Unused members.** A library's member that no process names is the warning MQ9013 on the library.
- **What a save revisits.** Saving a library validates the processes that use it. It does not replay their scenarios, and saving a process does not
  revisit its libraries, so `verify_scenarios` or the next full `validate` shows a scenario a library change broke, and the current state of a
  library's "unused" warnings.
- **Importing.** `import_process` over a process that uses a library's members is refused, since an import writes local parts only and would drop those
  links and a gate policy's signatures. Edit the file instead.
- **Nothing runs a library.** A process invoke or a scenario cannot name one (MQ9022), and `simulate_process`, `record_scenario`,
  `export_process` and `sync_enum_from_process` refuse one. `export_process` on a using process writes the library's guards and actions
  by name, like its own.
- **Templates.** `each process` lists only processes that run. Each one's `guards`, `actions` and `gates` also list the library members it
  names, after its own, and `process.libraries` lists the libraries. A pack that writes shared code reads `model.process_libraries`.
  `guard.used_by`, `action.used_by` and `gate.used_by` span processes on a library's member, and `gate.transition` is null on a library's gate.
- **In the editor.** A library does not open in the chart editor; its inspector's JSON view edits it. A process's grids show a library's action
  as `?` and keep it when you edit the cell, and their pickers do not yet offer a library's members, so name them by id in the JSON view. The
  simulation panel cannot yet give a signature for a gate policy or an assumed result for a library's stub guard: use `simulate_process` or
  `maquettiste process simulate` for those.

### Verbs

A verb says what is done: what an actor does by sending an event, what an automatic move does, or what an operation does. Name one in
an event's, an eventless transition's or an operation's `verb`, by its key. Verbs carry no behaviour of their own; [rights](#rights) and [trigger points](#trigger-points) speak of them.

- An **event** names what the actor does by sending it: `Submit` promotes, `SendBack` demotes.
- A **transition** names a verb only when it has no event (`after`, `always`, `done`, `invoke-done`, `invoke-error`). With an event,
  it takes the event's verb, and a verb of its own is MQ9705.
- An **operation** names what it does: "Assign reviewer" names `connect`. `effect` says whether data changes. The verb says what is
  done, so no rule ties them.
- Any verb may be named in any of the three places. A verb is optional. Without one, nothing changes.

**Built-in verbs.** Each has one fixed meaning that never changes, and a project cannot redefine it. A project may hide the ones it
does not use, and adds its own in `model/vocabularies/verbs.json`.

<!-- built-in-verbs:start -->
| Group | Key | Display name | Meaning |
| --- | --- | --- | --- |
| Moves | `promote` | Promote | Move the object forward to a next state of its lifecycle. |
|  | `demote` | Demote | Move the object back to an earlier state of its lifecycle. |
|  | `override` | Override | Make a move although its conditions or signatures are not met. |
|  | `set-state` | Set state | Put the object in a chosen state directly, without a declared move. |
| Signatures | `sign` | Sign | Give a signature that a move needs. |
|  | `reject` | Reject | Refuse a signature, so the move does not happen. |
|  | `ignore` | Ignore | Waive a signature, so the move no longer waits for it. |
|  | `withdraw` | Withdraw | Take back a signature already given. |
|  | `delegate` | Delegate | Hand a signature or a task to another actor. |
|  | `route` | Route | Send the object to actors for review, signature or a task. |
| Tasks | `claim` | Claim | Take a task offered to several actors, so only you hold it. |
|  | `complete` | Complete | Finish a task. |
| Objects | `create` | Create | Make a new object. |
|  | `read` | Read | See an object or a link, and its data. |
|  | `modify` | Modify | Change the values of an object or a link. |
|  | `delete` | Delete | Remove an object. |
|  | `copy` | Copy | Make a new object from an existing one. |
|  | `revise` | Revise | Make the next revision of an object. |
|  | `lock` | Lock | Reserve an object, so only the actor holding the lock may change it. |
|  | `unlock` | Unlock | Release a lock. |
|  | `change-owner` | Change owner | Give an object another owner. |
|  | `change-type` | Change type | Make an object an instance of another type. |
|  | `change-lifecycle` | Change lifecycle | Put an object under another lifecycle. |
|  | `freeze` | Freeze | Make an object or a link read-only until it is thawed. While frozen it can't be modified, connected, disconnected or deleted. |
|  | `thaw` | Thaw | Undo a freeze. |
| Links | `connect` | Connect | Link two objects through a relation. |
|  | `disconnect` | Disconnect | Remove a link between two objects. |
<!-- built-in-verbs:end -->

The groups say what a verb acts on: Moves, the object's state; Signatures, a signature a move needs; Tasks, a human task; Objects,
an object (`read`, `modify`, `freeze` and `thaw` also act on a link); Links, a link between two objects.

**Hiding built-in verbs.** In **Settings › Verbs**, tick **Hide** on a verb the project does not use. The pickers stop offering it
and generated lists leave it out. Naming a hidden verb anyway is the warning MQ9704, and the use still works. The file keeps the
keys in `hidden`. A key that is not a built-in verb is MQ9703.

**Your own verbs.** Add them in **Settings › Verbs**, or in `model/vocabularies/verbs.json` (kind `verb-vocabulary`). One file serves
the whole project, and a second one is MQ1009. The first own verb or the first hidden verb creates it. An own verb has an id, a `key`
(kebab-case), an optional `displayName` and an optional `description`. The key is how every use names it. Display names and
descriptions can be translated. The built-in names are not.

```json
{
  "kind": "verb-vocabulary",
  "name": "verbs",
  "hidden": ["lock", "unlock"],
  "verbs": [
    { "id": "…", "key": "escalate", "description": "Raise the request to the next level of support." }
  ]
}
```

- **Add a verb…** offers suggestions: check-out, check-in, schedule, enable, disable, grant, revoke, suspend, resume, reassign, start,
  stop, cancel, archive, publish and notify. Their meaning differs between systems, so they are not built in. A suggestion only
  fills in the key, name and description. You can change all three.
- **An undeclared verb is an error** (MQ9701), not a note, because rights and triggers will rely on the name. The quick fix adds it.
- **A built-in key may not be reused, and own keys must differ** (MQ9702), including once hyphens are dropped: `x-1` and `x1` would give generated code the same name. MQ9706 warns about `setstate` beside `set-state`. If a later release adds a built-in
  verb with a key you already use, MQ9702 asks you to choose. `rename-verb` to the same key adopts the built-in in one step.
- **Rename and remove.** In the Verbs tab, **Rename…** and **Remove…** show what will change, then run one change, so Undo
  reverts it in one step. The batch operations are `rename-verb` (`verb`, `to`) and `remove-verb` (`verb`), both with `dryRun`.
  Rename rewrites every use. When `to` is another own verb or a built-in, the two merge and the old definition goes.
  Remove clears `verb` from every use. Both drop the removed verb's translations. Built-in verbs cannot be renamed or removed.
- **A plain save** that changes the key of an own verb in use is refused (MQ9707). Use `rename-verb`. An unused verb's key may change.
- **Deleting `verbs.json`** is refused while own verbs are named, unless you choose to clear those uses.

**The verb picker.** Events, transitions without an event, and operations share one picker. It offers **None**, then the groups,
likeliest first: Moves for a lifecycle's events and eventless moves, Tasks for an orchestration's events, Objects and Links for
operations. Your own verbs come next. Typing filters. **Add a verb…** at the foot makes an own verb and picks it. Hidden verbs
are not listed. The simulation panel's event buttons name the verb in their tooltip.

**Output.** Templates read `model.verbs` (the built-in verbs that are not hidden, then your own) and the verb of each event,
transition and operation. It is empty unless the project has a verb vocabulary or names a verb. `csharp-dapper` writes a `Verb`
enum, and each event's and operation's verb. `process-docs` adds a Verb column and a page of verbs. Apart from [rights](#rights) and [trigger points](#trigger-points), generated code checks nothing
about verbs yet. A project that uses no verbs keeps its output. An older engine refuses `verbs.json` and any file with `verb`.

### Rights

A **right** says who may do which verbs to the object while it is in which states. A lifecycle holds its rights in its
**Rights** tab. Rights are optional. A project that states none keeps its files, output, findings and tool answers.

Only lifecycles hold rights. An orchestration or a library with `rights` or `rightsDefault` is MQ9901. Rights on types with
no lifecycle are not available. Freezing and rights on attributes are described below.

**The default.** At the top of the Rights tab, **When nothing is said** sets what the lifecycle answers when none of its rights
speaks: **Allowed** (the usual choice, and what a lifecycle without the key does) or **Denied**. In the file it is
`rightsDefault`, `allow` or `deny`. With Denied, only a right that allows lets anything happen.

**A right.** Each row of the grid is one right. Its columns:

| Column | File key | What it says |
| --- | --- | --- |
| **Name** | `name` | An identifier. Two rights of one lifecycle cannot share a name (MQ3001). A refusal names it |
| **Allows or denies** | `access` | `allow` or `deny`. A deny always wins over an allow |
| **Who** | `actors` | Whom the right applies to, with their members at any depth. Any actor works, including an actor taken from the object, such as its owner. Empty means everyone |
| **Except** | `except` | Whom the right does not apply to. The same kinds of actor |
| **Does** | `verbs` | The verbs it speaks of, at least one. Built-in or your own |
| **In states** | `states` | The states where it holds. Empty means every state. A compound state counts when any state inside it is active |
| **Links** | `ends` | Only the links through these relation ends. The column shows only when a right uses it |
| **Attributes** | `attributes` | Only reading or changing these attributes, with `read` and `modify`. Empty means every attribute. The column shows only when a right uses it |
| **While frozen** | `whileFrozen` | The right holds only while the object (with **Links**, the link) is frozen |
| **When** | `condition` | It holds only when this is true, for example `subject.classification = 'secret'` |
| **Why** | `description` | Shown with every refusal |

```json
"rightsDefault": "allow",
"rights": [
  { "id": "…", "name": "NoChangeWhenPaid", "access": "deny", "verbs": ["modify", "delete"],
    "states": ["…Paid"], "except": ["…Finance"], "description": "A paid invoice is closed to everyone but finance." }
]
```

- **`except` never grants.** For an actor it lists, the right says nothing. Other rights and the default still answer for that
  actor. With the usual default of allow, "deny the change, except finance" is the whole rule. In a lifecycle that denies by
  default, finance still needs an allow. An entry that the same right's Who also names is MQ9906.
- **The verbs say what a right speaks of.** Moves, signatures and tasks are answered by the lifecycle where the move, signature
  or task is. Objects, links and your own verbs are answered by every lifecycle that governs the object, each in the object's
  state there. With **Links**, `connect`, `disconnect`, `read`, `modify`, `freeze` and `thaw` speak of the links through those ends.
  When a `connect` or `disconnect` names no end, as an event does, a deny with **Links** still holds and an allow with **Links**
  grants nothing. `ends` beside any other verb is MQ9903. A right's states must be states of its own lifecycle (MQ9902).
- **When the right holds.** The condition reads the object as `subject.<attribute>` (to-one paths too), `current_actor()`,
  `in_state` and `now()`. It does not read the context or an event's payload, since rights are also asked outside a run. A condition
  that is false or unknown means the right says nothing, so a deny over a missing value does not fire. `create` is asked as if the
  object were in the lifecycle's initial state. A condition shows under the grid as text with its type.
- **A grid row's problems** show on the row. Each has a quick fix: MQ9901 to MQ9903 remove the entry (or the state), MQ9904 removes
  the right, MQ9905 adds an allow right for the verb, and MQ9906 removes the entry from Except.

**Named rights.** A rule that several lifecycles share is its own element, a **named right** (kind `right`, in `model/rights/`),
found in the Processes rail under **Rights**. Use **New named right…** to make one. Its editor has Name, **Allows or denies**,
**Who**, **Except**, **Does**, **When**, **Why**, a **Used by** list and References, and no states. A lifecycle uses one with
**Use a named right…** in the Rights tab's toolbar. The use is a row that shows the right's fields read only, with only **In states**
editable, and a button, **Open the named right**, that opens it. A variant is another named right.

- A named right's condition is checked at each use, in the scope of that lifecycle's subjects. A path the subjects do not hold is
  MQ3102 at the use. With no use there is no scope, so the text is kept as written and its only finding is MQ3108. Use it in a lifecycle
  to check it. The condition box previews against a lifecycle that uses the right, which you pick beside it.
- Its `ends` and its actors taken from the object must resolve on every subject of every lifecycle that uses it (MQ9903, MQ9604).

**How rights combine.** Each lifecycle that answers does so on its own: if a deny right of it holds, it says no. Otherwise, if
an allow right holds, it says yes. Otherwise its default answers. The verb is allowed only when every answering lifecycle says
yes, so any "no" wins. A lifecycle that allows by default and says nothing about a verb says yes, so it never blocks another.
Each answers on its own so that one lifecycle's allow cannot cancel another lifecycle's default.

- **Lists you already wrote count as rights.** An event's actors list is an allow for that event, in its own lifecycle. A human
  task's actors are one for `complete`. A gate's signers are one for `sign`, and for the gated event. Everyone else is still refused
  by the list, as before. A right can narrow a list, since a deny wins. It cannot widen it: an allow on `promote` does not let a
  Manager send an event that lists only Clerks.
- **An event with no verb** is outside rights that name verbs. Its actors and the lifecycle's default still apply.
- **Not checked.** Automatic moves, timers, a finished service task and the events of an invoked sub-process. The chart decides
  those.
- **An allow in a lifecycle that allows by default** cannot change any answer, so it is MQ9904, a warning. A team writing requirements may keep
  such rights and lower the warning. Under a default of Denied, an event or task no one can ever do is MQ9905.

**The order of checks.** The first check that fails names the refusal, so two scenarios cannot disagree about the reason:

0. Freezing, before everything else: a frozen object or link refuses `modify`, `connect`, `disconnect` and `delete`. The refusal is `frozen`.
   See Freezing below.
1. The closed lists: an event's or task's actors. The refusal is `actor`, by the event or invoke.
2. The denies of every answering lifecycle, the acting one first, in file order, then the others by name. The refusal is `right`,
   by the right (inline, or the named right).
3. The defaults, in the same order, where no allow holds and the default is Denied. The refusal is `default`, by the lifecycle.
4. No move takes the event from the active states: `no-transition`, refused by nothing.
5. The guards: `guard`, by the guard.
6. At a gate, the signers, then the lifecycle's denies on `sign`, then a repeat signer, then a missing reason: `gate-signer`,
   `right`, `gate-repeat` or `gate-reason`.

A **refusal reason** is that value. **`refusedBy`** is the id of the element that refused: the event, the right, the lifecycle,
the guard or the gate. A deny on the gated event's verb also stops signing, since every signature is sent as that event.

**In a run, a right applies to a participant who satisfies any of its actors and none of its `except`,** not only the actor
the step acts as. A deny on Owner applies to Bea even when she acts as Author. An `except` that names Owner leaves Bea out.

**Freezing.** An object or a link is frozen or it is not. It starts thawed.

- **Freeze and thaw take effect.** An accepted `freeze` freezes the subject, and an accepted `thaw` thaws it. It makes no difference
  whether a verb step does it or an event that names the verb. A `freeze` or `thaw` step may also name a link (**Link end** and
  **Linked object**), and then it freezes or thaws that link. Freezing what is frozen, or thawing what is not, changes nothing and adds a note.
- **Naming `freeze` is the opt-in.** There is no separate switch. Since 0.14.0 an event may name `freeze`, and did nothing in a run.
  Now it freezes the subject in simulation and replay.
- **While frozen, `modify`, `connect`, `disconnect` and `delete` are refused before any right,** and no allow lifts it. The refusal is
  `frozen`, with no `refusedBy`. A frozen object cannot be modified or deleted, and its links cannot be added or removed. A frozen
  link cannot be disconnected or have its attributes modified. The objects at its ends are not frozen by it.
- **Nothing else is stopped.** Moves are not stopped, so a frozen released item may still become obsolete. Nor are `revise`,
  `change-owner`, `change-type`, `change-lifecycle`, `lock`, `unlock`, `copy`, `read` and your own verbs. A move's sets on a frozen
  object still apply, and the trace adds a note. Revising is how a frozen item changes.
- **`whileFrozen` rights.** To stop more while frozen, add a right with **While frozen** on. It holds only while the object is frozen
  (with **Links**, while the link is). "No change of owner while frozen" is one deny on `change-owner` with **While frozen**. A deny
  on a move's verb with **While frozen** stops that move.
- **Scenarios start frozen.** In a scenario's objects grid, **Frozen** starts the subject frozen. **Frozen links** starts some of the
  subject's links frozen. Only the subject's flags are read. In the file they are `frozen: true` on the object and on a link.
- **Warning MQ9309.** A step is refused as frozen because an earlier step froze the subject or the link, and the step did not expect that refusal. The
  warning names the step that froze it. Thaw in between, or expect the refusal. `verify_scenarios` gives it under the scenario's
  `warnings`, and the scenario still passes.
- **Where "frozen" lives is your system's business.** The model holds no frozen field. Generated `csharp-dapper` code asks one host
  interface, `IFrozenState`, and writes your stub of it once, `Dispatch/FrozenState.cs` (see the pack's README, the section on freezing).
  Until you write it, it answers "not frozen", so nothing is refused for freezing and the project still builds.

**Rights on attributes.** A right with **Attributes** speaks of reading or changing only those attributes. It works only with `read`
and `modify`, and not beside **Links** (MQ9903).

- **Each attribute is checked on its own,** by the usual rule. The rights that apply to attribute A are those that name A and those that
  name no attributes. A modify step that changes several attributes is refused when any one is refused. An allow that names only
  `salary` says nothing about any other attribute.
- **Unknown attributes fail closed.** An event that names `modify`, or a `read` or `modify` step with no attributes, does not say
  which attributes it touches. A deny that names attributes still holds, and an allow that names attributes grants nothing.
- A right with no attributes is checked once, as before, so a project whose rights name none answers as it did.

**Who can do what.** The Rights tab has two views, **Rights** and **Who can do what**. The second shows one state at a time, with
actors as rows and verbs as columns. Each cell says **Allowed**, **Denied** or **Depends**, greyed when the lifecycle's default
decides it. Click a cell to list what decides it, each as a link. **Depends** means a condition or an actor from the object
decides, or that another lifecycle may also refuse, shown as "May also be refused by". With subjects that differ, an **Entity**
picker appears. A `read` or `modify` cell that a right with attributes would change says **Depends** and names that right. The **Frozen** switch shows the answers for a frozen object: changing it, deleting it and connecting or disconnecting its links are Denied, with the reason "Freezing refuses it before any right.", and a frozen object shows a **Frozen** badge. The view reads the saved lifecycle, so it updates when you save. The MCP tool `get_rights` and
`maquettiste process rights <lifecycle>` give the same rows (`--state`, `--actor`, `--verb` and `--entity` narrow them). Each
row has the state, the actor (null for everyone else), the verb, the answer (`allowed`, `denied` or `depends`), whether the default
decided it, the ids that decide it (`by`) and the other lifecycles involved (`dependsOn`). It reads the model and never resolves all of it.

**Verb steps in scenarios.** A scenario step may do a verb to the object instead of sending an event. In the step's inputs, pick
**Verb**. Its keys: `verb`, `values` (for `modify` on the subject, **Set values**, attribute id to value, such as `amount=5`), and
`end` and `object` for a link (**Link end** and **Linked object**). The step acts as its actor, or as its participant. Object verbs,
link verbs and your own verbs may be steps. Moves, signatures and task completion keep their own steps. `override`,
`set-state`, `route` and `claim` are not steps yet (MQ9305). To delegate a signature, give an event step the response `delegate` (see "Approvals"). To reject, ignore or withdraw at an approval, give an event step a `response` (see "Approvals"). `freeze` and `thaw` are steps.
A step that does not fit is MQ9305. A `read` step may also name **Attributes**, the attributes it reads.

- An accepted `modify` applies its values to the object, and later guards and sets read them. They show in `valuesChanged` and in
  the step's expected values. An accepted `delete` removes the object and the chart stops: later steps are refused as
  `no-transition`. An accepted `freeze` or `thaw` changes the frozen flag. The other verbs are checked and recorded only, and a note says the run did not apply them.
- Other lifecycles answer too, in the states the scenario gives their objects (see "Object states and expected values"). A scenario
  with no objects asks the lifecycles that govern every subject of its process, each in its initial state.

**Refusals in scenarios.** A step that is refused may expect the `refusal` and the `refusedBy` (the **Refusal** and **Refused by**
fields). When either differs from the replay, it is MQ9308, and **Update expectations from replay** fills them in. Recording writes both
for a refused step when the project uses rights. In the simulation panel, **Do…** offers a verb to do as the chosen participant (**Do it as**). A
refused step shows "reason, refused by element", and **Rights that answered** lists each right with its access and lifecycle. A refused input
stays in the trace.

**Generated code and documents.** `csharp-dapper` writes the rights check only when a lifecycle states rights or a default. Each
condition is a method the team writes. The team also fills the `CallerHoldings` stub, which says what actors the caller holds; until
then the caller is checked only as the actor it acts as. See the pack's README. `process-docs` shows rights and the table of who can do
what. Templates read `process.rights`, `process.rights_default` and `model.rights`. Generated operation endpoints do not check rights.

**Upgrading.** An older engine refuses a `right` file and any file with the new keys. The file format version stays 1.

### Trigger points

A **trigger point** says what runs when a verb happens to an object. Until now only a move could carry logic. With trigger points,
creating, changing, deleting, connecting or freezing an object can check the change, prepare values, warn, or run work once the change
is saved. A lifecycle holds its trigger points in its **Trigger points** tab, after **Rights**. They are optional. A project that states
none keeps its files, output, findings, replays and tool answers.

A lifecycle holds its own trigger points. An orchestration or a library with `triggerPoints` is MQ8101. For a type with no lifecycle, or
for one rule shared by many types, use [named trigger points](#named-trigger-points) below.

**The three types.**

- **Check.** It judges the change. With a **Condition**, only a true answer passes. A false answer refuses the step, and **Why** is the
  message shown. With **Severity** set to Warning, a false answer lets the step through and lists the check as a warning. With no
  condition, the team writes the check in code.
- **Action.** It does something at one moment of the verb. **When it runs** is one of three.
  **Before checks** prepares values (a number, a default). It cannot refuse, and nothing is written until the checks pass.
  **With the change** runs in the same unit of work as the change, so a failure undoes the verb.
  **After commit** runs once the change is saved. It cannot undo the change, may run late, and may run more than once, so the team's code
  must be safe to repeat. An after-commit action sets nothing (MQ8105): setting the object after the save would be a new change.
  An action either sets attributes (**What**) or is the team's code.
- **Replace.** It takes the place of a verb's built-in effect, such as archiving instead of deleting. Only `delete`, `disconnect`, `copy`
  and `revise` allow one (MQ8103). At most one replace can apply to one verb on one type (MQ8104). History is still recorded.

**A trigger point's row.**

| Column | File key | What it says |
| --- | --- | --- |
| **Name** | `name` | An identifier, unique among the lifecycle's trigger points and its guards (MQ3001). A refusal and a scenario's assumption name it |
| **Does** | `verbs` | The verbs it runs on, at least one. Built-in or your own |
| **Type** | `type` | Check, Action or Replace |
| **When it runs** | `timing` | Actions only: `before`, `with-change` or `after-commit` |
| **Severity** | `severity` | Checks only: Error (the usual choice) or Warning |
| **Where** | see below | Narrows where it runs |
| **Only if** | `when` | It runs only when this is true. False or unknown means it is skipped, and the trace says so |
| **What** | `condition` or `sets` | A check's condition, or an action's or replace's sets. Empty means the team's code |
| **Outside systems** | `outside` | The team's code reaches outside systems. A scenario never calls it. Only a point the team writes can say so (MQ8101) |
| **Why** | `description` | For a check, the message shown when it refuses or warns. Without one, the name is the message |

**Where a trigger point applies.** With no place, it runs wherever its verbs happen to the lifecycle's objects. Each key narrows it:

| Place | File key | It runs when | Beside |
| --- | --- | --- | --- |
| States | `states` | The object is in one of these states. For a move, its source. A compound state counts when a state inside it is active | Any verb |
| Into states | `targets` | The move enters one of these states | Moves, `sign`, and your own verbs that this lifecycle's events send |
| Moves | `transitions` | The move is one of these transitions. For `sign`, a signature on their gates | Moves, `sign`, and your own verbs that this lifecycle's events send |
| Types | `entities` | The object's type is one of these, or derived from one | Any verb |
| Attributes | `attributes` | The step reads or changes one of these attributes | `read`, `modify` |
| Links | `ends` | The link goes through one of these ends | `connect`, `disconnect`, `read`, `modify`, `freeze`, `thaw` |

A key that does not fit its verbs is MQ8102. The **Where** column shows chips, and one popover edits all of them. Moves are `promote`
and `demote`. A move with no verb runs no trigger points. Leaving a state is **States** on a move verb. Entering one is **Into states**.
When a step does not say which attributes or which link it touches, a check narrowed by attributes or links still runs, since the safe
answer is to check. An action or a replace narrowed that way does not run, and the trace notes it.

**Which lifecycles run.** For a move, a signature or a task, only the lifecycle that holds it. For an object, a link or your own verb,
every lifecycle that governs the object, each reading the object's state there. So a second lifecycle cannot get around the first one's checks.

**`when` and `old.`** A `when`, a condition and a set's value read the object as it will be, under `subject.`, and its values before the
verb under `old.`. For example, "the price may not drop by more than a tenth" is
`coalesce(old.price, 0) = 0 or subject.price >= old.price * 0.9`. The first part keeps an empty old price from reading as unknown. On
`create`, `old.` is empty. Everything reads `current_actor()`, `now()` and `in_state` as a guard does, and never the process's context. A
move's payload may be read only by a point whose verbs are all moves (or your own verbs that an event names). `old.` means something
only here. Anywhere else the same text keeps its old meaning, and the structured form is refused (MQ3104).

**The fixed order.** Every verb runs in one order, and each step may refuse:

1. Frozen, then rights.
2. Guards.
3. Signatures: who may sign.
4. Before actions, which fill the proposed values.
5. Checks. An error refuses. A warning is listed.
6. The effect: the built-in one, or the replace. For a move, its exit, transition and entry actions, as before. The proposed values are written first.
7. Actions with the change.
8. Actions after commit, once the whole step is done.

Within one step, every lifecycle's before actions run before any check, and so on for each moment. Within a moment, the lifecycle that is
acting goes first, then the others by name, each in the order of its list. Drag a row to reorder.

**A check on a move works like a guard.** The engine tries each possible move. A move whose check refuses is left out, exactly as if its
guard were false, and the next move is tried. If none is left, the event is refused with the most telling reason: a check, then a gate,
then a guard. A refusal by a check has the refusal `check` and names the trigger point. Four points are worth keeping in view:

- **A check that refuses an automatic move leaves it untaken.** For a move that fires by itself (`always`, a timer, a finished task or
  invoke), the step before it stays accepted. The trace names the check.
- **What a trigger point sets is part of the verb.** Rights and freezing judge the actor's own change, not the values a trigger point sets,
  and matching on attributes uses the actor's own change too. Freezing never stops a trigger point's sets.
- **An event that names `delete` still does its move.** A replace stands in only for a verb step's effect, so it never runs for an event.
  The event still runs `delete`'s checks and other actions.
- **The editor and the documents show the engine's sequence.** They ask the question the engine answers, so they never disagree with it.

**A gate's completing signature.** `sign` has its own trigger points, run around the count of every signature. On the signature that would
complete the gate, `sign`'s before actions and checks run first, then the move's. Only if all pass is the signature counted and the move
made. If a check refuses, the signature is not counted and is audited as `refused`. The signer signs again once the object is fixed.

**Reading the object in generated code.** Until generated code can read the object (roadmap item 4.6), a trigger point's `when`, condition
and sets go to the team as static methods that load the object themselves, as right conditions do. Each method's comment carries the text
to write it from.

**What happens when.** The Trigger points tab has two views, **Trigger points** and **What happens when**. The second takes a verb, and
optionally a state and a type, and lists what runs, in order: the built-in steps that apply, then each trigger point as a link. Points of
other lifecycles show their lifecycle's name. It shows the saved lifecycle. The MCP tool `get_trigger_sequence` and
`maquettiste process trigger-sequence <lifecycle> --verb <key>` give the same steps (`--state`, `--entity`, `--attribute`, `--end` and
`--transition` narrow them). The `process-docs` pack writes the same lists on the lifecycle's page. A type with no lifecycle gets a
**What happens when** view too, and it lists the type's named points.

**In scenarios.**

- **Assume.** A step's `assume` already maps a guard with no expression to `true` or `false`. It also maps a check with no condition to
  **Pass**, **Warning** or **Error** (the file words are `pass`, `warning` and `error`). That lets a scenario prove the path where the
  team's check refuses. A check with no entry passes, and the trace marks it assumed. An action written as the team's code fills nothing in
  a replay, so a check that reads those values needs them given on the step (for a `create` step, its **Set values**). A word on a check
  that has a condition is MQ9305.
- **Check warnings.** A step may expect **Check warnings**, the checks that warned, exactly. A warning does not refuse the step.
- **Trigger points.** A step may expect **Trigger points**, the ones that ran, in order, repeats included. A difference is MQ9310.
  **Update expectations from replay** fills in Refusal, Refused by and Check warnings. It fills in Trigger points only when **Also record
  trigger points** is ticked, since every new trigger point would otherwise break every recorded scenario. `record_scenario` takes
  `triggerPoints: true` for the same.
- **`create` steps.** A `create` step may give values. An accepted one writes them, with what before actions prepared, to the subject, so
  later steps see them.
- **The simulation panel** lists each step's trigger points with their outcome (passed, warned, refused, ran, replaced, queued or skipped),
  check warnings in amber, and the message of a refusing check. An automatic move left out by a check says so.

**Generated code and documents.** `csharp-dapper` writes trigger point code only when a lifecycle has trigger points. It writes a class of
step methods per lifecycle and a static method per trigger point for the team. It writes nothing before the checks pass, runs the work in
the command's transaction, and hands after-commit work to its outbox. Object, link and your own verbs done outside an event go through a
per-type runner. The pack's README has the steps. `process-docs` adds a Trigger points table and "What happens when" lists. Templates read
`process.trigger_points`, `model.trigger_lifecycles` and `verb.trigger_points`.

**Upgrading.** An older engine refuses a `triggerPoints` list, `old.` and the new `assume` words. The file format version stays 1.

#### Named trigger points

A **named trigger point** is a trigger point that lives in its own file, outside any lifecycle. It is for two cases. A type such as a
customer has no lifecycle, and still needs a number on create or an archive on delete. Or one rule, such as "an approved item may not
change", must hold for many types, and you want to write it once. Find them in the **Trigger points** folder of the explorer. Each opens
in its own editor, the same grid as a lifecycle's tab, without the columns for states, moves and into-states, since those belong to one
lifecycle. Where you need a state, use `in_state` in **Only if**. They are optional. A project with none is unchanged.

**Covers and Except.** **Covers** (`subjects`) lists the types and stereotypes the point is for. It runs for every object of a type listed,
of a type derived from one, and of a type that carries a stereotype listed. **Except** (`exceptEntities`) lists types to leave out, so
"every approvable type but memos" is one file. What the point reads and sets must be held, under one id, by every type it covers. The
editor shows **Runs for**, the engine's own list of the types the point reaches.

**Never skipped by a bulk load** (`noBypass`) marks a check or action that must run even when a bulk load asks to skip optional ones. See
the limits below. A replace is never skipped.

**The order.** At each moment, named points run before a lifecycle's points. Among named points, the one whose covered type is the
farthest base runs first. At one depth, points that name the type come before points that come through a stereotype, then they go by
name. A named point on a move, a signature or a task verb runs only inside the lifecycle that owns the move, for a type it covers. It never
runs in an orchestration, and never in "What happens when" for a type alone. A list of trigger points that names a verb shows the named
points first.

**In scenarios.** Named points run in a replay like any trigger point. A step's `assume` may name one, and a step may expect it in
**Trigger points**, in the order the engine runs them. Simulation never skips anything: it ignores any bulk-load or dry-run request.

**Limits.**

- Generated process code runs only the named points that cover every subject of a multi-subject process. A point that covers only some
  of the subjects is not asked there. Simulation asks it.
- The bulk-load bypass and the dry run exist only in generated `csharp-dapper` code, and only when the pack parameters `bulkLoadBypass` and
  `dryRun` are on (both are off). With `bulkLoadBypass` off, **Never skipped by a bulk load** has no effect, since nothing can skip. With
  it on, a bypass still needs the team's own `TriggerBypass.cs` to allow it. A permitted bypass never skips a replace.
- When a process's named points name a type derived from its subject, the generated code asks the team's `EntityOf` for the object's own
  type. The team writes it.

### Revisions

A **revision** is a deliberate new edition of an item that other things point at: drawing `A`, then `B`. The `revisions` block on a
type says what revisions of that type look like and what a revise carries over. It is optional. Until a type has the block, `revise`
is only a word that rights and trigger points can name. A project that has no block keeps its files, generated bytes, findings,
replays, keys and speed. Maquettiste describes revisions; the team's own system stores them, so the model says nothing about tables.

Open an entity and use its **Revisions** tab. The block holds:

- **Levels.** One to three, from the most significant. Each has an optional **Name** and is **Letters** (`A`, `B`, ... `Z`, `AA`),
  **Numbers** (`1`, `2`, ...) or **A list** of your own values, such as Prototype, Pilot, Production. **First** is the first value
  (the first letter not skipped, or 1; numbers may start at 0). **Skip** lists letters never used, such as `I`, `O` and `Q`.
  **Width** pads numbers with zeros (`01`, then `99`, `100`). **Starts empty** means the level holds nothing until it first moves.
  A list ends at its last value; letters and numbers never end.
- **Separator.** Written between two levels that both hold a value. `.` unless you say otherwise. It may be empty only between a letters
  level and a numbers level (`A1`), and never holds a letter or a digit (MQ8303).
- **Held in** (`boundAttribute`). One option: a single-valued, not derived `string` or `text` attribute that holds the current
  revision. Without it, the team's system holds the revision. With it, conditions, rights and sets read the revision as an ordinary
  attribute, and only a revise moves it (a set can't name it).
- **When revised.** Says what a revise carries over (below).

**The written form.** A revision is the filled levels joined by the separator. A **Preview** in the tab shows the first values.

- One letters level: `A`, `B`, `C`. Skipping `I` gives `H`, then `J`. After `Z` comes `AA`.
- A letters level, then a numbers level that starts empty: `A`, `A.1`, `A.2`, `B`, `B.1`. A new object is `A`.
- The same without **Starts empty** on level 2: the revisions are `A.1`, `A.2`, `B.1`, and `A` alone is not a value.
- Level 1 starts empty: a new object has no revision (written empty) until it is first revised.
- Numbers with a width of 2: `01`, `02`, ... `99`, `100`. Only the padded form is a value.
- A list of Prototype, Pilot, Production: those three, in that order, and no more.

Nothing is trimmed, and case counts. Order goes level by level: `A` comes before `A.1`, `A.9` before `A.10`, `Z` before `AA`, and an
empty level before any value.

**What a revise does.** The object gets the next revision. The earlier revision stays as it was, with its values, states and
freezing. The new one starts thawed: revising is how a frozen item changes. When a revise moves level k, the levels above keep their
values (an empty one takes its first), level k takes its next value, and the levels below go back to their start. So `A.2` revised at
level 1 gives `B`, and at level 2 gives `A.3`. A list at its last value can't move: the revise is refused. A scenario step may choose
a name instead of a level, which must be a value of the sequence later than the latest revision.

The editor names a level by its name when it has one ("Level 1 (major)", and "next major" on the chart), and by its number when it has
none ("Level 2", "next level 2"). Name your levels if you want the chart to read in your words.

**What a revise carries over.** The type says it, in three lists. Each entry says `onRevise`. Anything not listed takes the fallback.

| List | Words | Fallback |
| --- | --- | --- |
| **Lifecycles** that govern the type | **Start over** (back to the initial state), **Keep** (states stay, with their approvals and signatures) or a state of that lifecycle | start over |
| **Attributes** the type holds | **Reset** (the default, else empty; a default expression is filled by the team's system), **Cleared** (empty) or **Copied** | copied |
| **Links** (ends the type reaches) | **Stay** (the earlier revision keeps the link, the new one has none), **Move** (the link goes with the new revision) or **Duplicate** (the new revision gets a link of its own; the earlier keeps its link) | not said: the team decides |

An invoice may keep its delivery state (Shipped stays Shipped), start its approval over and clear `approvedBy`. In the file:

```json
"revisions": {
  "levels": [ { "format": "numbers" } ],
  "lifecycles": [ { "lifecycle": "<id of Delivery>", "onRevise": "keep" } ],
  "attributes": [ { "attribute": "<id of approvedBy>", "onRevise": "clear" } ],
  "links": [ { "end": "<id of documents>", "onRevise": "duplicate" } ]
}
```

A block with only `levels` is valid and uses the fallback. Two entries for one lifecycle, attribute or end are MQ8312, so is `reset`
or `clear` on a key attribute (a revision is the same item). `duplicate` on an end where the type's own side has a maximum of 1 is
MQ8308: a part has one owner. Stereotypes give no rules and no sequence; a type that carries one names its attributes in its own block.
The lifecycle whose move made a revise goes where the move goes, and every other lifecycle follows the type.

**Inheritance.** A derived type inherits its bases' block and overrides it item by item. For `levels`, `separator` and **Held in**, the
nearest statement wins. The three lists add to the bases' lists, and an entry for the same lifecycle, attribute or end replaces the
base's. So a `PurchasedPart` states only what differs from `Part`, and **Copied** or **Start over** undoes a base's entry. A family that
names levels nowhere is MQ8301. The Revisions tab shows which type said each entry.

**Two shapes of revising on a move.** A transition has **Next revision** (`nextRevision`, 1 to 3: the level). It reads two ways, by the
move's verb.

- **A revise move.** The event or automatic move names `revise`. The object gets a new revision to work on, thaws, and carries over as
  the type says. Without a level, level 1 moves. A `Revise` event from Released to In Work that names level 2 turns `B` into `B.1`.
- **A move that labels the next revision.** Any other verb, such as `promote` on a release. The revision moves on as part of the move,
  in place: states, values, freezing and links all stay, and the type's lists don't apply. A `Release` move at level 1 turns `A.2`
  into `B`. This is how "release moves the revision on" is said, with no special "released" state.

Both happen after the move's exit actions and before its transition actions. If parallel moves in one step would each move the
revision, it moves once: a revise if any of them is one, else a label at the most significant level named. Only the running lifecycle
of the subject moves a revision; a sub-process does not, and only a lifecycle may carry `nextRevision` (MQ8306). Every governed type that
has `revisions` must have the level.

**Who may revise.** "May be revised in this state" is a right on `revise` with **States**, as for any verb; see [Rights](#rights).
Freezing doesn't stop `revise`.

**A revise verb step.** A verb step that names `revise` on an object whose type has `revisions` makes the next revision, as above. A
chart that has ended still accepts it when the lifecycle governs the object. A replace on `revise` stands in for how the new revision
gets its values: the earlier values, as the type carries them, then the replace's sets. Without a block, a revise step is only checked
and recorded, as before.

**In scenarios.** An object may say its `revision` (**Revision** on the Objects tab). Absent, it is the bound attribute's value or
default, else the sequence's start; with a bound attribute, say the value in `values` instead (`revision` is then MQ9305). A verb step
that names `revise` may give **Revise at**, a level (a number) or a name; an event step may give a name only, since the transition
names the level. A step may **Expect revision**, the subject's revision after it. A difference is MQ9312; **Update expectations from
replay** fills it, and recording writes it in a project that uses revisions. The trace says `revision` with `from`, `to` and `level` on
a step that moved it. A step the sequence can't serve (a list at its end, or a name not later than the latest revision) is refused
with the refusal **revision**, `refusedBy` the type that holds the sequence, and no before action runs. A scenario follows the latest
revision; steps on an earlier revision wait for scenarios across objects, as links on a revise do. A revise leaves the object's links as
they are, and its note says what the type's links would do.

**Notes that matter.**

- **A sequence in use should stay as it is.** Maquettiste does not warn when you change one. Values the team's system has stored may
  stop being values of the sequence.
- **Levels are named by number.** A lifecycle's `nextRevision` of 2 means "the second level of each governed type". Reordering a
  type's levels changes what level 2 means for every lifecycle, so change an order only before anything uses it.
- **Adding a block later changes replays.** A project that adds a block sees its existing revise steps start moving revisions and
  lifecycles, as naming `freeze` began to freeze. **Verify scenarios** names the steps whose outcome changes.
- **A run with no subject object** leaves a revise as it was and moves no revision, with a note.
- **A bound revision attribute** can't be a lifecycle's state attribute, can't be in the block's `attributes`, and its default must be
  a value of the sequence (MQ8305).

**Generated code and documents.** Templates read `entity.revisions` (merged through bases, with the type each entry came from) and
`transition.next_revision`. `process-docs` writes a Revisions page, only when some type has a block, as the example of reading
them. `csharp-dapper` writes nothing that runs for revisions. It skips its generated test of a scenario that revises. Both packs
change only when a block exists.

**What waits.** Readings in conditions (`is_latest`, `at_revision`), an edit that revises by itself, a limit to a letters or numbers
level, links on a revise in a run, and saves (versions inside a revision). Each can be added later without changing a file. What a
copy carries over has its own block; see the next section.

**Upgrading.** An older engine refuses the new keys. The file format version stays 1.

### The parts of a record, and what a copy carries over

**The parts of a record.** A composition makes one record the whole and another its part: an invoice owns its lines. Templates often
need the whole tree, for example to write the rows of an invoice and its lines in the right order. `entity.parts` gives it, so a
template doesn't have to build it from the relations. For each entity it lists the parts at every level down: the invoice's lines,
then each line's discounts, and so on. Each part says:

- the composition, its owner end and its part end (`relation`, `owner_end`, `end`);
- the part's entity and the entity that owns it here (`entity`, `owner`);
- the part above it and how deep it is (`parent`, `depth`; 1 for the invoice's own parts);
- per database, the foreign keys that link a part to its owner (`foreign_keys["main"]`, usually one; one per table when each kind of
  part has a table of its own): each has its `columns` in the part's table and the owner's key it points at (`referenced_columns`).

The list is in an order that is safe for foreign keys: an owner before its parts, and a part after the parts it points at. If an
invoice owns tax groups and each line points at one tax group, the tax groups come before the lines. To delete, take the list
backwards: deepest first. When links go round in a circle (a line points at its tax group, and the tax group at its main line), no
order can put every part after the parts it points at. Those parts say `in_cycle`, and one of the links has to be written empty and
set afterwards. A part of its own kind (a folder in a folder) is listed once and says `is_recursive`. A composition whose part end has
several types is not listed, nor what lies below it.

**What a copy carries over.** A copy is a new record made from an existing one, with copies of its parts: "copy this invoice". The
`copy` block on an entity says what the copy gets. It is optional; without it the model says nothing about copies. In the file:

```json
"copy": {
  "attributes": [
    { "attribute": "<id of status>", "onCopy": "reset" },
    { "attribute": "<id of notes>", "onCopy": "clear" },
    { "attribute": "<id of copiedFrom>", "onCopy": "original" }
  ],
  "parts": [
    { "end": "<id of schedules>", "onCopy": "one", "choose": { "condition": { "text": "current = true" }, "latestBy": "<id of version>" } },
    { "end": "<id of discounts>", "onCopy": "none" },
    { "end": "<id of lines>", "onCopy": "all", "attributes": [ { "attribute": "<id of description>", "onCopy": "clear" } ] }
  ]
}
```

- **Fields.** For each attribute you list: **reset** (back to the attribute's default, else empty; when the database fills the column,
  the insert leaves it to the database, so the copy gets a fresh value such as a new number), **clear** (empty), or **original** (the
  id of the invoice it was copied from, for a "copied from" field). An attribute you don't list is copied as it is. `links` takes a
  to-one end the same way: `{ "end": "<id of source>", "onCopy": "original" }` links the copy to the invoice it was made from.
- **Parts.** For each kind of part, named by its part end at any level: **all** (every part), **one** (one part under each copied
  owner) or **none** (no part of that kind). A part that is not copied leaves its own parts out too, so `none` on discounts copies the
  lines without their discounts. A kind you don't list is copied whole. A kind of part may list its own `attributes`, with the same
  words; `original` there is the id of the part it was copied from.
- **Choosing one part.** `choose` holds a **condition** on the part's own attributes, or a **state** of a lifecycle of the part, and
  **latestBy**, an attribute with an order (a number, a text, a date or a time). The copy takes the part that matches; among several
  that match, the latest; when none matches, the latest of all. With only `latestBy`, it takes the latest of all.
- **Links.** Links inside the copy point at the copies: a copied line points at the copied tax group. Links out of the copy stay as
  they were: the copied invoice has the same customer.
- **What doesn't change.** A copy is a new record, so its key is always new, made your way, and every lifecycle starts at its initial
  state. A `copy` trigger point that replaces the verb's own effect replaces this description.
- **Inheritance.** A derived entity inherits its bases' block. An entry for the same attribute or end replaces the base's; `copy` (for
  an attribute or a link) and `all` (for a part) undo a base's entry.

**In templates,** `entity.copy` gives the block merged through the bases, with every reference resolved. Its `parts` follow
`entity.parts` and list only the parts the copy carries, each with `on_copy` (`all` or `one`), `choose`, `attributes` and `from`. A
template writes its own copy statements from it, such as `INSERT … SELECT` with a map from old ids to new ones. Maquettiste doesn't
write them for you: teams make ids in too many ways. The packs don't use it yet, and scenarios don't run copies.

**The rules.**

| Rule | What it says |
| --- | --- |
| MQ3045 | An attribute or link entry can't stand: an attribute the record doesn't hold, a derived or key attribute, two entries for one attribute or end, `clear` on a required attribute (or `reset` on one with no default), or a link end that isn't a to-one end of a two-ended relation that isn't a composition. The end needs no navigation. |
| MQ3046 | `original` can't hold the id of the record copied from: the key isn't one attribute, the attribute isn't typed as the key is, or a link's end can't lead to this entity. |
| MQ3047 | A part entry can't stand: an end that isn't a part end among the entity's parts, two entries for one end, `one` without `choose`, `choose` beside `all` or `none`, both a condition and a state, or `attributes` beside `none`. Also a warning when an entity's parts pass 10,000: they are listed only that far. |
| MQ3048 | A choice can't stand: a state that isn't of a lifecycle of the part's entity, or `latestBy` that isn't an attribute of the part or has no order. |

A condition that doesn't parse or type is reported by the expression rules (MQ31xx), at `/copy/parts/n/choose/condition`.

**In the editor.** Open the entity and click its Copy tab. It edits the entity's `copy` block and writes only the choices that differ
from the default (an attribute copied, a kind of part copied whole), so an entity with nothing chosen has no block.

- **Fields.** One row per attribute the entity holds, its own and its bases', without its key and derived attributes. Choose Copied,
  Reset, Cleared or Id of the original. Only the words that can stand are offered: a required attribute can't be Cleared, and can be
  Reset only if it has a default; Id of the original needs a key of one attribute with the same type.
- **Links.** One row per to-one link the entity holds that is not a composition. Choose Copied or The original (the copy links to the
  record it was made from).
- **Parts.** The entity's parts as a tree, one row per kind of part at every level. Choose All, One or None. With One, a line under
  the row asks how it is chosen: by a condition on the part's own fields (type it in the box), or by a state (the states of the
  lifecycles that govern the part), or by nothing but the latest; and "Latest by", an attribute with an order. The arrow at the start
  of a row shows the part's own field choices (the same words as Fields), hidden until you open it. A part under one that is None is
  greyed: it is left out with its owner. An entity that owns no parts says so; its fields and links still apply.
- **From a base.** An entry a base wrote shows greyed with "from Base". Choosing another word writes the entity's own entry, and
  choosing Copied (or All) writes one that undoes the base's. "Back to base" removes the entity's own entry, so the base's applies
  again.
- **One needs a choice.** Choosing One shows "Pick how the one part is chosen" and writes nothing until a condition, a state or
  "Latest by" is picked. Only lifecycles that govern the part offer states.
- **What is not listed.** Parts reached through an owner end that names a stereotype or any entity, and attributes a stereotype
  adds, are not listed; edit them on the JSON tab. The list of parts is looked up one entity at a time (what references it) and stops
  at 200 entities, 500 relations or 12 levels, and says so. A problem with the block (MQ3045 to MQ3048) is listed under the tab.

### The rules for processes (MQ9xxx)

Every rule below has a row in **Settings › Validation**, where its severity can be changed. The structural rules (MQ9001
to MQ9018, MQ9020 to MQ9022, MQ9025 and MQ9026, MQ9101 to MQ9106, MQ9201 to MQ9211, MQ9501, MQ9601 to MQ9606, MQ9701 to MQ9707, MQ9801 to MQ9803, MQ9901 to MQ9906 and MQ8101 to MQ8107, MQ8201 to MQ8202 and the revision rules MQ8301, MQ8303, MQ8305, MQ8306, MQ8308 and MQ8312) run on every save and every `validate` (MQ9024 is off until `validation.rules` gives it a severity); MQ9019 is the answer
to a refused batch operation. The scenario rules (MQ93xx, MQ9307 and MQ9308 among them) and MQ9502 to MQ9507 come from replaying
scenarios: `validate` replays every scenario of the processes it checks, **Verify scenarios** and `maquettiste process
verify` replay on request, and the simulation panel shows them for its own run. A replay finding is reported on a save but
does not refuse it, so a chart edit is saved and its scenarios can be refreshed afterwards. The import and export rules
(MQ94xx) are returned by Import XState, Export XState and the `process import` and `process export` commands (the
command's export prints MQ9404 but not the MQ9406 note).

| Rule | Severity | What it reports | Fix button |
| --- | --- | --- | --- |
| MQ9001 | error | An initial state that is not a direct child of its compound state (or of the process), or an initial on a state that is not compound | **Set initial**, or **Remove initial** |
| MQ9002 | error | A state whose type contradicts its children: an atomic, final, history or choice state with children, a compound or parallel state without | |
| MQ9003 | warning | An unreachable state: nothing enters it from the initial state (guards ignored); reported once per unreachable subtree | |
| MQ9004 | warning | A dead end: a reachable atomic state with no transition on itself or an ancestor and no invoke | |
| MQ9005 | info | No final state is reachable, so the process never completes (normal for some lifecycles) | |
| MQ9006 | warning | Overlapping transitions for one source and trigger: one after an unguarded one, or a guard tested twice, never fires | |
| MQ9007 | error | Invalid targets: a state of another process, two targets in one region, or targets not in orthogonal regions of one parallel state | |
| MQ9008 | error | Trigger fields that do not fit the trigger: an event trigger without an event, an `after` without a positive duration, `done` on a state that cannot complete, an invoke trigger naming no invoke of the source | |
| MQ9009 | error | A cycle of unguarded eventless (`always`) transitions that would never end | |
| MQ9010 | error | A choice state whose transitions are not all `always`, or whose last one is guarded (no default) | |
| MQ9011 | error | A history state outside a compound parent, or a default target outside its parent | |
| MQ9012 | error | A final state with outgoing transitions or invokes | |
| MQ9013 | warning | An event, guard, action or invoke that nothing uses | **Remove** it |
| MQ9014 | error | A reference to a state, event, guard, action or invoke of another process | |
| MQ9015 | error | A sub-process invoke cycle, a process invoke without a process, or a human task without actors | |
| MQ9016 | warning | A member of a process diagram that is not a state of that process | **Remove the member** |
| MQ9017 | warning | A parallel state with one region | |
| MQ9018 | warning | A `done` transition whose source can never reach a final state, so it never fires | |
| MQ9019 | error | A process operation (Sync enum, set lifecycle, set initial, refresh a scenario) was refused: it names the wrong element, would remove an enum member still in use, cannot replay the scenario to its end, or shares a batch with a change to the same process, enum or scenario | |
| MQ9020 | error | A library holds what only a running process has (states, an initial state, transitions, context, events, a subject, a bound attribute, an action that raises events, sets data or calls an operation, or a guard with a condition), or a process that is not a library has no states or lists gates of its own | Move the item, or change `use` |
| MQ9021 | error | A transition sets both `gate` and `gatePolicy`, or its `gatePolicy` names a gate that no library holds | Keep one, or point at a library's gate |
| MQ9022 | error | A process invoke or a scenario names a library, which has no states to run | Name a running process |
| MQ9024 | information, off | An event that some move uses, that no action of the process raises and that no operation fires. Off until `validation.rules` gives it a severity, since many events come from people, not commands | Fire it from an operation |
| MQ9025 | error | A call or service step that can't be read: an input names a member that isn't an input of the called operation, names one member twice, or names a member a call can't give: a file member, a collection member, a record key of an entity with a composite key or no key, or a member with no type the expression language has values of (binary, float or a value object, for example); or `operation` sits on an invoke that isn't a service step | Remove the input, or the invoke's `operation` |
| MQ9026 | warning | A call leaves a required input without a default ungiven. Inputs a call can't give are left out of this: file and collection inputs, record keys of entities with a composite key or no key, and inputs with no type the expression language has values of | Add the input in the Calls dialog |
| MQ9101 | error | A gate, or a named signature, needs more signatures than its signers can give; or an approval needs more different people than its signatures' signers can give, without **One person may give several signatures** | |
| MQ9102 | error | A gate's required actors are not all among its signers, counting the members of a signer | **Add to signers** |
| MQ9103 | error | A gate on a transition whose trigger is not an event, or two gates on one source and event | |
| MQ9104 | error | A gate without meanings | |
| MQ9105 | warning | A gate signer the event does not allow to raise it (a member of one of the event's actors is allowed, and an actor taken from the object is not checked) | **Add the signer to the event's actors** |
| MQ9106 | info | An actor nothing uses: no process names it, it has no used member, it is not a member of a used actor, no actor taken from the object names it, and no participant names it | |
| MQ9201 | error | A lifecycle and its subject that do not name each other: no subject, a subject whose lifecycle is another process, or an entity whose lifecycle is an orchestration or another entity's lifecycle | **Set lifecycle on the subject**, or **Make it this entity's lifecycle** |
| MQ9202 | error | A bound attribute that is not a single-valued attribute of the subject typed by an enum, a reference type or a plain status, one set on an orchestration, or one attribute bound by two lifecycles that both list the entity or the stereotype | |
| MQ9203 | error | Enum drift: the bound enum's members differ from the lifecycle's root-level states (missing, extra or out of order) | **Sync enum** |
| MQ9204 | warning | The bound enum is used elsewhere too, so syncing it changes those uses | |
| MQ9205 | warning | The bound attribute's default is not the lifecycle's initial root-level state | **Set default to** that state |
| MQ9206 | error | State codes clash: two states share a code, codes mix strings and whole numbers, a history or choice state has a code, or, under a binding, the codes do not form a map | |
| MQ9207 | error | A state code does not fit its binding: not its enum member's key, value or name, not a live code of the reference type, or not valid for the plain status attribute | |
| MQ9208 | warning | Values the bound attribute can hold that no state's code covers | |
| MQ9209 | warning | The deprecated one-subject form (`subject` and `boundAttribute` on the process); list it in `subjects`. Can be turned off | **Use subjects** |
| MQ9210 | warning | Under a reference-type or plain binding, states a configuration rests in have no code; one finding per binding names them | **Sync codes** |
| MQ9211 | error | A subject entry names a stereotype that does not apply to entities, so no entity can carry it | |
| MQ9301 | error | A scenario step accepted while it expects a refusal, or refused while it expects to be accepted; a refusal by actor names the participant and the list of actors the moves the event can make then accept, none of which the participant can be | |
| MQ9302 | error | The active states after a step differ from what the step expects | **Update expectations from replay** |
| MQ9303 | error | The context attributes a step changed differ from what the step expects | **Update expectations from replay** |
| MQ9304 | error | Whether the process is final after the last step differs from the scenario's outcome | **Update expectations from replay** |
| MQ9305 | error | A step whose fields do not fit: an unknown event, a time step without a duration, an invoke that is not pending, a payload value of the wrong type. With participants: a holding that is not a role, group or organization; a `within` or `object` that is not one of the scenario's objects; a participant's actor that is a role, group, organization or actor from the object; a step's participant that is not the scenario's; a step's actor its participant does not satisfy; an object's owner beside an owner field. With object states: an object's `states` that name a state of a lifecycle that cannot govern it, two states of one lifecycle that cannot be active together, the state of the process the scenario runs on its subject, or a state that disagrees with the bound value the object gives. With freezing: `attributes` beside a verb other than `read`, or `frozen` on a link of an object other than the subject | |
| MQ9306 | warning | A guard without an expression is evaluated and the step has no assumption for it, so the replay stops there | |
| MQ9307 | error | The values a step changed on the object differ from its `expect.values`, keyed by attribute name | **Update expectations from replay** |
| MQ8101 | error | A trigger point's shape is wrong: no timing on an action, or a timing beside another type; severity beside a type other than check; a condition on an action or a replace; sets on a check; outside on a point with no team code; a with-change action with sets on `delete` that no replace covers; or trigger points on an orchestration or a library | **Remove the key** |
| MQ8102 | error | A trigger point's place does not fit: states or into-states that are not its lifecycle's, moves that are not its transitions, a place beside a verb it does not suit, or types, attributes, links or set attributes that not every type it covers holds | **Remove the entry** |
| MQ8103 | error | A replace on a verb that does not allow one: only `delete`, `disconnect`, `copy` and `revise` do | **Make it an action** |
| MQ8104 | error | Two replaces can apply to one verb on one type. States and conditions are not weighed | Narrow one with its types |
| MQ8105 | error | An after-commit action with sets | **Make it a with-change action** |
| MQ8106 | warning | A with-change action that reaches outside systems: a rollback cannot undo the call | **Make it after commit** |
| MQ8107 | warning | A trigger point that can never run, such as a move verb that no event or transition names | **Remove it** |
| MQ8201 | error | An approval's shape is wrong: a gate with named signatures that also has its own signers, count, required actors or repeat setting, or **One person may give several signatures** on a gate without them | Remove the key |
| MQ8202 | error | A named signature's **Not by** or **Needed when** does not fit: a move that is not its lifecycle's, a move in a gate policy, a verb its lifecycle's runs cannot see, or a condition on a gate policy's signature | Remove the entry or key |
| MQ8203 | error | An approval's stages are not in round order: a stage's **Round** is lower than the one before it | Reorder the stages |
| MQ8204 | error | A signature's reminder or escalation is malformed: **Escalate to** without **Escalate after**, or the reverse, or a duration that is not a positive ISO 8601 duration | Add or remove the key, or fix the duration |
| MQ8205 | warning | A signature's **Escalate after** is not longer than its **Remind after**, so the reminder never comes first | Lengthen the escalation |
| MQ8301 | error | A revision level's shape or values are wrong: neither or both of format and values, an option beside a format it doesn't suit, two levels with one name, a level without **Starts empty** below one with it, a first that is not a value, a list value that is empty, repeated or holds the separator, or a block whose type and bases name no levels | Fix the level |
| MQ8303 | error | A block writes revisions that can't be read back: an empty separator between two levels that are not one letters and one numbers level, or a separator that holds a letter or a digit | Give a separator, such as a dot |
| MQ8305 | error | **Held in** does not fit: not a `string` or `text`, derived or multi-valued, not held by the type, a lifecycle's state attribute, named in the block's attributes, or a default that is not a value of the sequence | Hold it in another attribute, or remove the key |
| MQ8306 | error | A move's **Next revision** names a level a governed type with revisions lacks, its lifecycle governs no type with revisions, or it stands on an orchestration or a library | Name a level every governed type has, or remove it |
| MQ8308 | error | A block duplicates links through an end whose other end, the type's own, has a maximum of 1 | Use Move or Stay |
| MQ8312 | error | A block's entry can't stand: two entries for one lifecycle, attribute or end, a lifecycle that doesn't govern the type, a state that isn't a plain state of it, an attribute the type doesn't hold, a derived one or a state attribute, reset or clear on a key attribute, or an end the type doesn't reach | Remove the entry |
| MQ9312 | error | The subject's revision after a step differs from the step's **Expect revision** | **Update expectations from replay** |
| MQ9311 | error | The signatures counted after a step differ from the step's expected **Signatures**, or the notices due at a step differ from its expected **Notices** | **Update expectations from replay** |
| MQ9310 | error | A step's check warnings or trigger points differ from what it expects | **Update expectations from replay** |
| MQ9309 | warning | A step is refused as frozen because an earlier step froze the subject or the link (an event that names `freeze`, or a `freeze` step), and it does not expect that refusal. Names the freezing step | **Update expectations from replay** |
| MQ9308 | error | A refused step's `refusal` or `refusedBy` differs from the replay's: the first check that fails names both | **Update expectations from replay** |
| MQ9401 | warning | Imported configuration with no place in the model, kept as opaque data and written back on export | |
| MQ9402 | warning | An inline function in an imported configuration became a named stub (its text kept in the description, never run) | |
| MQ9403 | error | The import input is not a statechart configuration the importer accepts | |
| MQ9404 | warning | A feature mapped approximately or dropped on import or export | |
| MQ9405 | error | An id carried in the configuration belongs to another kind or another process, or is used twice; the node got a new id | |
| MQ9406 | info | Export wrote model data with no equivalent in the format into `meta.maquettiste`, so an import restores it | |
| MQ9501 | error | A guard or action expression does not parse | |
| MQ9502 | error | An expression threw during a replay or a simulation | |
| MQ9503 | error | An expression exceeded the sandbox's deadline (50 ms, none when `limits.scriptTimeoutMs` is 0) or statement limit (100,000) | |
| MQ9504 | warning | A guard returned something other than true or false (counted as false) | |
| MQ9505 | warning | An action returned an attribute the context does not declare, or a value of the wrong type (ignored) | |
| MQ9506 | warning | Two guarded transitions of one source and trigger were enabled at once; the first in priority order was taken | |
| MQ9507 | error | One input ran more than 1,000 microsteps (an eventless loop, or events that keep raising each other) | |
| MQ9601 | error | A `memberOf` entry that is not a role, group or organization, is an actor taken from the object, names the actor itself, or is listed twice | **Remove the entry** |
| MQ9602 | error | Memberships form a cycle; the message names it | |
| MQ9603 | error | An actor taken from the object with no form or more than one; `within` without `membersOf`; `membersOf` naming something other than a plain role, group or organization; `memberOf` on such an actor; or an Automatic actor taken from the object | |
| MQ9604 | error | An actor taken from the object used where it can't be worked out: in a process with no subjects, or with a path that does not resolve on every subject, or that ends at a many-valued attribute, a value object or a to-many end. Reported at the use | |
| MQ9605 | error | Two or more Automatic actors | **Change the type** |
| MQ9606 | error | A subject's owner that is not a single-valued attribute or to-one end of its entity, or, on a stereotype entry, not one of the stereotype's own attributes | **Clear the owner** |

| MQ9801 | error | A set's attribute is not one every subject of the process holds under one id: an unknown id, another entity's attribute, a to-one end, a collection or a value object's member; or the process has no subjects; or a context attribute named `subject` hides the object | **Remove the set** |
| MQ9802 | error | A set's attribute is derived, or holds a lifecycle's state | **Remove the set** |
| MQ9803 | error | One action sets one attribute twice | **Remove the second set** |
| MQ9901 | error | A rights entry that is both an inline right and a use, or neither (an inline right needs a name, an access and a verb); a use that names something other than a named right; or `rights` or `rightsDefault` on an orchestration or a library | **Remove the entry** |
| MQ9902 | error | A right's states name something that is not a state of its lifecycle: another process's state, a history state or a choice state | **Remove the state** |
| MQ9903 | error | A right's links are not ends every subject holds, or stand beside a verb that cannot act on a link (only `connect`, `disconnect`, `read`, `modify`, `freeze` and `thaw` can). Also attributes that not every subject holds, attributes beside a verb other than `read` and `modify`, or attributes beside links. For a named right, reported at the use | **Remove the entry** |
| MQ9904 | warning | An allow right in a lifecycle that allows by default: it cannot change any answer | **Remove the right** |
| MQ9905 | warning | Under a default of Denied, an event or human task no one can ever do: no actors, no gate signers and no allow right that names its verb; or an event with no verb, actors or signers | **Add an allow right** |
| MQ9906 | warning | An Except entry that the same right's Who also names, so the right never applies to it | **Remove it from Except** |
| MQ9701 | error | A `verb` that is neither a built-in verb nor one of the project's own. Reported at the event, transition or operation | **Add the verb**, or **Clear the verb** |
| MQ9702 | error | An own verb whose key is a built-in verb's, or two own verbs with one key | **Use the built-in verb** |
| MQ9703 | error | The hidden list names a key that is not a built-in verb | **Remove the entry** |
| MQ9704 | warning | A hidden built-in verb is named. Reported at the use | **Show the verb again** |
| MQ9705 | error | A transition with an event names a verb of its own; it takes its event's verb | **Move the verb to the event**, or clear it |
| MQ9706 | warning | An own verb's key equals a built-in key once hyphens are dropped, such as `setstate` beside `set-state` | **Use the built-in verb** |
| MQ9707 | error | A save changes the key of an own verb that is in use. Use `rename-verb` | |

`GET /api/validation/rules` returns the full descriptions. The MCP tool `list_validation_rules` returns a summary by
family, and full entries by family, id or text, in pages.

### Generating code from processes

The engine runs no process in your application and creates no table for one: what a process becomes is what the packs
write. Three scopes serve processes: `each process`, `each actor` and `each scenario`, one file each (a filter takes tags,
stereotypes, categories and packages). The example packs use them as follows; the pack READMEs have every detail.

**The C# example pack (`csharp-dapper`)** writes, for each process, under `Processes/<Process>/`:

| Files | What they hold | Who changes them |
| --- | --- | --- |
| `<P>States.cs` | A constant per state path; for a lifecycle, the mapping from the active states to the bound enum (`To<Entity>Status` per enum binding when several subjects bind one). When states have codes: a constant per code, and, when the codes form a map, `ToCode`, `FromCode` and `Moves` (see the pack's README) | Generated, overwritten on every run |
| `<P>Definition.cs` | The chart as static data: states, transitions in priority order, timers, gates and their meanings | Generated |
| `<P>Contracts.cs` | The context record, one command per event (the typed payload and an envelope with the instance, actor, signer, meaning and reason), the start, invoke-result and timers-due commands, the transition record and one audit record per gate | Generated |
| `<P>Handlers.g.cs` and `<P>Handlers.cs` | The guards and actions: the generated half implements the expressions it can translate and declares the others; the companion holds the code for those | A pair: the companion is written once, then it is the team's |
| `<P>Services.g.cs` and `<P>Services.cs` | An interface per service task and a hook per human task; the companion implements them | A pair |
| `<P>Machine.g.cs` and `<P>Machine.cs` | A typed facade: start, restore, one method per event; the companion adds the team's own queries | A pair |
| `<P>Store.g.cs` and `<P>Store.cs` | The store interface (load and save the instance's snapshot over the version it loaded, append history and audit records); the companion starts as an in-memory store and is adapted to the entities the project mapped | A pair |
| `Endpoints/<P>Endpoints.cs` | One `POST` endpoint per event, each with a user-code region where the request and the response can be reshaped | Regions: the code inside a region survives regeneration; written only when `endpointsFolder` is set; keep that folder in version control (see the regions note in "Which files to commit") |

and, once for the model when it has a process:

| Files | What they hold |
| --- | --- |
| `Dispatch/Dispatch.g.cs` and `Dispatch/Pipeline.cs` | The dispatcher that sends every command through the behaviours to its handler; the companion orders the behaviours and holds the policy hooks (which actors a caller may act as, the transaction) |
| `Dispatch/HandlerRegistry.g.cs` | The typed list of handlers, with a registration method for a dependency-injection container; no reflection |
| `Dispatch/Behaviours.g.cs` | Validation of the payload, authorization by actor, logging (attributes marked sensitive left out), the transaction and the hand-off of transition and audit records to an outbox |
| `Runtime/Statechart.g.cs` and `Runtime/ProcessHost.cs` | The generated interpreter, with the engine's semantics; the companion holds the clock, the timer scheduler and the invoke host, in memory to start with |
| `Processes/Actors.cs` | A constant per actor with its type, and the actors each event allows |

A companion is created once and never overwritten: a guard, action or service that the model adds fails the build until
its companion code is written, which is how the pack tells you what to implement. Keep companions in an output root
you commit (the pack's `partialFolder`).

**Scenario tests.** With `testsFolder` set, each scenario becomes one test (`<P>/<Scenario>Tests.cs`). It starts the
instance with the scenario's start context on a manual clock at the scenario's start instant, sends every step through the
dispatcher to the generated interpreter, and asserts after each step that it was accepted, or refused with the reason the
engine gives, the outcomes of the gate audit records the step wrote, the active states and the context attributes it
changed, and after the last step whether the process is final. The tests call your real guards and services, not the
scenario's assumptions, so a handler that disagrees with a scenario fails its test. Fix the model or the handler, never
the test. The test project supplies a small `ScenarioHost` that wires the stores it chose.

**Expressions.** Guards and actions are JavaScript expressions for the engine's sandbox. The C# pack translates a subset:
literals, `context.x`, `event.payload.x`, `event.name` and `event.actor`, comparisons, `&&`, `||`, `!`, arithmetic, `? :`,
and an action's object of context updates. Anything else (a function call, `Math`, a division of integers, arithmetic on a
value that may be null, a comparison across kinds) becomes a stub in the handlers companion with the expression as a
comment, because C# would compute it otherwise. Preview the handlers unit to see which guards became stubs;
packs/csharp-dapper/README.md lists the subset exactly. A guard written in the expression language (its `condition`)
is rendered from its typed tree instead, by the pack's `expr_cs`.

**Tables.** The `sql-ddl` pack writes no table for processes unless its parameter `processTables` is `true`: then
`<db>/processes/<process>.sql` holds an instances, a history and an audit table per process (no audit table without
gates). These scripts are outside `schema.sql` and the migrations. A project that wants the tables in its model models
entities for them, maps them to a database and adapts the store companion, as the gate 3 fixture does.

**Documentation.** The `process-docs` pack writes Markdown to an output root (usually one you commit): a page per process (the description, a
state diagram in diagram text, and tables of states, transitions, gates with their audit record, events, context,
guards, actions and invokes), a page per actor (a persona's goals among them), a walk-through page per scenario and an
index. Copy `packs/process-docs` into `.maquettiste/templates/`, set `packs.process-docs.output` (for example `docs`) and
allow that root; packs/process-docs/README.md shows the settings.

**TypeScript.** The sample pack `samples/typescript-pack` mirrors the C# units with the same ids: `*.gen.ts` modules with
companions, the typed registry map, behaviours as composed functions, the interpreter module, endpoints with regions, and
one `node:test` file per scenario.

**Running the tests.** Build and test the generated code with its companions as any other project:
`dotnet build <solution> -warnaserror` then `dotnet test <solution>` (tests/fixtures/models/processes/README.md walks
through the gate 3 fixture's solution); for TypeScript, `npx tsc --noEmit` then `node --test` on the generated tests
(samples/typescript-pack/README.md). `maquettiste process verify` replays the same scenarios in the engine, without
generated code, and is the faster check while you model.

## Operations

An **operation** is one command over the model: what it acts on, whether it reads or changes data, its input, the ways
it ends, its errors and the process events it fires. The shape names no protocol, so a pack maps it to HTTP, messages, a
command line or a job, in its own language. Maquettiste implies no operation: an entity has only the operations you
model. Each operation is one file of kind `operation` under `.maquettiste/model/operations/`, in a folder named after
its subject's file when it has a subject (`operations/invoice/send.json` for `send` on Invoice); changing the subject
moves the file. The editor lists operations in an **Operations** folder under their domain (an operation without a
`package` sits in its subject's) and opens one with its General fields, where the subject, level and effect are shown
read-only, with the operation's **Verb** beside them, and the JSON tab, which edits the rest.

### The file shape

```json
{
  "kind": "operation",
  "id": "01K8QPN0000000000000000001",
  "name": "send",
  "subject": "01K8QPN0000000000000000010",
  "effect": "change",
  "input": [
    { "id": "01K8QPN0000000000000000002", "name": "recipient", "type": "string", "length": 254, "required": true }
  ],
  "outcomes": [
    { "id": "01K8QPN0000000000000000003", "name": "applied", "returns": { "entity": "01K8QPN0000000000000000010" } },
    {
      "id": "01K8QPN0000000000000000004",
      "name": "waiting",
      "completes": "later",
      "returns": { "members": [{ "id": "01K8QPN0000000000000000005", "name": "trackingId", "type": "string" }] }
    }
  ],
  "errors": [
    { "id": "01K8QPN0000000000000000006", "name": "already_sent" },
    { "id": "01K8QPN0000000000000000007", "name": "missing_recipient", "input": "01K8QPN0000000000000000002" }
  ],
  "fires": ["01K8QPN0000000000000000020"]
}
```

- `subject`: the entity the operation acts on (Invoice here), optional and not owning. Deleting the entity is refused
  while an operation names it, and both delete resolutions clear `subject`. An operation's name is unique among the
  operations of its subject, so `archive` on Invoice and `archive` on Customer never meet; without a subject, it is
  unique among the subject-less operations of its package.
- `level`: `record` (the default) acts on one record of the subject and takes that record's key implicitly, so `input`
  holds only the rest; `collection` acts on the whole set (a search, a create, a bulk change). It means something only
  with a subject (MQ3023).
- `effect`: required, `read` or `change`, whether or not the operation takes input.
- `verb`: optional, the key of a built-in or own verb: what the operation does (see [Verbs](#verbs)). Nothing ties it to `effect`.
- `input`: the input members, in file order. A member is exactly one of three forms (MQ3024): a typed value, `type`,
  which takes what an attribute's `type` takes (a built-in keyword, an enum, a value object, a custom scalar type or a
  reference type), with `length`, `precision`, `scale`, `default` and `validation` as an attribute has them; a record
  key, `keyOf`, the id of an entity whose record's key the member holds (with `collection`, a list of keys, such as the
  invoices a bulk change applies to); or a file, `file: true`, bytes with a name and a media type, where `mediaTypes`
  lists the accepted ones (empty accepts any) and `length` caps the size in bytes. Every form takes `required`,
  `collection` and `sensitive`; only a file takes `mediaTypes`, and a record key or a file takes no `default`,
  `precision`, `scale` or `validation` (a record key no `length` either).
- `outcomes` and `defaultOutcome`, `errors`, `redefines`, `excludes`, `fires` and `requires`: below.
- `guards`: what must hold before the operation runs, each a `condition` in the [expression language](#expressions)
  and the `error` it reports (an own error's id or an inherited one's keyed id), checked in order; the first that does
  not hold reports its error, and only true passes. A guard reads the input members by name and, at record level, the
  subject (`subject.status = InvoiceStatus.Draft`, `subject.customer.customerSince is not null` through a to-one
  navigation); `now()` is the clock. MQ3111 reports an `error` the operation does not have, or a subject read without
  a record subject. The engine runs no operation: templates read `operation.guards` and packs render them.
- `description`, `rationale`, `decision`, `status`, `stereotypes`, `tags`, `category` and `properties` annotate the
  operation, each member, outcome and error, like any other part of the model. Their display names and descriptions
  translate; the entries live in the shard of the operation file's own package, else the root.

In a batch, an operation is found by its name, by its package path and name, or by its subject's name and its own
(`@operation:Invoice.send`, `@operation:Billing.Invoice.send`); a member, outcome or error adds its name to the
operation's form (`@operation-member:Invoice.send.recipient`, `@outcome:Invoice.send.waiting`). Saving an operation
never records a migration fact: no database holds one.

### Outcomes and returns

An operation ends in one of its **outcomes**, at least one. `completes` is `now` (the default: the work is done when
the outcome is reported) or `later` (accepted, and the work goes on). `defaultOutcome` names one of the operation's own
outcomes (MQ3028); without it, the first is the default. An outcome's `returns` says what comes back, and an outcome
without one returns nothing. A `returns` is exactly one of (MQ3025):

- `members`: an inline shape, at least one member, written as input members are, except that a member of a returns
  takes no `default` (MQ3024);
- `entity`: records of an entity, its attributes as the shape;
- `file: true`: a download (streaming is a file too), with `mediaTypes` listing what it may be, the first the usual one.

`list: true` makes `members` or `entity` a list (the invoices a search finds, rather than one); a file is never a list.
A list may be paged: `paging` is `page` (by page number) or `cursor` (by an opaque cursor the previous page returned),
always with `maxPageSize`, the largest page a caller may ask for. The paging inputs (a page or a cursor, and a page
size) follow from `paging`; they are never declared as input members.

```json
{ "id": "01K8QPN0000000000000000030", "name": "found",
  "returns": { "entity": "01K8QPN0000000000000000010", "list": true, "paging": "cursor", "maxPageSize": 100 } }
```

### Errors

Each error has a `name` (an identifier), an optional `code`, the stable text clients see (the name when it has none),
and an optional `input`, the input member of the same operation that the error points at (MQ3027), such as
`missing_recipient` pointing at `recipient`. Its display name and description are the texts a client shows, and they
translate. Two errors of one operation may not share a name or a code (MQ3026), the name counting as the code of an
error that has none.

### Errors shared from stereotypes

Errors that many operations report (not found, a stale version) are stated once, on a stereotype, and every operation
that carries the stereotype inherits them. A stereotype's `errors` take the same shape as an operation's, without
`input` (MQ3027), and the stereotype applies to operations (MQ3029):

```json
{
  "kind": "stereotype",
  "id": "01K8QPN0000000000000000040",
  "key": "common-errors",
  "name": "CommonErrors",
  "appliesTo": ["operation"],
  "errors": [
    { "id": "01K8QPN0000000000000000041", "name": "not_found" },
    { "id": "01K8QPN0000000000000000042", "name": "stale_version" }
  ]
}
```

An operation that lists `common-errors` in `stereotypes`, or receives it from its package's `defaultStereotypes`,
reports its own errors and then the inherited ones, each with the id `<operation id>.<error id>` (the keyed id a
property that names the error writes). Changing a shared error's code edits the stereotype file alone, and every
operation that inherits it follows. An operation adjusts what it inherits with two lists:

- `excludes`: ids of stereotype errors it does not inherit;
- `redefines`: entries that name a stereotype error in `member` and state only what changes for this operation: its
  `input` (one of the operation's input members), `displayName` or `description`. A redefined text shows in every
  locale; an inherited text that is not redefined takes the stereotype error's translations. `name` and `code` are not
  redefinable, so a shared code stays shared: for another code, exclude the error and declare an own one.

```json
"stereotypes": ["common-errors"],
"excludes": ["01K8QPN0000000000000000042"],
"redefines": [{ "member": "01K8QPN0000000000000000041", "description": "No invoice has this id." }]
```

An entry that names no inherited error, a second entry for one error, an entry that states nothing, and an error both
excluded and redefined are MQ2027 (`redefines`) and MQ2028 (`excludes`). Own and inherited errors together keep names
and codes unique (MQ3026). Removing an error from the stereotype removes the entries that name it; deleting the
stereotype is refused while operations carry it, and `remove-references` clears those entries with the `stereotypes`
entry. The resolved error says where it comes from (`member_origin`: the stereotype, the error's id and the facets the
operation redefines), and the stereotype lists its errors too (`model.stereotypes[...].errors`), so a pack can write one
set of constants per stereotype.

### Fires and requires

`fires` lists the ids of the process events the operation fires, of any process (`sent` in the Invoice lifecycle, say).
A `read` operation that fires an event is warning MQ3030, since an event changes state. The resolved event lists the
operations that fire it (`fired_by`).

**What `fires` means.** When the operation's work is done, your system sends each listed event to a process instance.
When the operation acts on one record and the event belongs to that record's lifecycle, the instance is the record's own.
The model leaves these to your system:

- on which outcome the event is sent, or whether a failure sends none;
- the order, when several events are listed;
- whether the event goes before or after the data change, and in which transaction;
- retries;
- which instance gets the event when the subjects don't line up, or for an orchestration.

An operation with no subject may fire any event (a nightly job). Several operations may fire one event, and one operation
may fire events of several processes. Two checks help. MQ3032 warns when the operation and the process are about different
objects. MQ3044 warns when an event's payload is not covered by the operation's input: by name, a required payload
attribute needs an input member of the same name and type. Turn either off in `validation.rules` if your handler works it
out another way.

### Operations and processes: what the model says, and what it leaves to you

Operations and processes join in three places: an operation's `fires`, an action's `call` and a service step's
`operation`. The model states what is below. It gives nothing else a runtime meaning.

| Capability | Where it is written | What it means | What reads it | Left to your system |
| --- | --- | --- | --- | --- |
| An operation fires events | The operation's `fires` | Its work, when done, sends these events | Checks MQ3030, MQ3032 and MQ3044; the Fires list in the editor; `operation.fires` and the resolved model | Which outcome, the order, the timing, the transaction, retries, and the instance when the subjects don't line up |
| An event knows what fires it | Worked out from `fires` | The operations that list the event | The Fired by column and line in the editor; `event.fired_by` and the resolved model; check MQ9024 | Nothing more |
| Subjects line up | Worked out | The operation's subject is one the process governs, or a base of one | Check MQ3032 | How to route the event when they don't |
| Payload is supplied | Worked out, by name and type | Each required payload attribute has an input of the same name and type | Check MQ3044 | Filling attributes the handler works out itself, such as today's date |
| Every used event has a command | Worked out | A check you may turn on: every event that a move uses is fired by some operation or raised by an action | Check MQ9024, off until `validation.rules` gives it a severity | Turning it on |
| An action calls an operation | The action's `call.operation` | When the action runs, your system asks for the operation to run | Checks MQ3032, MQ9020 and MQ9025; the simulator's trace; the Calls column in the editor; `action.call` and the resolved model | When the call happens, whether the move waits, retries, and what each outcome or error means for the process |
| Input values for a call | The action's `call.inputs` | Each listed input is set to its value, worked out when the action starts | Checks MQ3102, MQ3103, MQ9025 and MQ9026; the trace; the Calls dialog in the editor | Inputs not listed, and inputs a call can't give (file and collection inputs, for example) |
| A service step names its operation | The invoke's `operation` | The step's work is done by running that operation | Checks MQ3032 and MQ9025; the Operation column and the simulation panel in the editor; `invoke.operation` and the resolved model | The inputs, how the outcomes and errors map to the step's moves, and timeouts |
| An operation knows its callers | Worked out | The actions that call it and the service steps that name it | The References tab in the editor; `operation.called_by` and `operation.invoked_by` and the resolved model | Nothing more |
| Process docs show the links | The `process-docs` pack | Fired by on events and moves; Calls on actions; Operation on steps | The pack | Your own pack decides its own output |

A loop is not a model error. An action on the `Issue` move may call an operation that fires `Issue`. The model allows it,
and the simulator does not follow it, since a call runs nothing.

`requires` lists ids of any element or sub-element that stands for what the operation requires: an actor, a row of a
reference type that holds permission codes, or whatever the project uses. The engine gives the list no meaning; packs
and scripts read it. It may not name the operation itself, one of its own members, outcomes or errors, a diagram or a
migration fact (MQ3031).

### The rules for operations

Every rule below has a row in **Settings › Validation**, where its severity can be changed, and runs on every save and
every `validate`. Names are identifiers (MQ3018) and unique where the file shape says (MQ3001).

| Rule | Severity | What it reports |
| --- | --- | --- |
| MQ3023 | warning | An operation sets `level` `collection` without a subject; the level is ignored |
| MQ3024 | error | A member is not exactly one of a typed value (`type`), a record key (`keyOf`) or a file (`file`); `mediaTypes` sits on a member that is not a file; a record key or a file sets `default`, `precision`, `scale` or `validation`, or a record key sets `length`; or a member of a returns sets `default` |
| MQ3025 | error | An outcome's `returns` is not exactly one of `members`, `entity` or `file`; `mediaTypes` sits beside no `file`; `list` sits beside `file`; `paging` is set without `list`; or `paging` and `maxPageSize` are not set together |
| MQ3026 | error | Two errors of an operation, own and inherited counted, share a name or a code (the code, else the name), or two of its stereotypes give it an error of one id |
| MQ3027 | error | An error's `input`, or a redefinition's `input`, is not an input member of the operation that holds it; a stereotype's error has none |
| MQ3028 | error | `defaultOutcome` names an outcome of another operation |
| MQ3029 | error | A stereotype declares `errors` but does not apply to operations |
| MQ3030 | warning | A `read` operation fires a process event; an event changes state |
| MQ3031 | error | `requires` names the operation itself, one of its own sub-elements, a diagram or a migration fact |
| MQ3032 | warning | An operation and a process it is linked to are about different objects: the operation's subject is neither governed by the process nor a base of an entity it governs. Reported on `fires`, and on a call or a service step when the operation is record-level. Not reported when either side has no subject |
| MQ3044 | warning | An operation fires an event whose payload its input can't supply: a required payload attribute without a default has no input member of the same name, or a member of that name has another type or form |

### Generating code from operations

The engine runs no operation in your application: what an operation becomes is what the packs write. The scope `each
operation` renders one unit per operation, the template variable being `operation`, with its `subject` (the entity, or
null), `level` (null without a subject), `effect`, `input`, `outcomes` (each with `is_default`, `completes` and
`returns`, whose `members`, `entity`, `is_file`, `media_types`, `is_list`, `paging` and `max_page_size` say what comes
back), `default_outcome`, `errors` (own then inherited, each with `code`, the `input` member it points at and
`member_origin`), `fires` (the events), `requires` (the elements), `called_by` (the actions that call it, each with its process) and
`invoked_by` (the service steps that name it). The process side reads the same links: `action.call` (the operation and
its input values), `invoke.operation` and `event.fired_by` (the operations that fire the event). A member has `type`, `key_of` or `is_file` with
`media_types`, and `required`, `collection`, `default`, `length`, `precision`, `scale`, `sensitive` and `validation`.
`type_of` maps a member: a typed member as an attribute (the `collection` pattern for a collection, `nullable` when not
required), a record key through the type of its entity's key attribute (an entity with a composite key is MQ6006), a
file through the type map's `file` entry (MQ6006 without one, and for a SQL dialect). An
entity lists its operations (`entity.operations`). A filter takes tags, stereotypes, categories and packages (an
operation's package is its file's, else its subject's) and refuses `database` and `abstract`. The same records are in
MCP `get_resolved_model` and `maquettiste model export --resolved` under the scope `operations`.

**The C# example pack (`csharp-dapper`)** has the unit `operation-contracts`, which writes, for each operation,
`Operations/<package folder>/<Op>.g.cs`, where `<Op>` is the operation's Pascal name followed by its subject's
(`SendInvoice` for `send` on Invoice), or the Pascal name alone without a subject. The file holds plain types with no
dependency on a web framework: `SendInvoiceRequest`, a record of the input members; a record per outcome that returns
members (`SendInvoiceWaiting`), while an outcome that returns an entity uses its class; `SendInvoiceErrors`, a constant
per error code; `SendInvoiceResult`, with a nested record per outcome (`Applied`, `Waiting`) and `Failed(string Code,
string? Input)`; and `ISendInvoiceHandler`, whose `HandleAsync` takes the subject's key at record level, the request,
the paging inputs of a paged list and a cancellation token, and whose summary names the events the operation fires. A
file is a `System.IO.Stream`, and a paged list a record with `Items` and `Next` or `Page`. You implement the handler.
With the pack parameter `endpointsFolder` set, the unit `operation-endpoints` also writes
`<endpointsFolder>/Operations/<package folder>/<Op>Endpoint.g.cs`, one ASP.NET Core minimal API route per operation that
calls the handler: `POST /invoices/{id}/send` for `send`, answering 200 or 204 for an outcome that completes now, 202
for one that completes later, and problem details for an error (422 when it points at an input, 409 otherwise, unless
the error has an integer property `httpStatus`). packs/csharp-dapper/README.md has every detail.

## Expressions

A rule about values (a due date is not before the issue date, a quantity is positive, a code is three capital letters)
is written once, in one small language, and every place where it must hold reads the same text: the CHECK in the
database, the validation a pack generates for the API, a guard in the simulation panel. Each expression is stored as a
tree of ids and printed as text from current names, so renaming an attribute or a column never breaks it. The engine
turns the tree into PostgreSQL and into JavaScript; packs render other languages from the same typed tree. A project
that writes no expression sees no change. The [expressions guide](guides/expressions.md) follows one check of the
billing sample from the model to the DDL and the generated code.

### Writing an expression

Wherever an expression goes, write its text as `{ "text": "issuedOn <= dueOn" }`. A save in the editor (on the
inspector's **JSON** tab, until the inspectors have a text box), `save_element`, `create_element`, `patch_element`,
`apply_batch` and `maquettiste model apply` read the text in the scope of its site and store the tree, here with the
ids of `issuedOn` and `dueOn`:

```json
"condition": {
  "op": "le",
  "args": [{ "path": ["01J92P0V0SNXS6PZ42VDK42HP9"] }, { "path": ["01K9D0E0000000000000000001"] }]
}
```

Text that does not parse refuses the save with MQ3101 at the site's pointer, its message giving the position in the
text, and so does text that names something the site cannot read (MQ3102). A file edited by hand may still hold a
`text` node: it loads and is checked like a tree, with the warning MQ3108 that renames will not follow it. The fix
button **Convert expressions to trees** in Problems, or the batch operation `text-to-trees` (optional `elementIds`),
stores it as a tree. A rule file keeps a declared rule's `expression` as written, text or tree, with no MQ3108: its
paths are member names by design, so no tree is needed. To read an expression as text, preview it (below) or read it
from `get_resolved_model`, where each entity check, derived value, guard and constraint condition is
`{ text, type, nullable, tree }`; a table check's text is read with a preview.

**The text form** reads like SQL:

- Literals: `12`, `12.50` (a decimal), `'text'` (a quote inside is doubled), `true`, `false`, `null`,
  `date '2026-01-31'`, `time '09:30'`, `datetime '2026-01-31T09:30'`, `datetimeoffset '2026-01-31T09:30Z'`,
  `uuid '…'` and `double '1.5'`.
- Names: what the site reads (the table below), by their current names. A member of a value object is `total.amount`,
  a to-one navigation at an operation guard `subject.customer.customerSince`, and a column whose name is not an
  identifier is double-quoted. An enum member is `InvoiceStatus.Paid`, a reference type's code `PaymentTerm.net30`
  (the type of the [reference data guide](guides/reference-data-and-seeds.md); codes are case-sensitive).
- Operators, the loosest first: `implies` (grouping from the right), `or`, `and`, `not`; the comparisons `=`, `<>` (or
  `!=`), `<`, `<=`, `>`, `>=`, `is null`, `is not null`, `is distinct from` and `is not distinct from`;
  `x between a and b`, `x in (…)` and `x not in (…)`; `||` (joins strings); `+` and `-`; `*` and `/`; unary `-`. And
  `coalesce(a, b, …)` and `case when … then … else … end`.
- `now()` is the clock, a `datetimeoffset`, at guards only. `satisfies PositiveAmount(amount: total.amount)` cites a
  [named constraint](#named-constraints).

The engine prints lower-case keywords, the fewest parentheses and one space around each operator, so the text you get
back differs from the text you wrote in that layout and in a few spellings: `!=` is stored as `ne` and prints as
`<>`, and quotes a name does not need are dropped.

**Types.** `bool`; `int`, 16, 32 or 64 bits wide (from `int16`, `int32` and `int64`); `decimal`; `double`; `string`
(from `string` and `text`); `date`; `time` (compared only); `datetime`; `datetimeoffset`; `uuid` (from `uuid` and
`ulid`, compared for equality only); `json` (read through the `json_` functions only); an enum; a reference type's
code. `float`, `binary`, `duration` and ranges are not in the language (MQ3103), so a check on a `float` column stays
SQL text, and no expression reads a collection (MQ3102). The two sides of a comparison have one type: an `int` widens
to `decimal` or `double`, and `decimal` with `double` is an error. An expression holds at most 512 nodes and nests at
most 64 deep (MQ3113).

### Where expressions go

| Site | Where in the file | What it reads | Mode | `now()` | What stays beside it |
| --- | --- | --- | --- | --- | --- |
| Table and column check | `checks[].condition` of a table file or a stereotype | the table's columns: own, inherited and contributed (on a stereotype, its own columns) | check | no | `expression`, SQL text per dialect |
| Entity check | the entity's `checks`: `name`, `attribute`, `condition`, `message` | the entity's attributes, inherited ones and value object members | check | no | `validation` facets and JavaScript rules |
| Derived value | an attribute's `derived.value` | the entity's other attributes | value | no | `derived.expression`, text for templates |
| Process guard | `guards[].condition` | context attributes; `event.amount` for a payload attribute (so a context attribute named `event` cannot be read, MQ3102) | guard | the simulation's clock | `expression`, JavaScript |
| Right's condition | `condition` of a right in a lifecycle's `rights`, or of a named right | the object as `subject.<attribute>`, to-one paths too, `current_actor()` and `in_state`. Not the context or a payload (MQ3102) | guard | the simulation's clock | `description`, the why |
| Operation guard | the operation's `guards`: `name`, `condition`, `error` | input members; `subject.status` at record level, to-one navigations included | guard | yes | |
| Declared rule condition | `expression` in a rule's `require` | `member` paths of the selected object | guard | no | the other conditions |
| Choice of one part in a copy | `copy.parts[].choose.condition` of an entity | the part's own attributes, inherited ones and value object members (see [What a copy carries over](#the-parts-of-a-record-and-what-a-copy-carries-over)) | guard | no | `state`, `latestBy` |
| Named constraint | the constraint's `condition` | its parameters | the citing site's | the citing site's | |

A site holds its raw form or its tree, exactly one of the two (MQ3107); a process guard may hold neither and stays a
stub. The **mode** says how the site reads the answer: a check passes when the answer is true or unknown, exactly as a
CHECK does; a guard and a rule condition hold only when it is true; a value site yields the value, null included. So
`issuedOn <= dueOn` with `dueOn` null passes as a check and fails as a guard. Whether `dueOn` must be given is the
attribute's `required`, never the expression's concern.

- **Table and column checks.** The engine writes a tree check into the DDL of the database that holds the table, so
  sql-ddl prints it with no template change; on a database that is not PostgreSQL, the DDL leaves it out (MQ4056). A
  column check must read its `column` (MQ3114). A check keeps its identity when a column it reads is renamed: the
  migration renames the column and leaves the check alone.
  A preview's `--values` name the columns the check reads.
- **Entity checks.** `attribute` is the attribute a failure points at (`/issuedOn` in an API error) and must be one
  the condition reads (MQ3114), and `message` is the text a failure reports. A table enforces an entity check only
  through a binding that lists it ([Checks a binding enforces](#checks-a-binding-enforces)). A derived entity inherits
  its base's checks by id. `min`, `max`, `pattern`, `allowedValues` and `rules` stay as they are.
- **Derived values.** `derived.value` has the attribute's type (an `int` result fits a `decimal` attribute). Packs
  compute it in their own code, or in SQL through a binding with `expression_sql`; it never becomes a generated
  column, and `stored` keeps its meaning.
- **Process guards.** See [Guards in the expression language](#guards-in-the-expression-language).
- **Operation guards.** See the `guards` key under [Operations](#operations).
- **Declared rule conditions.** Written as text (`properties.retentionDays >= 3000`) or as a tree whose `member` nodes
  take the path syntax of the other conditions (`{ "member": "properties.retentionDays" }`), typed from the resolved
  record of the selected kind. Lists and objects are not values: `count` and `has` stay for them.

Check sites, value sites and a copy's choice read one row: they take no navigation (MQ3102), no `now()`, no `current_actor()` and no `in_state` (MQ3104),
since a CHECK must not depend on the clock and a derived value must be the same wherever it is computed. An action's set
is a site too: its value reads like a guard, and types like a value site (MQ3103). Paths through to-many
navigations, aggregates and subqueries are not in the language.

### Nulls

Decided once, for every site and both targets:

| Case | Answer |
| --- | --- |
| A path to a missing value, or a member missing from a JSON payload | null: missing and null are one value |
| A comparison, arithmetic, `\|\|` or a function with a null operand | null, except `nonnull_count`, `coalesce` and `json_length` as their rules say |
| `and` | false when either side is false, else null when either is null, else true |
| `or` | true when either side is true, else null when either is null, else false |
| `not`, `implies` | `not null` is null; `a implies b` is `not a or b`, so `null implies true` is true |
| `is null`, `is distinct from` | never null |
| `x in (…)` with `x` null | null; a list holds no null, so `not in` never meets SQL's trap with a null in the list |
| `case` | a branch is taken only when its condition is true; no branch taken and no `else` is null |
| Division by zero | null, in both targets |
| The answer at a check site | true or null passes, false fails, exactly as a CHECK |
| The answer at a guard or a rule condition | only true passes |
| The answer at a value site | the value, null included |
| JSON | the JSON value `null` inside a document is a value (`json_type` says `'null'`); a missing document is null |

### Functions

The list is closed: a new function comes with its signature, its null rule, both of its lowerings and test cases in
one change.

| Function | Takes and gives | A null argument gives |
| --- | --- | --- |
| `trim(s)` | a string, without the spaces (U+0020, nothing else) at both ends | null |
| `length(s)` | the number of characters of a string, in code points | null |
| `matches(s, 'pattern')` | whether a string matches a pattern literal in the portable subset (below) | null when `s` is null |
| `nonnull_count(a, …)` | how many of 1 to 16 values are not null | never null |
| `add_days(d, n)` | a date, a `datetime` or a `datetimeoffset` moved by `n` calendar days (an offset timestamp by `n` × 86,400 seconds) | null |
| `add_months(d, n)` | the same moved by `n` months, kept to the month's last day (31 January plus one month is 28 or 29 February) | null |
| `date_part('part', d)` | `'year'`, `'month'`, `'day'` or `'isodow'` (1 for Monday to 7) of a date or a timestamp, or `'hour'` or `'minute'` of a timestamp, as an `int` | null |
| `date_of(t)` | the date of a `datetime`, or the UTC date of a `datetimeoffset` | null |
| `round(x, n)` | a decimal rounded to `n` digits (a literal, 0 to 18), half away from zero | null |
| `json_type(j)` | `'object'`, `'array'`, `'string'`, `'number'`, `'boolean'` or `'null'` | null |
| `json_length(j)` | the length of a JSON array | null unless an array |

`/` on integers and decimals gives a decimal with 16 digits after the point, rounded as PostgreSQL rounds it; on a
`double` it gives a `double`. Either is null when the divisor is zero.

### Who acts, and another lifecycle's state

Two names read the run rather than a row. They work at process guards, operation guards, sets and a right's condition (MQ3104 anywhere else), since
a check or a derived value must hold however the object moves.

**`current_actor()`** is whoever acts now. In a run it is the step's signer if given, else its participant's identity, else the
participant's name, else the name of the actor the step acts as. An automatic move acts as the system actor when the project has
one. Otherwise it is null. So one guard says "the approver is not the submitter": `subject.submittedBy <> current_actor()`.

- Next to a comparison, `in`, `coalesce` or a `case` branch, or as a set's value, `current_actor()` takes the other side's type. So a team
  that knows people by number or uuid is not blocked. When the identity does not convert, the value is null and the trace notes it.
- Anywhere else it is a string.
- In a right's condition, `current_actor()` is whoever does the verb, so `subject.classification = 'secret' and current_actor() <> subject.ownerLogin` reads
  as written. A right's condition also reads `now()`, as a guard does. See [Rights](#rights).
- `event.actor` in an action's JavaScript is the name of the actor element, not the person.

**`in_state(object, state, …)`** is true when the object is in any of the states named. The object is `subject`, or a to-one
path from it such as `subject.employee`. A state is written by its lifecycle, then its path: `Employment.Employed.Active`.

```text
in_state(subject.employee, Employment.Active, Employment.OnLeave)
not in_state(subject.employee, Employment.Left)
```

- **One lifecycle per call** (MQ3116). For "Active in one lifecycle or Assigned in another", join two calls with `or`.
- **Which lifecycle.** It must be able to govern the object reached: that entity, a base of it or a stereotype it carries is a
  subject of the lifecycle (MQ3116). History and choice states are not states to name (MQ3116). The path must be to-one ends
  that every subject holds under one id (MQ3116). To-many paths are not in the language.
- **The rule for another lifecycle.** What it reads for a linked object, or for the subject in another lifecycle, comes from the
  scenario: see "Object states and expected values". The process's own lifecycle on the subject reads the running chart. That is
  how one parallel region waits for another.
- **A compound state** counts when any state inside it is active.
- **No object** at the end of the path (a link not given) reads null, so the guard fails.
- **In SQL.** There is none, and `preview_expression` gives none. These names appear only where no database check reads them.

`csharp-dapper` leaves a guard that uses either name to a person. The resolved model carries both as nodes, with the
state's codes and the bound attribute when the state is held in a column, so a pack can write
`employee.Status in (…)`, a call to a lifecycle system, or leave it to a person.

### Portable rules

Each rule removes a case where PostgreSQL and JavaScript would answer differently:

- Integers and decimals are exact in both (`0.1 + 0.2 = 0.3`), and integer arithmetic does not overflow. A `double`
  computes as an IEEE double in both. Numbers enter the JavaScript runtime as text, so a decimal keeps its digits; code
  a pack generates must pass them as text too.
- Dates move by functions, never by `+` (MQ3103 suggests `add_days`), and a date meets a timestamp only through
  `date_of`.
- **Times are UTC.** Offset timestamps compute in UTC, a `datetime` compared with a `datetimeoffset` reads as UTC, and
  `date_of`, `date_part` and `add_months` of a `datetimeoffset` work on its UTC date and time. The database session's
  time zone never enters, so "today" at a guard is the UTC date. Other time zones are not in the language.
- Strings compare by code point: PostgreSQL adds `COLLATE "C"` to every string comparison, `=` and `in` included, so a
  column's case-insensitive collation does not change the answer. `length` counts code points, a fixed-length string
  reads without its trailing spaces, and `trim` removes spaces only. `lower`, `upper`, case-insensitive matching and
  collations depend on the locale and are not in the language.
- An `in` list holds literals, enum members and codes, never null (MQ3106). A pattern, a `date_part` part and the
  digits of `round` are literals too.
- A regular expression uses the portable subset: bracket classes and ranges, anchors, quantifiers (greedy or lazy),
  groups and alternation. Back-references, lookaround, POSIX classes and the shorthands `\d`, `\w` and `\s`, whose
  meaning depends on the locale in PostgreSQL, are MQ3105: write `[0-9]` for `\d`. `.` matches a newline, and case
  counts.
- No function fails on a value: dividing by zero is null.

Three differences between the two targets remain:

- A pattern with a repetition inside a repetition, such as `^(a+)+$`, can take a very long time to fail in JavaScript,
  where PostgreSQL stays fast. The engine stops such a match after 250 ms, tried once more, so about half a second at
  most, and the C# example pack matches with .NET's linear-time mode, so generated C# never takes that long. Avoid a
  repeated group inside a repeated group.
- A `double` that overflows is an error in PostgreSQL and infinity in JavaScript.
- A JSON value that is `null` as a whole (not inside a document) reads as SQL null in JavaScript, so `json_type`
  answers null there and `'null'` in PostgreSQL.

### Named constraints

A rule used in several places is a `constraint`, one file per constraint under `.maquettiste/model/constraints/`: a
condition over typed parameters, each typed as an attribute is (`type`), and a `message`.

```json
{
  "kind": "constraint",
  "id": "01K9EXR0000000000000000K01",
  "name": "PositiveAmount",
  "parameters": [ { "id": "01K9EXR0000000000000000K02", "name": "amount", "type": "decimal" } ],
  "condition": { "op": "gt", "args": [{ "path": ["01K9EXR0000000000000000K02"] }, { "value": 0 }] },
  "message": "The amount must be positive."
}
```

Any site cites it with `satisfies`, binding each parameter to an expression of its type: an entity check of Invoice
written `satisfies PositiveAmount(amount: total.amount)` prints as that text, and its CHECK reads `total_amount > 0`,
since the engine puts the constraint's condition in place of the citation when it lowers it. Constraints may cite
constraints, never in a cycle (MQ3109), and a constraint that uses `now()` can be cited at guards only (MQ3104).
Templates list them in `model.constraints`, and `get_resolved_model` has the scope `constraints`.

### Previewing an expression

```sh
maquettiste expression preview Invoice --at /checks/0/condition
# text: issuedOn <= dueOn
# type: bool
# nullable: true
# javascript: (row) => mq.passes(mq.le(mq.date(mq.at(row, "issuedOn")), mq.date(mq.at(row, "dueOn"))))
# postgresql: issued_on <= due_on
maquettiste expression preview Invoice --at /checks/0 --values '{ "issuedOn": "2026-01-31", "dueOn": null }'
# ... and answer: true
maquettiste expression preview --text "dueOn is null or add_days(issuedOn, 90) >= dueOn" --on Invoice --site check
```

The element is an id or a name (MCP and HTTP take an id). `--at` is the pointer of a stored expression, or of the check,
guard or attribute that holds it; it can be left out when the element holds one. `--text` previews text that is not
saved, at `--site`: `check`, `value`, `guard`, or the pointer of one of the element's sites, whose names and mode the
text then takes. `--database` names the database whose binding an entity's expression lowers through. `--values` (a
JSON object, a file, or `-` for standard input) gives the row by member name, the payload under `event` and the
subject under `subject`, and prints the answer in the site's mode; `now()` reads a fixed clock there,
2000-01-01T00:00:00Z. `--format json` prints the same as JSON. The PostgreSQL text is `none` for a guard or a
constraint, which read no table, and for another dialect. The preview reads that element and what its expression
names, never the whole model, and writes nothing; it exits 1 when the expression does not parse or does not type, or
its answer cannot be computed. MCP `preview_expression` and `POST /api/model/expressions/preview` answer the same.

### Expressions in templates

Packs read the typed trees: `entity.checks` (each with `name`, `attribute`, `message`, `condition` and
`is_inherited`), `check.condition` on a table check (whose `check.expression` stays the SQL text),
`attribute.derived.value`, `guard.condition` on a process guard, `operation.guards` (`condition`, `error`) and
`model.constraints`. A condition's nodes have `node`, `op`, `call`, `args`, `value`, `value_text` (the literal's exact
text), `target` (the attribute, column or member a path ends at), `type` (`kind`, and `bits` for an `int`), `nullable`
and `text`; the root also has `javascript`, the lowered function. `expression_sql condition binding` gives the
PostgreSQL text through a binding (`entity.bindings["main"]`), and `expression_runtime` the text of the JavaScript
runtime, for packs that write JavaScript. sql-ddl needs no change. The C# example pack renders conditions with
`expr_cs`, an example renderer to copy and adapt: entities gain `Validate()`, and guards written as trees render from
their condition (packs/csharp-dapper/README.md).

### The rules for expressions (MQ31xx)

Every rule below has a row in **Settings › Validation**, where its severity can be changed. They run where the
element's other rules run: on every save and every `validate`. A declared rule's `expression` is checked with the
rule file's other conditions; when it cannot answer for an object, because it stopped at a limit or threw, the rule
reports one MQ5003 or MQ5002 instead of a finding on every object. MQ3112 is not used.

| Rule | Severity | What it reports |
| --- | --- | --- |
| MQ3101 | error | An expression does not parse, or a node is malformed: an unknown operator or function, a wrong number of operands. A save whose text does not parse is refused |
| MQ3102 | error | A path names what its site cannot read: an unknown id, a member of another entity or table, a navigation at a check or value site, a to-many navigation, a collection, a `member` outside a rule condition, a payload attribute that an event using the guard lacks, a context attribute named `event`, under which a guard's condition reads the payload|
| MQ3103 | error | The types do not fit: operands of different types, ordering or arithmetic on a type without it, a date with a timestamp, `+` on a date, `date_part` of `hour` or `minute` on a date, a site's answer that is not a boolean, a derived value of another type than its attribute, a type the language does not have (`float` among them), an enum member or code against a value of no enum or reference type, a code the column it is compared with cannot store, or a set's value that does not fit its attribute |
| MQ3104 | error | `now()`, `current_actor()` or `in_state` at a check, a value or a rule condition, directly or through a constraint; guards, sets and a right's condition read the clock, and guards, operation guards, sets and a right's condition read the other two |
| MQ3105 | error | A regular expression outside the portable subset |
| MQ3106 | error | An argument that must be a literal is not (a pattern, a `date_part` part, the digits of `round`, an `in` list item), or an `in` list holds null |
| MQ3107 | error | A site holds both its raw form and a tree, or neither; a process guard with neither is a stub and is not reported |
| MQ3108 | warning | A file holds an expression as text, so renames will not follow it; a rule file's text is not reported. Fix button: **Convert expressions to trees** |
| MQ3109 | error | A `satisfies` names no constraint, misses or adds a parameter, binds one to a value of another type, or names a constraint whose condition does not type as a boolean; or constraints cite each other in a cycle |
| MQ3110 | error | A binding lists a check that is neither its entity's nor a base's, or one that reads an attribute the binding does not map to its write table or maps to a fixed-length column or to a column that cannot store a code it names, or the binding has no write table |
| MQ3111 | error | An operation guard's `error` is not an error of the operation, own or inherited, or the guard reads the subject of an operation without a record subject |
| MQ3113 | error | An expression has more than 512 nodes or nests deeper than 64; split it into constraints |
| MQ3114 | warning | A column check does not read its column, or an entity check does not read its `attribute` |
| MQ3115 | warning | An entity check is listed by no binding with a write table, though one of them maps every attribute it reads, so no database enforces it |
| MQ3116 | error | An `in_state` that names states of two lifecycles, a state that is not a state (a history or choice state), or a lifecycle that cannot govern the object reached; or whose path is not a to-one path every subject holds | **Remove the call** |

MQ4056 also reports a check written in the expression language on a database that is not PostgreSQL; the DDL leaves
it out.

## Packages and layering

Every element can belong to a package (a domain): entities and relations as before, and now tables, views, sequences,
routines, database types, SQL objects, queries, databases, mappings, stereotypes, reference types, seeds, actors and
scenarios too. The element's `package` holds the package's id, and a package names its parent in `parent`. A migration
fact is part of its database's history and has no package. Until the editor's forms show the key for every kind, set it
on the inspector's **JSON** tab.

Membership groups elements: the explorers, `model stats --by package`, `model export --package`, `get_model_kinds`,
`get_elements` and a pack unit's `packages` filter follow it, and a table in a domain sees that domain's tags. It never
changes a database: moving a table to another package records no migration fact. Names stay unique as before.

A package can declare layers with `dependsOn`, the packages its elements may reference:

```json
{
  "kind": "package",
  "name": "Catalog",
  "parent": "01J92P0V01KDRN8GX5PGYCNKSX",
  "dependsOn": ["01J92P0V01KDRN8GX5PGYCNKSX"]
}
```

- A package is **checked** when it or a parent declares `dependsOn`, even as `[]`. A model without any `dependsOn`
  behaves exactly as before.
- An element of a checked package may reference the elements of its own package and of its sub-packages, and of every
  package that the `dependsOn` of its package or of a parent lists, with their sub-packages. Parents lend their
  `dependsOn` to the whole subtree.
- A sub-package does not reach its parent by default: in the example, Catalog lists Billing, its parent, so that its
  products may use Billing's `Money`.
- Any other reference is **MQ2020**, an error at the reference, in the file that holds it. Every reference counts:
  attribute types, relation ends, `base`, stereotype keys, `x-ref` values, a seed's target, a view's `dependsOn`. These
  do not:
    - a package's `parent` and `dependsOn`;
    - `package` fields: membership, a vocabulary's scope and a database's convention entries;
    - categories, which MQ2008 already checks along the domain chain;
    - references from diagrams, which only show elements;
    - references from or to an element in no package.
- A package's own references, such as its stereotypes, are judged as the package's, not its parent's.
- **MQ2021** reports a `dependsOn` entry that names the package itself, or packages that depend on each other in a cycle
  (on each entry of the cycle). Layers depend one way.

On a view, a routine or a SQL object, `dependsOn` keeps its own meaning: the database objects to create first. A save is
judged on every element it reaches, so dropping an entry from a package's `dependsOn` is refused while an element
anywhere under that package still uses it, and moving a package is refused while something that may no longer reach it
references its elements. Layering errors never keep a migration fact from being recorded. Like the other rules, MQ2020
and MQ2021 can be turned off or given another severity in `validation.rules`.

## Rationale, decision and status

Every element, and every attribute, enum member, column, database schema and category, can say why it exists. Three
optional fields sit right after `description` in its file:

| Field | What it holds |
| --- | --- |
| `rationale` | Markdown: why the element is shaped this way. It is written in the file itself; there is no sidecar file |
| `decision` | A URL or a reference to the decision record, such as `ADR-0042` (at most 2000 characters). It is not an element id and is not checked: it points into your team's tracker |
| `status` | `proposed`, `approved`, `deprecated` or `retired`. There is no default: an element without `status` says nothing |

```json
{
  "kind": "entity",
  "name": "Invoice",
  "description": "A bill issued to a customer.",
  "rationale": "One row per issued bill; a credit note is an entity of its own, so a total never goes negative.",
  "decision": "ADR-0042",
  "status": "approved"
}
```

A file without them is written exactly as before. Until the editor's screens show them, edit them on the inspector's
**JSON** tab. `get_element`, `get_elements` and `model export` return them with the rest of the document, and
templates read `rationale`, `decision` and `status` (the JSON text) on entities and their attributes, tables and their
columns, databases and their schemas, enum members, categories, the stereotypes `model.stereotypes` lists, and the other
resolved elements. Each is null when the file does not write it. `get_resolved_model` does not carry them yet. Process
states, transitions and the other parts of a process do not take them: the process does. A migration fact's `status`
is its status as an element; the fact's own progress is its `state`. Editing the three fields records no migration
fact, because they never change a database.

**Retiring.** `retired` means no longer to be used. Each reference to a retired element or sub-element is MQ2022, a
warning on the file that holds the reference, so retiring something lists its last users: an attribute typed by a
retired enum, an index over a retired column, a relation end or a `base` that names a retired entity, a retired
stereotype in `stereotypes`. Repoint the reference, or retire the element that holds it as well. These do not warn:

- a reference held by an element or sub-element that is retired itself;
- membership: an element's `package`, and a package's or a category's `parent`, so retiring a package does not warn on
  each of its members;
- owning references: a migration fact's database, a seed's target, a scenario's process, so retiring a database does
  not warn once per fact;
- references from diagrams, which only show elements;
- a reference to a `deprecated` element, which is still in use.

Like the other rules, MQ2022 can be turned off or given another severity in `validation.rules`.

## Migration facts

A change to a database's shape that its stored rows must follow (a renamed column, a narrower type, a dropped table) is
a **migration fact**: one file per fact under `.maquettiste/model/databases/<database>/migrations/open/`, of kind
`migration`. A recorded fact has no name, so its file is named by its id and the folder lists facts in the order they
were recorded. A fact names its object by its physical key and by the names it had at the time; those are history, not
references, so deleting or renaming an element never edits a fact. `after` lists the facts it follows: an ordering hint,
not a reference. Deleting a database deletes its facts. `migrations.record` in `maquettiste.json` is `automatic` (the
default) or `off`. What each fact type records and needs, and the widening table that decides when a change of type
needs a fact, are in the [schema changes guide](guides/schema-changes.md).

Facts are recorded by the writes themselves: a save, create, delete or batch (in the editor, the command line, MCP or
the HTTP API) that renames, retypes or drops a table, column or sequence, or makes a column not null, writes its facts
in the same atomic save and lists them in its answer (`facts`). A settings change of `conventions`, `databases`,
`typeMaps` or `inflection` and a default-locale change record theirs too, and the reference-type refactors record a
`value-map` per database that stores the type's codes. Edits of descriptions, display names, tags,
categories, rationales, decisions or statuses record nothing, and neither do hand edits or a snapshot restore. The guide
explains what each change records.

A fact that lacks the intent its change needs is **pending** (MQ4101, an error): generation stops until it is completed
or held, while template previews, path listings and the resolved model keep working. A **held** fact (`held: true`)
counts as complete for validation and waits until it is `released`. A fact in a database that is not PostgreSQL is
MQ4056 (a warning): its migration keeps TODO comments where its steps would go (a rekey writes no DDL on any dialect),
and no ledger rows are written.

`maquettiste validate --against <baseline>` compares the model with another model: a model snapshot id, or a folder that
holds another copy of the project (a checkout of the main line in CI, for one). Every change since the baseline that the
stored rows must follow (a rename, a type change that is not a widening, a dropped table, column or sequence, a column
made not null) must be explained by facts the baseline does not have; otherwise it is MQ4102, reported on the column
entry, attribute, table or database it concerns. The check reads no database and no version control, and runs even when
`migrations.record` is `off`. MCP `validate` takes the same `against`, and `POST /api/validate?against=<snapshot id>`
takes a snapshot id. A fact whose change the model no longer shows (a rename made and undone, a pending narrowing
reverted) is **stale** (MQ4103, a warning); `migration fold` removes it. The schema changes guide says more.

### The migration ledger

On PostgreSQL, each database records which facts it has reached in the **migration ledger**: three bookkeeping tables
(`contract`, `applied_fact`, `applied_object`) in the schema `migrations.ledgerSchema` names in `maquettiste.json`
(default `migration_ledger`; a lower-case name, quoted where it is a reserved word such as `order`). The sql-ddl scripts
write one row per fact they reach, in the same transaction as the statements that reach it: `schema.sql` for every fact
a build reaches, a migration for the facts it completes or releases. A run-once SQL object writes its own row
(`applied_object`) when it runs, which is how its guard knows not to run it again. A team's own migrator writes fact
rows the same way. The template helper `ledger_ddl <database>` writes the ledger's DDL (idempotent, without transaction
control), or nothing for a database without a ledger; a changed `ledgerSchema` renders the scripts that call it again. A
ledger schema that is also a schema of the database's modeled objects is MQ4067 (a warning). `maquettiste migration
ledger --grant-read <role>` and MCP `get_ledger_ddl` print the DDL and the read grant for a migrator you run yourself.
Maquettiste never reads the ledger: `validate --against` compares two models, never a database. The contract, its rules
and its status are in [The migration ledger](ledger.md).

### The rules for migration facts (MQ41xx)

| Rule | Severity | What it reports |
| --- | --- | --- |
| MQ4101 | error | A fact lacks the intent its change needs, one finding per missing field: a `conversion` for a `change-type`, and a `dataCheck` too when it narrows; an `acknowledge` for a `drop`; a `value` (or a `dataCheck`) for a `backfill`; a `skipWhen` guard for a `raw` step. Complete it, or hold it |
| MQ4102 | error | `validate --against`: a change since the baseline needs a migration fact and none the baseline lacks explains it (a rename or a moved key, a type change that is not a widening, a dropped table, column or sequence, a column made not null). Reported on the column entry of a table file, the attribute of a derived column, the table or its entity, or the database file for a dropped object |
| MQ4103 | warning | A fact the baseline lacks is stale: the model no longer shows what it, alone or with the facts on the same object, changed (a rename made and undone, a type changed back or widened back, a dropped object that is back, a column nullable again), or a `value-map` whose codes its reference type did not hold in the baseline model and whose names did not change (a code born after the baseline, then renamed). A pending fact that is stale is MQ4103, never MQ4101. Plain `validate` judges complete facts only for a database that has a committed physical snapshot, and never a value map, since a physical snapshot holds no rows; `--against` judges them against its baseline |
| MQ4104 | error | The `after` links of a database's facts form a cycle, so no order applies them; reported on each fact of the cycle |
| MQ4105 | error | An `after` link names a fact of another database |
| MQ4106 | error | A fact's fields do not fit its type: `from` equal to `to`, a `conversion` or `dataCheck` with both forms or neither, `released` without `held`, a key or object listed twice, a `values` code listed twice or mapped to itself, an object kind the type does not take (a `drop` takes a table, column or sequence; a `change-type` or `backfill` a column), a member without its table, a collection listed twice, or a `value-map` that maps codes in no column or collection and changes no name, or whose `to` is also a `from` (a chain) |
| MQ4107 | error | Two facts change one object and neither comes after the other (merged copies changed one column): order them with `after`, or fold them. Reported on the later fact; a table drop also changes each of its members |
| MQ4108 | warning | A fact's SQL text (`sql`, `skipWhen`, `value`, `where`, a conversion's expression, a data check's query) has no entry for the database's dialect and no `*` entry |
| MQ4109 | warning | `validate --against`: the baseline has errors, so the objects their elements own, or the objects in baseline files that did not load, were left out (or the database did not resolve) and their changes were not checked; one finding per database, on the database file. `generate --against` reports it the same way: those objects are left out of both sides of the schema diff, and a database that does not resolve in the baseline is not diffed |
| MQ4110 | info | A write changed objects whose elements have errors, so no facts were recorded for them; on the save's answer. Fix the errors; validate against a baseline checks the change |
| MQ4111 | warning | An `after` link names a fact that does not exist (folded or removed in another copy); the link is ignored for ordering |
| MQ4112 | error | `validate --against`: since the baseline, a kept reference row's code changed, a former code of a code the baseline held was added, or a reference type's `name` or `pluralName` changed, and no open `value-map` the baseline lacks records it in a database that holds the type (for a rename, also each database without a binding of the type). Reported on the row's code cell, the `formerCodes` entry, or `/name` or `/pluralName`, naming the databases that lack the fact. Run the refactor, or write the fact |
| MQ4113 | error | An open `value-map` maps away a code that is a live code of its reference type: applied late, it would move the data of the row that holds the code now. Give that row another code, or fold the fact if it is stale |
| MQ4114 | warning | A save, create or batch changed the code of a reference row it keeps, or a reference type's `name` or `pluralName`, outside the refactor operations (`rename-code`, `retire-code`, `merge-reference-types`, `rename-reference-type`), so no `value-map` was recorded; on the save's answer, at the cell or field. Use the refactor. Not reported while `migrations.record` is `off` |

## Generation: how the model becomes files

This chapter is for someone who has never written a template. Generation reads the model (the entities, tables,
enums and the rest) and writes text files from it: SQL scripts, classes, documentation, anything a template describes.
Nothing about generation is hidden: every rule is a file under `.maquettiste/templates/`, and the editor, the command
line and git read the same files.

**A template** is a text file with holes in it. Text outside `{{ }}` is copied as it is; inside, `{{ entity.name }}`
prints a value from the model, `{{ for a in entity.attributes }} … {{ end }}` repeats a part, `{{ if … }} … {{ end }}`
keeps a part only when a condition holds. A template that prints `CREATE TABLE {{ table.name }} (` gives
`CREATE TABLE customers (` for the customers table.

A table offers what its own file says about it, the way an entity does: `table.display_name`, `table.plural_name`,
`table.description`, `table.rationale`, `table.decision`, `table.status` (see [Rationale, decision and
status](#rationale-decision-and-status)), `table.tags`, `table.category` (with `name` and `path`), `table.stereotypes`
(each with `key` and `name`), `table.properties` (a custom property reads as `{{ table.properties.tablespace }}`, with
the stereotypes' default properties under the file's own values) and `table.generation`. The file is the designed or
imported table. The rest of the database side works the same way, each from its own file or entry:
`database` (and `table.database`) from the database file, which also gives `quoting` and
`max_identifier_length`; each of `database.schemas` from its entry in that file, with `is_default` (a schema the file
does not declare has no annotations); each column of `table.columns` from its own entry in the table file, a designed
or extra column, never from an attribute;
and views and sequences (`database.views`, `database.sequences`) from their files, as are routines, database types and
SQL objects (`database.routines`, `database.types`, `database.objects`, each also on its schema) and queries
(`database.queries`, with their trees as plain objects: `query.from`, `query.select`, `query.where`;
for a query written as SQL text, `query.from` and each declared column's `expression` are null, so branch on `query.form`);
a column typed by a database type names it at `column.db_type`. `has_stereotype`, `has_tag` and
`in_category` take any of these as well as an element. A child table (a value object or collection stored as a table)
names its attribute at `table.attribute`, and the constraints of a table file keep their ids (`table.indexes[0].id`).

A value a file leaves out reads as null in a template, never as an empty text or `false`, unless its schema gives a
default, which it then carries. So `{{ table.display_name ?? table.name }}` works, and a test against `""` is wrong:
`t.native_name != ""` is true when the value is null, so write `t.native_name != null`. Some values are worked out and
always set, each by its own rule: an element's display and plural names fall back to its name and the plural the
inflector makes; a column's type and native type come from the type maps; constraint names from the naming conventions;
a routine's language and volatility from the dialect; a query field's type and nullability from its expression. A table, column or other database object has no such fallback: its `display_name` and `plural_name` are
its own file's, or null. A view, routine or SQL object without text for the database's dialect has a null `body` (and
`has_body` false); a routine that returns a table has a null `returns.native_type`; a database type the dialect cannot
create, such as a composite outside PostgreSQL, has a null `native_name`; a query that cannot be written for the
dialect, or a nested one, has a null `sql`. The helpers `display_name`, `plural_name` and `description_of` give a
database object's own text, or null.

A few helpers find and order things so a template does not loop to search. `table_named "billing.invoices"` gives the
table of that name (without a schema part, a table with no schema or in its database's default schema), or null; it
searches every database unless you pass one, `table_named "invoices" database` or `table_named "invoices" "main"`, and a
name two tables share fails the unit (MQ6006). Renaming a table into or out of the name renders the unit again.
`column_named table "total"` gives one column. `array_index_of list "name" "Invoice"` gives the first index whose item's
member equals the value (-1 when none; without the member path it compares the items themselves), and `array_find list
"name" "Invoice"` gives that item or null; values compare exactly, so `"Invoice"` and `"invoice"` differ. `toposort
items edges` orders a list so that, for each `[before, after]` pair in `edges`, `before` comes first; items keep their
order where no pair decides, and a cycle lets the earliest item left go first. `json value ["name", "columns.name"]`
writes the named members as JSON, so a table or an entity can be written without a script: a path through a list applies
to each item, and a path must end on a value, not on a table or column (MQ6006). Pack helpers may not take these names,
nor `database` and `attribute` (MQ6013). A function a template defines with `func` may: it takes the name in that
template only, and every other template still sees the built-in.

The model also lists its definitions. `model.stereotypes` has one stereotype per key, by key: `key`, its label as
`name`, `applies_to`, the `attributes` it adds (each with the stereotype as `owner`), `default_properties`, `icon`,
`color`, and the package, description, rationale, decision and status of its file. `model.tag_vocabularies` has the
global vocabulary first, then each domain's: `package` (none for the global one), `strict` and `definitions`, each with
`key`, `description` and `color`. `model.category_trees` has the global tree first, then each domain's: `package`,
`roots`, and `categories`, every category depth-first in sibling order. A category, wherever a template meets it
(`table.category`, a tree's `categories`), also has `parent`, `children`, `order`, `description`, `rationale`,
`decision` and `status`.

**A pack** is a folder, `.maquettiste/templates/<pack>/`, holding the templates and one `pack.json` that says what to
run. The example packs are `sql-ddl` (database scripts), `csharp-dapper` (classes and repositories, and the process
code) and `process-docs` (Markdown pages for processes, actors and scenarios); your own packs sit beside them and work
the same way. A pack also has an **output base** (`packs.<pack>.output` in `maquettiste.json`),
the folder its paths start from, and can be switched off there (`enabled: false`).

**A unit** is one line of a pack's work list. It names a template, which elements the template runs for (the scope),
and where the result goes (the output pattern). `sql-ddl` has twelve units: `table`, `schema`, `migration`, `seed`, `seed-environments` and `object-environments` (one script per environment its `environments` parameter names), `process-tables` (off unless its `processTables` parameter is set), and `view`, `sequence`, `routine`, `database-type` and `sql-object` (one script per object, off unless its `objectScripts` parameter is set).

**The scope** (`for` in `pack.json`) decides how many times a unit runs:

| Scope | Runs | Result |
| --- | --- | --- |
| `each table`, `each entity`, `each enum`, … | once per element of that kind | one file per element: 40 tables give 40 scripts |
| `each attribute` | once per attribute declared in a model file: an entity's own, a relation's, a value object's and a reference type's (never an inherited copy, or a stereotype's added attribute) | one file each, the template variable being `attribute`; a filter reads the attribute's own tags, stereotypes and category and its owner's package, and `database` keeps the attributes of entities and relations mapped there (a value object's or reference type's only when a database of that name exists) |
| `each database` | once per database | one file each, the template variable being `database`; a filter reads the database file's tags, stereotypes, category and package, and `database` matches its name |
| `each view`, `each sequence` | once per view or sequence of every database (the key sequences the engine creates included) | one file each; a filter takes tags, stereotypes, categories and the database, read from the view's or sequence's own file |
| `each routine`, `each database type`, `each sql object` | once per routine, database type or SQL object of every database | one file each, the template variable being `routine`, `database_type` or `sql_object`; a filter works as for views |
| `each query` | once per query of every database | one file each, the template variable being `query`; `query_sql` renders its SQL; a filter works as for views |
| `model` | once, with the whole model | one file for many: a template that loops over every entity writes them all into one file |
| `each locale` | once per declared language | one file per language (a resource file, a dictionary) |
| `each process`, `each actor`, `each scenario` | once per process, actor or scenario | one file each: a page per process, a test per scenario (see "Generating code from processes") |
| `each operation` | once per operation | one file each, the template variable being `operation`: its `subject`, `level`, `effect`, `input`, `outcomes` (each with `completes` and `returns`, whose `members`, `entity` and `is_list` say what comes back), `errors` (each with `code`, the name when it has none, and the `input` it points at) and `fires`; `type_of` maps an input or returned member; a filter takes tags, stereotypes, categories and packages (an operation's package is its file's, else its subject's) and refuses `database` and `abstract`; `csharp-dapper` writes the request, result, error codes and handler interface of each one |
| `select <name>` | once per element a pack script returns | `select roots` gives one file per element the pack's `roots` selector returns |

A **filter** (`where`) narrows a scope: only entities tagged `api`, only one package, not the abstract ones. An element
can also opt out of a pack with `generation.skip`.

**One file per element, or one file for many?** Pick the scope. For one file per entity, use `each entity` and an
output pattern that contains the entity's name. For one file that lists every entity (a registry, an index, one big
migration), use `model` and loop inside the template: `{{ for e in model.entities }} … {{ end }}`. Two elements that
would get the same path are refused (MQ6020), so a per-element pattern must contain something that differs per element.

**The output pattern** (`output`) is itself a small template that gives the file's path, relative to the output base:
`{{ kebab table.database.name }}/tables/{{ table.name }}.sql` writes `main/tables/customers.sql`. In the editor the
Generate explorer reads each pattern aloud (`<database>/tables/<table>.sql`), and the Units tab shows the path it gives
for an example element and how many files the unit plans.

**Parameters** are the pack's knobs: `pack.json` declares them with defaults (`comments: true`, a namespace, a folder
name), templates read them as `pack.params.<name>`, and a project sets its own values under `packs.<pack>.parameters`
in `maquettiste.json`. The pack editor's Parameters tab shows each one with the right control and a Reset to default.

**Project properties** are the project's own values that every pack can read, such as a base namespace or a company
name: Settings › General › Properties (`properties` in `maquettiste.json`, key to text; a key is letters, digits and `_`,
not starting with a digit). Templates read them as `project.properties.<key>` (and the project's name as `project.name`),
apart from the pack's own `pack.params`: `namespace {{ project.properties.baseNamespace }}.Model`. Changing one
re-renders only the units whose templates read `project`.

**The write mode** says what happens to a file that already exists: Overwrite (the default), Create only if missing
(`once`), Protected regions (your code between markers survives), Pair (a generated file plus a companion file for
hand-written code that is created once and then left alone), Managed block (`block`: a few lines the pack keeps inside a
file that is otherwise yours, such as an ignore file; see "Managed blocks"), or Copy (`copy`: pack files copied as they
are, with no template; see "Copy units").

### Change a template and see the result

1. Choose **Generate** in the rail and open a pack in its explorer; its tab opens beside **Plan**.
2. **Templates** (Alt+3): pick a file on the left; the middle pane is the template. The line above it says which units
   use it.
3. On the right, the **preview** renders a unit for one element with your unsaved text, a moment after you stop
   typing: pick the **Unit** and one of the unit's elements (the picker lists only its kind: entities for an `each
   entity` unit, reference types for `each reference type`, locales for `each locale`), read the output path and the
   text it would write, and any error is marked at its line. A preview writes nothing, and it renders that one element
   only: however large the model, writing a template never renders more than what you are looking at. To see a few
   elements at once, **Preview a list…** lets you tick up to 20 and renders them when you click **Preview**. A unit that
   renders once for the whole model (`for: model`), once per database (a schema or seed script) or once per locale is
   not rendered as you type: click **Preview (renders the whole model)** (or "a whole database") when you want to see
   it. After that it follows your typing while a render takes under a second; a slower one stays on screen marked
   **Out of date**, with **Preview again**.
   Inside `{{ }}` the editor completes what the unit's templates can use: its variables (`model`, `element` and the
   scope's own name such as `entity`, `pack.params.<name>`), the members of the model and of the element after a dot,
   the built-in helpers and the pack's own after `|`, and the template language's functions (`string.upcase`,
   `array.size`, ...); hovering a name shows what it holds. With the cursor on a template line, the preview highlights
   the output lines it produced; click an output line to highlight the template lines behind it. The match is made on
   the line's literal text (the template engine reports no positions), so it is approximate, a line of code alone
   matches nothing, and the preview says so.
4. **Save** (Ctrl+S) writes the file under `.maquettiste/templates/<pack>/`, where git sees it.
5. Back on **Plan**, **Plan** shows every file the change touches; **Apply plan** writes them.

To add a unit, use the **Units** tab (Ctrl+Enter), give it a template, a scope and an output pattern, and save.

The buttons above the file tree create, rename and delete pack files. **New file** creates an empty file at the path
you type (inside the pack folder, never `pack.json`). **Rename** moves the file; when a unit names it as its template or
companion, the unit in `pack.json` is rewritten in the same change. Rename and **Delete** are refused while a template
includes the file, and Delete also while a unit names it; the refusal says who uses it.

### How the plan explains itself

The **Plan** tab's toolbar chooses which packs to plan: **Packs · 2 of 3** opens a list with one checkbox per pack, in
the order of the project's packs, with **All** and **None**; past eight packs a filter box narrows the list, and All
and None then act on the packs it shows. A disabled pack is listed greyed and cannot be ticked (turn on **Enabled** in
its pack editor's header), and a pack with diagnostics shows their count. The choice is kept with the page state;
**Plan** stays disabled while no pack is ticked. A plan covers every output root of `outputs.allow`.

**Options**, next to **Plan**, holds two choices for the next plan only; nothing is saved, and the button shows a dot
while one differs from its default:

- **Re-render every file**: renders every file again, even when nothing its unit reads changed (the plan's Why then says
  "Forced: the run renders every unit"). Use it after a change the plan cannot see, or to be sure. Nothing is written
  until Apply, and Apply still writes only files that differ, and never files that are yours. A forced plan has no
  "Not re-rendered" files: what comes out the same as the disk is listed as **Identical**.
- **If a generated file was edited by hand**: **Project default** (the project's `handEdits` setting, shown in
  brackets), **Stop and report it** (`fail`: the file is listed as a conflict and left as it is), **Overwrite it**
  (`overwrite`: your edit is replaced) or **Keep it and skip** (`skip`: your edit stays and nothing is generated for it).
  Apply uses the choice the plan was made with; the Apply result names it only when a file was in fact edited by hand
  ("2 files edited by hand: overwritten (this run's choice: Overwrite it)").

When the plan is made, one line says what it found: `Plan ready: 3 files to write (1 added, 2 modified); 58 identical,
6 yours` after a forced plan, `Plan ready: 3 files to write (1 added, 2 modified); 2 identical, 40 not re-rendered
(inputs unchanged), 6 yours` after an incremental one, and `Plan ready: nothing to write; 650 not re-rendered (inputs
unchanged), 6 yours` when Apply has nothing to do. Files edited by hand are counted first after the semicolon. A plan
that failed or was cancelled shows its outcome and the reason instead.

A plan is a dry run: it renders what needs rendering and compares it with the disk, and nothing is written until you
apply it. It lists **every file** its packs produce, each with what Apply will do to it:

| Badge | Meaning | Apply |
| --- | --- | --- |
| added, modified, deleted | a new file, new content, or an orphan (a file generation wrote earlier that no unit produces any more) | writes or removes it |
| identical | rendered again, and the same as the file on disk | nothing to write |
| not re-rendered | its unit was skipped: nothing the unit reads changed since the last run (Re-render every file renders it again) | nothing to write |
| yours | a file written once (a `once` file such as a migration, or a pair's companion) that exists: it is yours to edit; a `once` file no unit produces any more stays yours, and tracked, while it exists | never overwrites it |
| hand-edited, conflict | a generated file edited by hand since; the hand-edit choice decides | as that choice says |
| orphaned-owned | a pair's companion no unit produces any more, a file of yours from a pack that was removed, or a file of yours that was deleted | leaves whatever is on disk and stops tracking it |

A migration written earlier stays owned while it is on disk, even when no run produces it any more, so the plan shows it
neither as an orphan nor as drift and Apply never deletes it. Selecting a file Apply leaves alone
(identical, not re-rendered, yours) shows what it is instead of a diff: "Written once; yours to edit. Generation never
overwrites it."

Above the table, one line per pack says what it will do, for example
`sql-ddl: 4 units, 12 files to add, 3 to modify, 1 orphan to delete, 20 files identical, 2 files yours` (identical,
not re-rendered and yours files come last, then the units the plan skipped). When no file needs writing the line says
so, `atlas-schema: 737 units, nothing to write: all 737 files already match the disk`, a note says Apply has nothing to
do, and **Apply plan** stays disabled.

The chips above the table filter it by what Apply does, each with its count: **All** (the default: every file), **To
write**, **Identical**, **Not re-rendered**, **Yours** and **Edited by hand**; a chip with no file is greyed. The
table stays quick with thousands of files (only the rows on screen are drawn).

Under the summary the plan lists its own notes (a file edited by hand, a formatter that failed, a locale left
incomplete). The model's validation findings, which a plan also carries, are not repeated there: one line counts them,
`3 model findings (2 warnings, 1 note) are in Problems`, and **Open Problems** shows them. When the model has errors the
plan stops, and the line reads `Plan stopped: 2 model errors, see Problems`. The table groups the files by unit (`sql-ddl/table`, with its template and its counts);
click a group to fold it. Each file shows what Apply does to it, its path, its unit, its element and **Why** its unit
renders: "New: no recorded state from an earlier run" the first time, "Customer (entity) changed" or "Template
table.scriban changed" after an edit, "… was edited on disk" when a generated file was changed by hand, "Unchanged:
nothing it read changed" for a file not re-rendered. Filter by the chips, pack, unit or any words.

Below the summary lines, **By cause** counts the files each cause writes, most first ("Template table.scriban changed:
412 files", "Customer (entity) changed: 3 files"); a cause that names something you can edit is a link to it: the
element, the template in its pack, the pack's parameter or unit, or the settings tab. **By output root** counts the
files under each pack's output base (`db: 12 files (8 to add, 4 to modify)`).

Selecting a file opens its diff below and, on the right, **Why this file**: pack, unit, template, element, output path,
the reason and every cause; **What it read** asks the engine for the inputs the unit recorded. Generation is
incremental, so most units are skipped when little changed: **Unchanged units** lists them, and **Why not?** on one
answers "Skipped: its 23 recorded inputs are unchanged since its last render, and its outputs are intact."
**Explain** takes a pack, a unit (the list offers the units of the plan) and an element, which you find by typing its
name (it starts as the selected element; empty means the whole model), and answers for it, planned or not: the pack is disabled, not in this run, the scope
does not cover that kind, a filter excludes it, `generation.skip` is set, or it renders and why.

### Regenerate one element or one unit

A full run is the usual way to generate, and it is quick when little changed. When you want the files of one element
or one unit now and the rest later, limit the run from a terminal:

```sh
maquettiste generate --element <entity id>                           # one entity's files, in every pack
maquettiste generate --unit csharp-dapper/entity                     # one unit, for every element it runs for
maquettiste generate --unit sql-ddl/schema --element <database id>   # one database's schema script
```

`--unit` takes `<pack>/<unit>`, or a unit id that only one pack of the run has (`schema` alone fails when two packs have
a `schema` unit). `--element` takes an element id, never a name. A table that the engine builds from an entity has the
id `<entity id>@<database id>`, and a unit that runs once for the whole model is never selected by an element. Both
options repeat: values of one option add up (OR), and the two options narrow each other (AND). They combine with
`--pack`, `--dry-run`, `--check`, `--diff` and `--watch`. The MCP tools `plan` and `generate` take the same filters as
`units` and `elements`, and so does `POST /api/generate/plan` in its body; a limited plan's apply writes only its own
units' files.

**What a limited run leaves alone.** It writes only the files of the units it selects. Every other generated file, its
entry in `.maquettiste/manifest/` and its unit's record stay as the last run left them, so the next full run still sees
what is left to do. The selected units still delete the files they no longer produce: `generate --element <id>` for an
element you deleted removes that element's files and nothing else. A limited run neither answers from nor writes the
record of the last run that lets a later run with nothing changed finish at once.

**Migrations need a full run.** A migration is the difference between the model and the schema snapshot of the last
full run, and only a full run moves that snapshot forward. A limited run therefore refuses to render a unit that reads
the schema difference (`sql-ddl/migration`): that unit fails with MQ6033 and keeps its files, and the next full run
writes it from the snapshot it diffs from. A database id selects every unit that runs once per database, the migration
among them, so `--element <database id>` alone exits 1; add `--unit sql-ddl/schema` to regenerate only that
database's schema script.

| Rule | Severity | What it reports |
| --- | --- | --- |
| MQ6032 | error | A `--unit` value names a pack the run lacks (it does not exist, is disabled, or is left out by `--pack`), a unit that no pack of the run has, or a unit id that several packs of the run have. Nothing is generated; exit 1 |
| MQ6033 | error | A limited run selects a unit that reads the schema difference. That unit fails and keeps its files, and the schema snapshot stays where it was; exit 1 |
| MQ6034 | warning | The filters select no unit and no file an earlier run wrote. Nothing is generated; exit 0 |

### Make your own pack from a starter

In the editor, **+** in the Generate explorer header (or **New pack…** in the palette): a name, then **Start from**
**Empty pack** (one each-entity unit and its template, ready to edit) or **Copy of** a pack of this project. From a
terminal, `maquettiste pack new <name> --from sql-ddl` (or `csharp-dapper`, or `empty`). An empty pack starts with an
example test case under `tests/` (see "Test a pack" below); a copy starts without tests, since its name and banners
differ. Then give it an output base under an allowed root (below) in the pack editor's header or in `maquettiste.json`,
edit its units and templates, and plan. The copy is yours: change it freely; the example packs are not updated under
you. To remove a pack, use **Remove pack…** in the pack editor's header (or `maquettiste pack remove <name> --apply`):
it deletes the pack's folder and its `packs.<name>` settings entry, and the files it generated stay on disk, no longer
tracked. To rename a pack, use **Rename pack…** beside it (or `maquettiste pack rename <name> <new-name> --apply`): the
folder, the `packs.<name>` settings entry and the record of the files it generated move to the new name together, so
those files stay tracked. Generation hints keyed by the old name (`generation.<name>` on elements, tables, columns and
other parts) move to the new name too: the dialog's **Also update the generation hints that name this pack** is ticked
by default and saves them as one change you can undo, and the command does the same unless you add `--keep-hints`.

### Library packs: share partials and helpers

Two packs that render the same header or compute the same class names can share one **library pack** instead of
copies. A library has no units; other packs list it in `uses` with a version range:

```json
"uses": [ { "pack": "naming", "version": "^1.2.0" } ]
```

`maquettiste pack new naming --library` (or `new_pack` with `library`) writes a library with
`partials/header.scriban` and a `helpers.js`. A pack that uses it includes the partial by a prefixed name,
`{{ include "naming:partials/header.scriban" }}`, and calls its helpers through a namespace named after the pack:
`{{ naming.class_name entity }}`. The partial renders with the including unit's variables; the helpers run with the
library's own parameters (`packs.naming.parameters` in `maquettiste.json`). A pack's scripts reach a used pack with
`maquettiste.use("naming")`. The project's own rule scripts can too: list the library in `uses` at the top of
`maquettiste.json`, and a rule calls `maquettiste.use("naming").class_name(element)`.

A used pack loads with every pack that uses it, enabled or not, and is never rendered for it. Changing a library's
version, scripts or parameters renders again every unit that uses it, and nothing else; validation runs its cached
rules again. Renaming a library rewrites the `uses` entries that name it and lists the templates and scripts whose text
still does (edit those yourself); deleting it, or a partial another pack includes, is refused while something uses it.

| Rule | Severity | When |
| --- | --- | --- |
| MQ6042 | error | A `uses` entry names a pack that does not exist or did not load, or a list names a pack twice. |
| MQ6043 | error | The used pack's version does not satisfy the range, or the range does not parse. |
| MQ6044 | error | A pack uses itself, or packs use each other in a cycle. |
| MQ6045 | error | A used pack's namespace collides with a builtin, a template keyword or variable, or a root helper. |
| MQ6046 | warning | A pack has no units, and no pack and no project `uses` lists it. |
| MQ6047 | error | A template reads the exports of a pack its pack does not use, or an export template reads its own pack's exports. |
| MQ6048 | error | Two units of one pack export one name for one element with different values. |
| MQ6049 | error | An export's `each` names a member that is not a list of items with ids, or two items share an id. |
| MQ6050 | error | A unit reads exports that failed to evaluate; it is not rendered. |

[Share and test packs](guides/share-and-test-packs.md) walks an example.

### Packs that read each other's exports

A unit can state names per element that other packs read, so a name has one definition. `exports` in a unit maps a
snake_case name to a template, rendered with the unit's variables as `output` is, or to `{ "each": "<list member>",
"value": "<template>" }`, rendered once per item of that member of the element (`attributes`, `columns`, an enum's
`members`) with the item as `item` and keyed by the item's id. Values are text: line endings LF, leading and trailing
whitespace trimmed.

```json
{ "id": "record", "template": "record.scriban", "for": "each entity",
  "output": "{{ entity.package.name }}/{{ exports.class_name }}.cs",
  "exports": {
    "class_name": "{{ pascal entity.name }}Record",
    "namespace": "{{ project.properties.baseNamespace }}.{{ entity.package.name }}",
    "members": { "each": "attributes", "value": "{{ pascal item.name }}" } } }
```

- The unit's own template, `output` and companion read its values as the variable `exports`, so a file's name and the
  name other packs read are one definition.
- `exported <element | id | model> "<pack>"` returns a pack's record for an element as a read-only map, or `null` when
  no unit of the pack plans the element. The record merges the exports of every unit of the pack that plans the
  element, with its scope, `where` filter and skip hints applied. `exported model "<pack>"` reads the `for: model` units.
- A template reads the exports of its own pack and of the packs in its `uses` closure. An export template reads only
  the packs its pack uses, never its own, and sees neither `data`, `schema_diff` nor `exports`.
- Exports are computed from the model, never read back from rendered files, so render order cannot change a byte.
  A unit that read a record renders again when that record changes, and only then: editing the exporting template's
  body renders only the exporting units.
- `maquettiste pack exports <pack> [--element <id>]...` and the MCP tool `get_pack_exports` show the records.
- Rules: MQ6047 (a template reads a pack its pack does not use, or an export template reads its own pack), MQ6048 (two
  units of one pack give one name different values for one element), MQ6049 (`each` names no list of items with
  ids, or two items share an id) and MQ6050 (a unit reads exports that failed to evaluate; it is not rendered).

### Test a pack

A pack can carry its own tests in a `tests/` folder, which generation never reads. Each folder directly under `tests/`
is a **case**: a small project (`maquettiste.json` and `model/`) and `expected/`, the files the pack must write for it.
Each `tests/*.test.js` file holds **helper tests**, which call the pack's helpers with plain values:

```js
maquettiste.test("record_name adds the suffix", (assert, helpers) => {
  assert.equal(helpers.record_name({ name: "invoice" }), "InvoiceRecord");
});
```

`maquettiste pack test` runs the tests of every pack that has them; name packs to run only theirs, and `--case <name>`
(repeatable) to run only those cases. Each case runs as a fresh project in a temporary folder, with the pack and the
packs it uses, and its output must equal `expected/` byte for byte. The project's own outputs, manifests and unit states
never change.

```
$ maquettiste pack test records
records
  PASS case billing-small
  FAIL case billing-small-rows
    differs Billing/InvoiceRow.cs
      --- a/Billing/InvoiceRow.cs
      +++ b/Billing/InvoiceRow.cs
      ...
  PASS test tests/helpers.test.js: record_name adds the suffix
2 passed, 1 failed
```

Exit 0 when everything passed, 1 when a case or test failed, 4 on a usage error or an unknown pack; `--format json`
writes the report. `--update` writes each run case's `expected/` from its output (and nothing else), for a new case or
an intended change: review the diff before keeping it. A `case.json` in a case can name another case's `model` and
override `parameters`, so one model serves several variants. `pack new` writes an example case and a helper test; the
MCP tool `test_pack` runs the same tests and answers the same report. packs/README.md, section 9, has the folder layout
and the assert API, and the [Share and test packs](guides/share-and-test-packs.md) guide walks through an example.

| Rule | Severity | When |
| --- | --- | --- |
| MQ6051 | error | A case's output differs from `expected/`: a file added, missing or different, with a diff. |
| MQ6052 | error | A helper test fails: an assertion fails, the test throws or it hits a sandbox limit, at the failing statement. |
| MQ6053 | error | A malformed test: a case without a project or `expected/`, a case holding `templates/`, an invalid `case.json`, cases in a pack without units, a test file that registers anything but tests, or two tests with one name. |

### outputs.allow: what generation may touch

Generation writes only under the paths listed in `outputs.allow` of `maquettiste.json`, never elsewhere, whatever a
template or an output pattern says:

```json
"outputs": {
  "allow": [
    { "path": "db" },
    { "path": "services/billing/src/Generated" },
    { "path": "services/billing/src/.gitignore" }
  ],
  "deny": ["**/*.user.cs"]
}
```

An entry is a folder generation may write under, or a single file it may write: `services/billing/src/.gitignore` above
allows exactly that file, so a pack can keep lines in it (see "Managed blocks") without the whole `src` folder, or the
repository root, becoming writable. An entry that ends with `/` is a folder only; `""` or `.` is the whole repository. In
a large repository with many projects, list each generated folder as its own entry; everything else (hand-written code,
other teams' folders, `.git`, `.maquettiste`) is out of reach. A path outside every entry is refused before anything is
written (MQ6019, shown in the Units grid next to the pattern), and `deny` globs carve exceptions out of an entry. An entry
says nothing else: the `commit` flag of releases before 0.5.5 is ignored (MQ1010, an info line per entry; `maquettiste
format` removes it).

**Which files to commit.** That is the team's choice, and Maquettiste never needs git: a project kept in a shared folder
works the same. Whatever generation writes is recorded in one manifest per pack, `.maquettiste/manifest/<pack>.json`,
which lives with the model; commit it with the model. A team that commits some outputs and not others gets the same
behavior for both: `generate` rewrites what changed, and a file the engine wrote in this checkout is never taken for a
hand edit after a pull brings a newer manifest. `generate --check` renders every output in memory and exits 2 when any
file would be added, changed or deleted, so in CI either commit every output you want `--check` to guard, or run
`maquettiste generate` and then compare the working tree (`git diff --exit-code`). Protected regions work in any output,
but their bodies live only in the file: in output you do not commit, a fresh clone starts them empty, so keep region files
(the C# process endpoints, for example) in a folder you commit. Maquettiste's own working folder, `.maquettiste/.cache/`
(the run journal and lock), holds a `.gitignore` with a single `*` line, so it is never committed by accident whatever
the repository's own ignore file says; Maquettiste never edits that file unless a pack's managed block asks it to.

### Managed blocks: a few generated lines in a file you own

Some files are yours but should carry a few generated lines: an ignore file that must list the generated folder, a
configuration file with a generated section. A unit in mode `block` owns one block of lines in such a file and nothing
else. Its template renders the block's lines; the engine puts them between two delimiter lines,

```text
# maquettiste: begin csharp-dapper/gitignore
/Generated/
# maquettiste: end csharp-dapper/gitignore
```

where `#` is the unit's `blockComment` (default `#`; `//`, `;` or any other comment marker without spaces) and the name
after `begin` and `end` is the pack and the unit id. A file whose comments must be closed, such as XML or HTML, also
sets `blockCommentEnd`, the text that ends each delimiter line. A unit with `"blockComment": "<!--"` and
`"blockCommentEnd": "-->"` keeps its block in `app.config.xml` like this:

```xml
<!-- maquettiste: begin billing/settings -->
<add key="Billing.InvoicePrefix" value="INV" />
<!-- maquettiste: end billing/settings -->
```

A delimiter line is found whatever its comment and closing text, so a block written with other ones is still found, and
removed when its unit goes; the next run rewrites its delimiter lines with the unit's. Each run then:

- replaces the lines between the delimiters when the block is there (the rest of the file, every byte of it, is left as it was);
- appends the block when the file has none: after a line break if the file lacks a final one, and after a blank line unless
  the file already ends with one;
- creates the file, holding just the block, when it does not exist and the unit sets `"createFile": true`. Without it
  (the default) the unit writes nothing, the plan lists it with the reason `target-missing` ("the file does not exist; set
  createFile to create it"), `generate` prints MQ6028 as information, and the unit tries again on the next run;
- removes the block when the unit is removed, its pack disabled, or the unit no longer writes that file: the change is
  listed as `D`, a blank line the engine added before the block goes with it, and the file itself is deleted only when the
  engine created it and nothing but whitespace is left.

Only the block's lines are recorded and compared, so you may edit the file around it freely; an edit inside the block (or
deleting the block) is a hand edit like any other and follows `handEdits`. A file holding the same block twice, or a
begin line without its end, is left alone and reported (MQ6027) until you fix it. Formatters never run on a block. Two
units cannot share one file yet (MQ6005), so give each its own file. The path must be allowed: a file entry in
`outputs.allow` such as `src/App/.gitignore` is the narrow way.

Example: the `csharp-dapper` pack's `gitignore` unit keeps the generated folder out of version control. Set its
`gitignorePath` parameter to the ignore file's path under the pack output and allow that file; the reference application
does it this way:

```json
"outputs": { "allow": [ { "path": "db" }, { "path": "src/ReferenceApp.Data/Generated" }, { "path": "src/ReferenceApp.Data/.gitignore" } ] },
"packs": {
  "csharp-dapper": {
    "output": "src/ReferenceApp.Data",
    "parameters": { "generatedFolder": "Generated", "partialFolder": "Generated", "gitignorePath": ".gitignore", "namespace": "ReferenceApp.Data" }
  }
}
```

The block then holds `/Generated/`. With `gitignorePath` empty (the default) the unit writes nothing.

### Copy units: a folder of files copied as they are

Some files need no template: a project skeleton, a logo, a configuration file. A unit in mode `copy` names no template;
its `sources` are glob patterns over the pack's files, and every file they match is copied as it is:

```json
{
  "id": "api-skeleton",
  "for": "model",
  "mode": "copy",
  "sources": ["skeleton/**"],
  "tokens": { "Skeleton.Api": "rootNamespace" },
  "output": "src/Billing.Api"
}
```

- A pattern is relative to the pack folder: `*` and `?` match inside one folder or file name, `**` across folders.
  Patterns match case-sensitively and skip dot files and dot folders, whatever the file system. A pattern that matches
  no pack file is MQ6030: the unit is skipped, the pack's other units still render, and the run is invalid.
- `output` is the destination folder, under the pack's output base, rendered like any output path; without it the files
  land at the output base itself. Each file keeps its path after the pattern's fixed folders (those before the first `*`
  or `?`): with `skeleton/**`, `skeleton/Api/Invoices.cs` lands at `src/Billing.Api/Api/Invoices.cs`. A pattern with no
  wildcard, such as `skeleton/logo.png`, keeps the file's own folder as its base, so the file lands at
  `src/Billing.Api/logo.png`. Two files on one path are MQ6005. A copy unit keeps `for` and `where`: with `each entity`
  it copies the files once per entity, so its `output` must differ per element.
- `tokens` maps literal text to a pack parameter, so the sources stay ordinary code that builds on its own. With the
  project value `Billing.Api` for `rootNamespace`, every `Skeleton.Api` in a text file and in a copied file's path
  becomes `Billing.Api`. Tokens are replaced in one pass, the longest first where two start at the same place. A token
  that names a parameter the pack does not declare, or one whose value is not text, is MQ6031 and skips the unit.
- A text file (valid UTF-8 without a NUL byte) changes only where a token occurs: line endings, a byte order mark and
  every other byte stay, and no formatter runs. Any other file, an image for example, is copied byte for byte.
- The copies are managed like Overwrite files. Editing, adding or removing a source renders the unit again (a copy whose
  source went is removed), and a hand edit of a copy is MQ6009 and follows `handEdits`: edit the source in the pack
  instead. The preview lists every file the unit copies; a binary file shows as binary, with no text, and its diff
  reads `Binary file <path> differs`.

The pack's file list marks the files a copy unit copies as copy sources: they are never parsed as templates, loaded as
pack scripts (unless `scripts` names them) or read as type maps.

## Packs in the editor: what generation does

A **pack** is a folder of templates and one `pack.json` under `.maquettiste/templates/<pack>/`; generation runs every
enabled pack. The editor reads and writes those files in place, so the command line, the editor and git always see the
same pack. The words the screens use:

| Word | Meaning |
| --- | --- |
| Unit | One line of the pack's work list: which elements, which template, which output path |
| Scope | Which elements a unit runs for: once (`model`), once per element of a kind (`each table`, `each database`), or once per element a selector returns (`select roots`) |
| Files | The scope read as files: "Each table" writes one file per table, "Once" one file for the whole model, "Once per package" and "Once per database" one file per group |
| Filter | Narrows the scope by tags, stereotypes, categories, packages (and their "not" lists), database, abstract, or a script filter |
| Output path | A pattern rendered with the template's variables; the file lands under the pack's output base, inside an allowed output root |
| Write | Overwrite, Create only if missing, Protected regions, Pair (a generated file and a companion for hand code), or Managed block (a delimited block of lines in a file you own) |
| Parameters | Pack settings the templates read as `pack.params`; defaults in `pack.json`, values per project in `maquettiste.json` |
| Project properties | The project's own values every pack's templates read as `project.properties` (Settings › General) |

**The Generate explorer.** Each pack is a tree node with its unit count and the number of output roots its last run
wrote ("off" when disabled, a warning count when it has diagnostics). Expand it for:

- **Units**, one line each: `table · each table → table.scriban → <database>/[<schema>/]tables/<table>.sql`. The path
  reads the output pattern aloud: `<table>` is a name that changes per element, `[...]` a part that appears only when
  its condition holds. A pattern too complex to read aloud shows as written. A funnel means the unit has a filter
  (hover it for the filter in words); the write mode shows when it is not Overwrite.
- **Templates**: the pack's files with their role (template, partial, script, type map) and the units that use them.
- **Parameters**: `name = value`, with "default" or "set".
- **Outputs**: the files the pack last wrote, from the manifest, grouped by unit, with the ones that are hand-edited,
  missing or orphaned (their unit or element is gone) counted.

The **+** in the explorer header (or **New pack…** in the palette) creates a pack: a name, and **Start from**
**Empty pack** or **Copy of sql-ddl** (or another pack of this project). The line under the choice says what it gives
("One each-entity unit and its template, ready to edit." or "All 9 files of sql-ddl, renamed to my-pack."), and the
dialog says what it writes.

**The pack editor.** Click a pack (or Enter on any row under it) to open it as a tab beside **Plan** in the centre. The
header shows the version, engine range and description, the **Enabled** switch and the **Output base** (both saved to
`packs.<pack>` in `maquettiste.json`), and the project's hand-edit policy (changed in Settings). Four tabs, Alt+1 to
Alt+4:

- **Units**: a grid of the units, edited in place: id, scope, filter, template, output path, write mode, formatter.
  Beside each output pattern the grid shows how it reads, the path it gives for an **Example element** (chosen in the
  toolbar, one of the unit's own elements, the first until you pick another, kept per unit), and how many files the unit plans.
  The count comes from the unit's scope without rendering anything; the example path is rendered for the selected row
  only (one element), and a unit that renders once for the whole model, a database or a locale shows no example here
  (preview it on Templates).
  The picker names each element with its kind, "Customer (entity)", or "Customer @ main" for a table a database makes
  from an entity (hover an entity for its id); past 20 elements it opens a list with a search box (type to narrow,
  arrows and Enter to pick). When two elements would get the same path (an output pattern with no `{{ }}` gives every element one path) the cell says MQ6020; a
  path outside every allowed root says MQ6019. The **Unit help** panel on the right explains the focused field and the row's
  scope in plain words; drag its edge to resize it, and its header button (or Alt+Shift+U, or **Toggle unit help** in
  the palette) hides it, leaving a slim edge that brings it back. Ctrl+Enter adds a unit, Ctrl+D duplicates it, Ctrl+Delete removes it, Alt+Up and Alt+Down reorder, Ctrl+S
  saves `pack.json` (every member the grid does not show is kept). When the file changed on disk since you opened
  it, the grid offers **Keep mine** or **Take theirs**.
- **Parameters**: one row per parameter with the right control (a switch, a list, a number, text, or JSON), its
  default, and **Reset to default**. Save writes the project's values; a value that breaks the pack's parameter schema
  is refused in the form, and a value for a parameter the pack does not declare (MQ6024) can be removed.
- **Templates**: three panes. The left and right ones hide with the button in their header (**Hide pack files**,
  **Hide template preview**), Alt+Shift+F and Alt+Shift+V, or **Toggle pack files** and **Toggle template preview** in
  the palette; a hidden pane leaves a slim edge that brings it back, and both resize by dragging their edge. The editor
  remembers your choice in this browser, and **Reset layout** shows them again. On the left, the pack folder's files
  (templates, partials, scripts such as `helpers.js`, and any other text file; `pack.json` is edited on Units); a dot marks a file with unsaved changes, and
  the tab's own dot says some file is unsaved. In the middle, the file in a code editor with Scriban colouring (the
  `{{ }}`, `{{- -}}` and `{{~ ~}}` blocks, keywords, strings, comments, pipes and the functions after them; text outside
  the blocks stays plain); the line above it says which units use the file, directly or through includes. On the
  right, the **preview**: pick a **Unit** (the ones that use the file come first) and one of its elements. The picker
  lists only elements of the unit's scope kind (each entity: entities; each reference type: reference types; each view
  and each sequence: the view and sequence files; each locale: locales; each table, and a `select` scope: the elements
  the unit plans; `model`: none, it renders once),
  starts on the first and remembers your choice per unit. A partial previews through the first unit that includes it,
  and the line above the preview says so; a file no unit uses previews through the first unit, also said there. When
  the model has no element of the unit's kind the preview says so ("The model has no reference type to preview this
  template with."), and a render outside the unit's scope reads "This template renders one reference type; pick a
  reference type to preview it" instead of the template engine's error (the server checks the same: a preview for an
  element outside the unit's scope returns MQ6026, which names the kind the template expects, and no files). The preview renders that unit for that
  element with the text you have not saved yet, about 300 ms after you stop typing. The output path it would write shows above the rendered text, and its
  diagnostics are listed above it and marked in the editor at their line. Nothing is written by a preview. The preview
  renders one element and nothing else: the element picker comes from the unit's scope, which the server counts and
  lists without rendering it, and no other unit of the pack is planned or rendered. **Preview a list…** (beside the
  picker) renders up to 20 elements you tick, when you click **Preview**, each under its name; **Back to one** returns
  to the single element. A unit whose one render covers the whole model (`for: model`), a whole database (`each
  database`, such as sql-ddl's schema, migration and seed units, or a selector that returns databases) or a whole
  locale is never rendered as you type: the pane offers **Preview (renders the whole model)** (or "a whole database").
  Once you asked, it renders again as you type while a render takes under a second; a slower render stays up marked
  **Out of date** with **Preview again**. The server keeps what a preview needs (the model resolved once per change,
  shared with validation, and the pack) until the model, the settings, the pack's files or the committed schema
  snapshots change.
  **Save** (or Ctrl+S) writes the file under `.maquettiste/templates/<pack>/` with the version you opened; a template
  that does not parse is still saved and its MQ6003 error marked. When the file changed on disk since you opened it
  (someone else, git, or your text editor), the save is refused and a bar offers **Keep mine** (write your text over
  it) or **Take theirs** (reload the disk text). Clicking a file under Templates in the explorer opens it here.
- **Outputs**: every file the pack wrote, by unit or by root, filtered by state, root and path; **Diff** opens the
  file's diff when the current plan includes it.

## Translating the model in the editor

The display names, plural names and descriptions of the domain model, and the labels of reference data rows, can be
translated (reference-types-seeds-localization.md section 3). While the project declares one locale, nothing of this
shows anywhere: no switcher, no Translations section, no locale columns.

- **Settings › Locales** declares the locales: the default locale (the language the element files are written in), the
  supported locales, each locale's fallbacks (for example `fr-CA` falls back to `fr`; left empty, a locale falls back to
  its shorter tag, then to the default) and which kinds count for completeness (none checked: every translatable field).
  Save writes the `localization` block of maquettiste.json. "Declare locales" starts the block when there is none.
  A declared locale is optional: a text it lacks falls back along its chain to the default locale, and nothing fails.
  Validation and the plan report the missing counts per shard as **notes** (MQ7204, severity info); to enforce a locale,
  give MQ7205 (one entry per missing text) a severity under `validation.rules` in maquettiste.json, and to silence the
  counts set MQ7204 to `off` there (`"validation": { "rules": { "MQ7204": "off" } }`); both are pickers in
  [Settings › Validation](#settings-validation).
  The new-locale field corrects a tag as you type it: an underscore becomes a hyphen, the language turns lowercase, a
  script Titlecase and the region uppercase (`zh_cn` becomes `zh-CN`, `zh_hant_tw` becomes `zh-Hant-TW`). **Add locale**
  stays in place; while the tag cannot be added, the reason shows beside it ("use language-REGION with a hyphen, such as
  zh-CN, or a language alone, such as fr", or "already a supported locale"), and Save stays off while the block has a
  problem MQ7201 would report. The CLI's `l10n` verbs and `seed export --locale` correct a tag the same way; a hand edit
  of `maquettiste.json` is not corrected, and MQ7201 names the hyphen form to write (`zh-CN`).
- With two or more locales, the same tab shows the **completeness matrix**: one row per domain (plus Not in a domain and
  Reference data), one column per locale, the percent translated in each cell (stale translations count as not done).
  A cell opens the **translation queue** for that locale and domain: the default text on the left, the translation on
  the right. Enter saves and jumps to the next field that needs work, Ctrl+Enter confirms a stale translation as it is,
  the arrow keys move between rows, Esc drops an unsaved change, and "Open element" goes to the element.
- The top bar's **Content** switcher picks the language the explorer, the canvases, the Reference data screen and search
  show, with each locale's completeness. While a locale other than the default is shown, the explorer header shows its
  tag as a chip; removing the chip goes back to the default. The choice is kept per browser.
- The inspector and the element editors have a collapsed **Translations** section (it stays open or closed as you left
  it): one row per locale with the display name, plural and description. An empty field shows, in italics, the text the
  fallback chain gives. A **stale** marker means the default text changed since the translation was made; **Confirm**
  keeps the translation and clears the marker. A field saves when you leave it or press Enter.
- While a content locale other than the default is chosen, the **Display name**, **Plural name** and **Description**
  fields of the editor header and the inspector edit that locale's translation (their labels name the locale, and the
  default text is the placeholder); switch back to the default locale to edit the model's own text.
- The Reference data screen's **Rows** grid gains a `label (<locale>)` column for the content locale (none while the
  content locale is the default), and **All locales** shows one per locale; the status bar shows how complete the
  content locale's labels are (`fr 75 %`). An empty cell shows the fallback label in italics; typing in it writes the
  translation, not the seed. The screen's **General** tab has the Translations section for the type itself, and its
  **Fields** tab a **Translations of the fields** section for each field's display name and description (see
  Reference data).

Custom properties whose schema marks them `x-translatable` (see
[Translatable properties](#translatable-properties-x-translatable)) are translated like the standard fields. Their
field is `properties/<name>`: the Translations section and the translation queue list it under the property's name,
the completeness matrix and MQ7204 to MQ7206 count it, and the `l10n` verbs, XLIFF and CSV exports carry it. A locale
shard keeps the texts in a nested `properties` object, with their fingerprints under `src` as `properties/<name>`. Only
an element's or sub-element's own text is translated: a stereotype's `defaultProperties` text serves every element that
carries the stereotype and stays in the default locale. When a property is no longer marked, its translations become
orphans (MQ7203), and `l10n prune` removes them.

The content of a custom element (see [Custom kinds](#custom-kinds-extensionskindsjson)) is translated the same way. A
top-level string of the custom kind's `properties`, or of a member array's items, marked `x-translatable` is the field
`content/<name>`: on the element for its own content, and on the member for a member's text, so each part of a message
has its own translation. A member's translations sit under the member's id in the shard of its owner's package. The
completeness matrix, MQ7204 to MQ7206, MCP `localization_status`, `get_translations` and `set_translations`, the `l10n`
verbs and the exports count and carry these fields, and templates read them with `translate <element or member>
"content/<name>"`.

## The assistant

The **Assistant** panel (the top bar's assistant button, tooltip "Assistant (Ctrl+I)", or **Ctrl+I**, which also closes it) is a chat about the model
on the right side of the editor, backed by the AI that the host (static-site-hosting) gives the site. Ask it what the model
holds ("which entities reference Invoice?", "why does MQ3005 fire here?"), or ask it to change the model ("add an entity
Shipment with a key and a relation to Order").

**What it can and cannot do.** It reads everything with the same read tools the MCP server has (docs/mcp.md): the project,
the model index and documents, references, the resolved model, database views, validation, JSON schemas, query and binding
SQL, materialize previews, stored generation plans and unit previews. Each tool call shows in the conversation as a compact
row (its name, its arguments and a one-line result) that you can expand. It changes **the model only, and only through
proposals**: it never writes a file itself, never runs or applies generation, and never writes template packs, extension
files, settings or translations.

**Review before write.** A change the assistant suggests arrives as a **proposal card**: a one-line summary and every file it
would create, change or delete, each expandable to the diff view the conflict dialog uses (in one column, read-only). Nothing is written
until you press **Apply**. Apply sends the proposal as one model batch (`POST /api/model/batch`), so it is validated, it is
one undo step (Ctrl+Z takes it back) and every other window sees it at once. **Discard** drops it. A proposal is checked as
a dry run before you see it, and it is pinned to the documents it read: when one of them changed since (your own edit,
another window, git), Apply is refused as a conflict and **Ask again** asks the assistant to read them again and propose
anew. The assistant hears whether you applied or discarded a proposal with your next message. **Apply small changes without
asking** (in the panel, off by default, remembered per browser) applies a proposal of at most three operations and no
deletes as soon as it arrives; it still lands as one undo step.

**Context chips.** Above the message box the panel shows what it will send along: the workspace, the open element, the
selection and a summary of the current problems. Remove a chip to leave that part out of the next message. **Stop** ends
an answer that is still streaming; what was said so far is kept. Conversations are kept on the server, per user and per
project (the newest 50, each capped in size, oldest exchanges first out); pick one from the list at the top of the panel, start a **New conversation**,
or **Clear conversation** to delete it.

**Setting up the provider (in the host, never in Maquettiste).** Maquettiste never holds an AI key. An administrator of the
host sets it up once, signed in to the host's management UI at `http://maquettiste-admin.localhost:<port>/` (the same container and port as the
editor; with the Docker image, the user is `admin` and the first password is in `/data/config/bootstrap-password.txt`, see
docker/README.md):

1. In the host's management UI, **AI › providers**: add a provider (kind `openai` for OpenAI and any compatible service such
   as a LiteLLM proxy, Ollama, OpenRouter or xAI; kind `anthropic` for Anthropic), its base URL, key and default model. The key
   is encrypted by the host and never shown again.
2. In **Sites › maquettiste.localhost › AI**: pick that provider and the model (and, optionally, a site system prompt).

**Settings › Assistant** shows whether the site has a provider ("configured" or "not configured"), the API it speaks
("OpenAI-compatible API" or "Anthropic API") and the model in use, with
a link to the host's management UI when `MAQUETTISTE_HOST_AI_URL` is set. The compose file sets it to `http://maquettiste-admin.localhost:<port>/`,
where the host answers its admin app on the editor's own port (sign in as the host's administrator).
The model must support tools (all current OpenAI and Anthropic models do; on Ollama, Llama 3.1+, Qwen 2.5+ and similar); with
one that does not, the panel says "the site's model does not support tools; choose another in the host's AI settings".
Other provider failures are worded by cause: a conversation too long for the model (start a new one), too many requests
(try again in a moment), a refused key (check the provider in the host) or a provider that is down; each also shows the
provider's own message.
Without a provider, the panel says so and links to Settings › Assistant; the rest of the editor works as before.

**House rules and budgets.** Settings › Assistant also edits the `assistant` section of `maquettiste.json`: **Instructions**
(house rules such as naming or what to avoid, appended to the assistant's system prompt, which already carries the modeling
conventions and the repository's `CONVENTIONS.md`), **Max turns** per answer (10 by default; the last turn must answer in
text), **Token budget per request** (200 000 by default: every turn resends the whole conversation, so the tokens add up; once
spent, the assistant must answer in text) and **Token budget per day per user** (2 000 000 by default, counted on the server,
reset at midnight UTC; once spent, the panel refuses new messages until then). The panel shows today's usage.

**Privacy.** What you type, the context chips you keep, and everything the assistant reads with its tools (element documents,
database views, validation results, SQL, plans) are sent to the provider the host is configured with, under that provider's
terms; nothing is sent while no provider is configured or while you are not using the panel. Viewers may chat and read;
applying a proposal needs the editor role.

## Two ways to run it

**Mock mode**, for looking at the editor without any backend:

```
cd src/editor && npm ci && npm run dev
```

Open http://localhost:5173. Every API call is answered in the browser from an in-memory copy of the billing model,
so edits last until you reload. Append `?mock=conflict`, `?mock=slow`, `?mock=empty` or `?mock=invalid` to the URL
to see those situations.

**The real editor**, over your repository, runs in a container built on static-site-hosting:

```
docker build -f docker/Dockerfile -t mattjcowan/maquettiste:dev .
sh docker/dev-billing.sh          # starts the sample project from tmp/billing on 127.0.0.1:8080
# If port 8080 is taken on your machine: MAQUETTISTE_PORT=8090 sh docker/dev-billing.sh, then use :8090 below.
```

Open http://maquettiste.localhost:8080 or http://localhost:8080. There is no login unless `MAQUETTISTE_EDITOR_TOKEN` is
set; with a token, everyone signs in. Saves write the JSON files in the mounted `.maquettiste/` folder, and Apply writes generated
files into the mounted repository. Stop it with:

```
docker compose -f docker/compose.yaml --project-directory tmp/billing down -v
```

To run it over your own repository, use `docker/compose.yaml` with your repository as the project directory, as
SPEC.md Section 4 describes; it works unchanged under Docker and under Podman:

```
MAQUETTISTE_IMAGE=mattjcowan/maquettiste:<tag> docker compose -f <maquettiste>/docker/compose.yaml --project-directory . up -d
```

The container starts as root and looks at who owns the mounted `.maquettiste/` folder. When it is you (Docker on Linux or
on the Mac), the editor hands its own volume to you and runs as you, so the model and the generated files stay yours. Before
it starts it repairs what an earlier run left owned by another user (root, or UID 1654 from an older image) in `.maquettiste/`
and in the output roots: those files become yours again, and the log says `repaired N files owned by another user under
<path>`. When Docker shows `.maquettiste/` itself as root's (Docker created it before `init` ran, or an earlier run as root
did), the editor runs as the owner of the repository instead and makes the folder yours. Under rootless Podman, whose root
inside the container is you outside it, the editor stays root, which writes your folders as you. Two variables override the
choice when you need to:

- `MAQUETTISTE_UID`: the user id to run as (`id -u`); `0` keeps root.
- `MAQUETTISTE_GID`: the group id to run as (`id -g`); defaults to the folder's group.

The line under the project name names the release and the workspace, `v0.5.3 · feature/billing`, so two editors running side
by side on different ports (one per worktree, say) are easy to tell apart. The container sees only `/repo`, so it takes the
workspace from `MAQUETTISTE_WORKSPACE` when you set it, else the branch in `.git/HEAD`, else, for a linked worktree (whose
`.git` file points at a git folder the container does not mount), the worktree's name:

```
MAQUETTISTE_WORKSPACE="$(git rev-parse --abbrev-ref HEAD)" MAQUETTISTE_PORT=8081 docker compose -f <maquettiste>/docker/compose.yaml --project-directory . -p billing up -d
```

### Backups on a hosted server

The [hosting guide](hosting.md) covers running a hosted server end to end.

A hosted server (`MAQUETTISTE_MODE=hosted`, see `docker/compose.hosted.yaml`) backs up its own model. Admins set it up in
**Settings › Backups**:

- **Schedule.** Off, or daily at a time you choose. The time is in the server's time zone, which the screen names.
- **Keep the last N** (30 by default). Older backups are deleted. Snapshots that people took by hand are never deleted.
- **Back up now** takes one at once.
- **Copy to a bucket** (optional). Any S3-compatible store: its address, region, bucket name, an optional folder, an
  access key and a secret key. Turn on path-style addresses for stores that need them (many self-hosted ones do).
  **Test connection** writes, lists and deletes a small test file. After you save, the secret key is never shown again;
  the screen only says it is set. Leave the field empty to keep it (for the same address, bucket and access key). Each
  backup goes to the bucket in one request, so it can be at most 5 GB, the limit S3-compatible stores set for that. If the
  server can no longer read the saved secret key (its key storage was replaced), backups are still made on the server, and
  each run says the copy failed until you enter the secret key again.
- **The list** shows each backup's date, size and where its copies are: on the server, in the bucket, or both. The line
  at the top says how the last run went, and why when it failed.
- **Download** saves a backup as a zip. **Restore** makes the model and its template packs those of the backup. A safety
  snapshot of the current model is taken first, so you can undo it from Snapshots.

A backup is a snapshot with its packs, so backups also show in the Snapshots list, marked **Backup**, where you can open
and compare them. The backup settings belong to the server, not to the model: they never travel with a snapshot or an
export.

If a server loses its disk, start it again with the same settings. On the empty server's first screen, an admin can choose
**Restore from a bucket backup**, enter the bucket, list its backups and restore one.

### Claude Desktop with a hosted server

Claude Desktop can use a hosted server's model with the same tools as `maquettiste mcp`, limited by your role: viewers
read, validate, preview and explain; editors also save, delete, run batches and edit packs. Tools that write generated
files on the server are offered only to editors, and only while an admin has turned on writing generated files. What
Claude saves shows in open editors at once, under your name.

Open the account menu and choose **Use with Claude Desktop**. It shows the server's MCP address (the editor's address
followed by `/mcp`) and makes an API key for you (shown once). Then connect one of two ways:

- **The server is on the internet.** In Claude Desktop, open Settings › Connectors › Add custom connector, paste the
  address, choose API key, and paste the key.
- **The server is only on your company network.** Claude's connectors connect from Anthropic's cloud, so they cannot
  reach it. Your own computer can: copy the config entry the dialog shows into Claude Desktop's config file (Settings ›
  Developer › Edit Config) and restart Claude Desktop. It runs `maquettiste mcp --url <address>` on your computer, which
  passes every message through to the server, with the key in `MAQUETTISTE_KEY` (or `--key`). If the address is
  wrong, the server cannot be reached, the server is not hosted, or the key is refused, the command says so in Claude
  Desktop's MCP log and stops.

Revoke the key under **API keys** to cut Claude off. A key acts with your current role, so a role change applies at once.

### Pull the model into a repository

A repository that generates code from a hosted model pulls it first. Make an API key in the account menu (**API keys**),
then run this in the repository:

```bash
maquettiste pull --url https://models.example.com --key mq_...
maquettiste generate
```

`pull` replaces the model and the packs under `.maquettiste/` with the server's and says how many elements and pack
files were added, changed and removed. It works in a folder with no model yet. It keeps what `generate` recorded, so
generation carries on as before. In CI, put the address in `MAQUETTISTE_URL` and the key in `MAQUETTISTE_KEY`; the two
lines above then need no options. Whether you commit the pulled model is up to your team: Maquettiste never runs git.

To change a pack's templates in your own editor, pull, edit the files under `.maquettiste/templates/`, and send them back
with `maquettiste push --packs`. It sends only pack files added, changed or deleted since your pull, and needs the editor
role. If someone changed one of those files on the server since your pull, nothing is sent and the file is named: copy
your changes aside, run `maquettiste pull --force`, and make them again. New packs and removing a pack are done in the
editor. The model itself is never pushed: change it in the browser or through Claude, then pull again.

`pull` never drops your work silently. After a pull, it refuses to replace pack files you changed and did not push. On a
first pull into a folder that already holds a model, it refuses when any of its files differ from the server's or the
server lacks them, and lists them. A clone whose committed copy matches the server pulls as usual. Add `--force` to
replace them anyway: a safety snapshot of your local model and packs is taken first, and `pull` names it so you can
restore it. A download over 4 GB is refused.

## Which version is running

The release is `0.5.3` in all of these:

- The editor's top bar: the line under the project name starts with `v0.5.3`; its tooltip adds the build, the engine contract
  and model format, the branch, the worktree and the repository folder when they are known.
- `maquettiste --version`: `maquettiste 0.5.3 (engine contract 1.0.0, model format 1)`.
- `GET /api/health` (no sign-in needed) and `GET /api/project`: `productVersion` is the release and `build` its build (in the
  image, the per-build package version such as `0.5.3-b14a8131cfe39`); `/api/project` adds `workspace`, `branch`, `worktree`
  and `repository`. `/healthz` is the host's own liveness check and says only `{"status":"ok"}`.
- The agent server: `get_project` returns the same `productVersion`, `build` and workspace fields, and the server reports the
  release as its version.
- The image: the labels `org.opencontainers.image.version` (the release), `.revision` (the commit) and `.title`
  (`docker inspect -f '{{ index .Config.Labels "org.opencontainers.image.version" }}' <image>`), and the file
  `/opt/maquettiste/engine.version` (the build).

`engineVersion`, in the API and in `get_project`, is the engine contract (`1.0.0`) that packs' `engine` ranges are checked
against. It is not the release and changes far less often.

## The command line

`maquettiste` is the same engine without the editor: it creates the project, checks it and generates the code, which is
what a CI job and a terminal need. `maquettiste --help` lists every option; exit codes are 0 success, 1 validation or read errors,
2 drift (or a `--check` preview that would change something), 3 hand-edit conflicts (or, for the `l10n`, `seed` and `process` verbs, a file
that changed while the command ran), 4 an internal or usage error (a refused write, or an argument that names no locale, seed or process). A locale argument is read as
the editor reads one: `zh_cn` is `zh-CN` and `fr_ca` is `fr-CA`; a tag that cannot be read exits 4 and says how to write it.

| Command | What it does |
| --- | --- |
| `maquettiste init` | Creates `.maquettiste/` (`maquettiste.json`, the JSON schemas for editor completion, the `sql-ddl` starter pack) with the output entries `db` and `src/Generated`. It never reads or writes the repository's ignore file (the `--gitignore` option of earlier releases is gone; a pack's managed block can keep lines there, see "Managed blocks"). A block an earlier version wrote stays as it is: it is yours to keep, edit or remove. `--hooks` installs git hooks that run `generate` after a checkout or merge. `--pack csharp-dapper` or `--pack none` picks another starter; `--mcp`, `--skill` and `--agent-setup` register the agent server, and `--mcp --docker <image>` registers it as a `docker run` of the image (`--runtime podman` for `podman run`; docs/mcp.md). `--skill` writes the modeling skill, `.claude/skills/maquettiste-modeling/SKILL.md`, which belongs to Maquettiste: put your own modeling conventions in `CONVENTIONS.md` in the same folder, which `init` never touches and which agents read after the skill (the MCP conventions resource and prompt end with it). A skill nobody changed is refreshed to the installed version; one edited by hand is left alone, the new version goes to `SKILL.md.new` beside it with a one-line message, and `--force` overwrites it. `init --skill` also refreshes the copies under `.agents/skills/` and `.kiro/skills/` that carry Maquettiste's header (a copy without it is yours and is left alone), and `init --skill --check` writes nothing and exits 2 when a copy is missing, stale or edited, for CI. `--agents <names>` (comma-separated, or `all`) sets up other AI tools: for each tool named (`claude`, `codex`, `copilot`, `cursor`, `grok`, `kiro`, `junie`, `devin`, `amp`) it writes the file the tool reads to find the server and a copy of the skill in the tool's skills folder, merged like `.mcp.json`, and nothing for a tool not named; `--agents claude` writes the same files as `--agent-setup` (docs/mcp.md lists the files). A JSON file with comments or trailing commas is never rewritten: init prints the entry to add by hand. The project is named by `--name <name>`, else the `name` of `package.json`, else the git remote's repository name, else the folder name (so a repository mounted at `/repo` in the image keeps its real name). Running `init` again, starting the editor or starting `maquettiste mcp` refreshes the JSON schemas when a new version ships different ones; until then `validate` and `generate` warn MQ1008 and name the files that differ. Running it again keeps what is there. |
| `maquettiste validate` | Validates the model and the packs, and replays every scenario of every process (MQ9301 to MQ9307 and MQ9502 to MQ9507); `--format sarif` for code-scanning tools. `--against <snapshot id or folder>` also compares the model with a baseline (a model snapshot, or a folder holding another copy of the project): a change since it that a migration must follow and no migration fact explains is MQ4102 (see "Migration facts"); a value that names nothing exits 4. |
| `maquettiste generate` | Renders the packs into the output roots of `maquettiste.json`, incrementally: only units whose inputs changed re-render. Prints one line per file (`A` added, `M` modified, `D` deleted, `K` kept). A generated file edited by hand stops the run (exit 3); `--hand-edits overwrite` replaces it. `--against <snapshot id or folder>` diffs the schema (migrations) from a baseline model for this run instead of the committed physical snapshots, and leaves those alone; a value that names nothing exits 4. `--unit <pack/unit or unit>` and `--element <id>` (both repeatable) run only those units and leave every other file as it is (see "Regenerate one element or one unit"); MQ6032 or MQ6033 exits 1, a filter that selects nothing warns (MQ6034) and exits 0. |
| `maquettiste migration list` | The open migration facts in applied order, one line each (database, order, id, fact, state and the intent a pending fact lacks, `stale`, summary; a value map's summary names its type, codes and columns, or a type rename's two names); `--database <name or id>`, `--format json` for scripts. An unknown database exits 1. |
| `maquettiste migration fold` | Removes stale facts and joins consecutive facts on one object into the last one (see the schema changes guide); `--against <snapshot id or folder>` (its facts stay; default: the facts the committed snapshot lists as rendered, else pending facts only), `--database`, `--dry-run`, `--format json`. Exit 3 when a fact file changed meanwhile, 1 when the model has errors outside the migration rules or for an unknown database, 4 when `--against` names nothing. |
| `maquettiste migration ledger` | Prints the migration ledger's DDL (see "The migration ledger" under Migration facts) for a PostgreSQL database: `--database <name or id>` (needed when the model has several), `--grant-read <role>` also prints the read grant, `--format json` prints `{ contractVersion, database, dialect, schema, ddl, grant }`, `--output <file>` writes it under an allowed output root. Exit 1 when the model has no PostgreSQL database, when the database named is missing or not PostgreSQL, or when several exist and none is named. |
| `maquettiste generate --check` | Renders every output without writing and exits 2 when any file would be added, changed or deleted: the CI gate when the outputs it guards are committed (otherwise run `generate`, then compare the working tree). `--roots` of earlier releases is gone. |
| `maquettiste generate --watch` | Regenerates on every change under `.maquettiste/` (a save in the editor, a template edit) until Ctrl+C. |
| `maquettiste format` | Rewrites every model file (`maquettiste.json`, `model/**`) in canonical form, the form the editor writes, and prints the count; hand-written files then stop reporting MQ1003. A file that does not pass its schema is left as it is and named. `--check` writes nothing and exits 2 (drift, as `generate --check` does) when a file would change. |
| `maquettiste l10n status` | The default locale, the declared locales and, per translated locale and shard, how many texts are translated, missing and stale (`--format json` for scripts). |
| `maquettiste l10n export fr` | The French texts as XLIFF 2.1 for translators (`--format csv` for a spreadsheet), on stdout or into `--out <file>`. |
| `maquettiste l10n import fr <file>` | Previews what an XLIFF or CSV file adds, changes and confirms (a stale text the translator marked `translated`, `reviewed` or `final` without changing it), and names the units that match nothing; `--apply` plans again and writes it as one save, refused (exit 3) when a shard changes while the command runs; it prints what it wrote, which can differ from an earlier preview if the files changed in between. `--check` exits 2 when the file would change something. |
| `maquettiste l10n prune` | Lists the orphan translations (MQ7203: an entry whose element is gone, or a field its element does not have); `--apply` removes them in one save, as the other `l10n` and `seed` verbs write only with `--apply`. `--check` exits 2 when there are orphans. |
| `maquettiste l10n set-default fr` | Previews making French the default language: each French text moves into the element files and the text it replaces becomes an English translation; `--apply` writes it all in one change to review in git. Other locales' translations turn stale where their source text changed. Sidecar descriptions and orphans are not moved: they stay in the new default's locale folder, which is no longer loaded (MQ7202), and a sidecar-described element keeps its old-language description; the command lists them as skipped. Move or delete them by hand, or run `l10n prune` before switching. |
| `maquettiste seed new <type>` | Creates a reference type's seed (by id or name), named after the type, with the columns code, label and description and no rows; a type that has a seed keeps it. |
| `maquettiste seed export <seed>` | A seed's rows as CSV (the seed's id or name, or the id or name of the element it seeds); `--locale fr` adds the French label and description columns, `--out <file>` writes a file. A foreign-key column is headed by the foreign key's name and holds the natural key (a composite one as JSON array text); a seed with a rows script exports the rows its script returns, with their derived ids. |
| `maquettiste seed import <seed> <file>` | Previews a CSV import (rows match by `@id`, else by `@code`): added, changed, removed and blocked rows; `--mode replace` also removes the rows the file leaves out, except rows still referenced; `--apply` plans again and writes it, refused (exit 3) when the seed file changes while the command runs; it prints what it wrote, which can differ from an earlier preview if the seed changed in between. A seed with a rows script takes no import (exit 4). A line whose `@code` is a former code of the type is skipped and listed with MQ7019. |
| `maquettiste seed preview <seed>` | One line per row of the seed, `<key> <id>: <column>=<value> ...`: the rows as written, or as its rows script returns them. `--database <name or id>` gives them as that database receives them: stable ids, the values natural keys find, by column name. Only the seed's script and those of the seeds it names run. `--format json` prints the rows with their keys and refs. An unknown seed or database exits 4; a failed script exits 1. |
| `maquettiste process simulate <process>` | Runs a process (by id, name or model path) through the engine from its initial state: `--inputs <file>` (or `-` for stdin) holds an array of steps, or `{ "start": { "context": {...}, "at": "..." }, "steps": [...] }`, each step a scenario step without `expect`; `--scenario <name>` runs a scenario's steps first. Prints one line per input (accepted or refused, and the active states after it), then the configuration, what can happen next and the clock; `--format json` prints the whole trace, `--from <n>` only from input n. The same inputs always give the same trace. |
| `maquettiste process record <process> <name>` | Replays `--inputs <file>` and prints the scenario it would write, each step's expectations and the outcome filled from the replay; `--apply` writes it under `model/scenarios/<process>/`. |
| `maquettiste process verify [<process>...]` | Replays the scenarios of the processes named (all processes when none is) and prints `pass` or `FAIL` per scenario with the first failing step and rule; exits 1 when one fails. `--format json` for scripts. |
| `maquettiste process export <process>` | The process as an XState machine config (`--format xstate`, the only format), on stdout or into `--out <file>`. What has no XState home travels under `meta.maquettiste`, so importing the file back over the process gives the same file. |
| `maquettiste process import <file>` | Previews importing an XState config: `--domain <package>` (with `--name`, `--use lifecycle\|orchestration`, `--subject <entity>`) for a new process, or `--into <process>` to re-import over one, keeping the ids of what matches. Prints the diagnostics and how many ids are created and removed; `--apply` writes it as one change, refused (exit 3) when the process changed while the command ran and exit 1 when the import has errors. `--format json` prints the document. |
| `maquettiste process sync-codes <process> <entity> <attribute>` | Previews giving the states codes from the attribute's type (a reference type's codes, enum members or `allowedValues`) and binding the attribute, and lists the states left unmatched; `--apply` writes it; `--check` exits 2 when something would be written. |
| `maquettiste process sync-enum <process>` | Previews making a lifecycle's bound enum follow its root-level states (members added, removed, reordered, and removals refused because a default, allowed values, a seed cell or a scenario still uses the member); `--apply` writes it; `--check` exits 2 when the enum is out of sync. A refused removal exits 1: change the uses first. `--entity <id\|name>` picks the subject whose enum to sync, else the lifecycle's one enum binding. |
| `maquettiste model export` | Writes the model as data for another system: the canonical document of every element, or of the ones `--kind`, `--package` (id or name), `--tag`, `--category`, `--stereotype`, `--query` (name contains) and `--ids a,b,...` select, as one JSON array (`--format json`, the default) or one document per line (`--format ndjson`, for a pipeline); `--fields name,attributes` keeps only those members of each document (`id` and `kind` always), `--out <file>` writes a file. With `--resolved` it writes the resolved model instead, what templates read, as flat records: `--scope entities` (attributes resolved, inherited ones marked, keys, relations and mappings by id), `databases` (each database's tables, views, sequences, routines, database types, SQL objects and queries), `tables`, `routines`, `database-types`, `sql-objects`, `queries`, `migrations` (open migration facts by database, in applied order), `processes`, `operations` (each operation's input members, outcomes with what they return, errors with their codes, and the events it fires and what it requires, by id) and the other kinds, `all` by default; `--database <id or name>` keeps what is mapped to that database. The file states the version of the [resolved model's contract](resolved-model.md) it follows: with `--format json` it is one object, `{ "contract", "schema", "items" }`, the records in `items`; with `--format ndjson` the first line is `{"contract": ..., "schema": "resolved-model.json"}` and each line after it is one record. A model with errors cannot be resolved: the errors go to stderr and the command exits 1. |
| `maquettiste model export-rows --kind <kind>` | Writes the elements of a kind, or with `--list <list>` the items of one of its lists (`attributes`, `members`, `columns`...), as rows to edit in a spreadsheet or a script (see "Bulk changes as rows"): CSV by default, `--format json` for scripts; `--fields name,key.strategy` picks the columns, `--package`, `--tag`, `--category`, `--stereotype`, `--query` and `--ids` pick the elements, `--nested` with `--package` also takes the domains under that domain, `--out <file>` writes a file. |
| `maquettiste model import-rows --kind <kind> <file>` | Compares edited rows (CSV, or the JSON form) with the model and prints what would change: one line per changed, added or refused row, then the diffs and the problems the change adds or removes. `--list <list>` for list rows; `--apply` writes it as one change, all or nothing; `--format json` prints the answer. Rows never delete. Exits 3 when a row is stale (export again), 1 when a row is refused or the change is not valid. |
| `maquettiste model stats` | The kinds of element the model holds and how many of each; `--by package` adds the counts per package, `--format json` for scripts. |
| `maquettiste model calculated` | The calculated values (see "Calculated values") of the elements `--element <id>` names (repeat it; an attribute id gives one line per entity that holds the attribute), evaluated for them only: one line per object and value, such as `entity Invoice 01J92P0V0FJ23CGSNKM7P1W5V7 publicName = "invoices"`; `--name <name>` (repeatable) keeps only those values, `--format json` prints the answer `get_calculated` gives. A value that fails is reported on stderr and the command exits 1. |
| `maquettiste model diff <a> [<b>]` | Review what differs between two models, each `working` (the default `<b>`), a model snapshot id or a folder that holds another copy of the project (a CI checkout of the base; compared without its packs): one section per package by qualified name, then "(no package)", then the migration facts of each database; one line per element (change, kind, name, id) with a nested line per field change naming its sub-element, such as ``attribute `code`, `/name` from `"number"` to `"code"` ``, then the other files. `--format markdown` prints the same lines for a pull request or a change log, `--format json` the joined comparison, `--element <id>` one element's field changes. Exit 4 when a side names nothing, is not a project or holds a newer model format. |
| `maquettiste model delete <id or name>` | Deletes an element with `--resolution refuse|remove-references|delete-dependents` (default refuse); `--dry-run` prints the delete plan: what would be deleted, cleared or removed, and what blocks it; `--format json` for scripts. Exit 1 when refused or invalid, 3 on a conflict. |
| `maquettiste model apply <batch.json>` | Applies a batch file all or nothing, as the agent server's `apply_batch` does: `{ "operations": [...] }` or the bare array of creates, updates, deletes and the schema, materialize, process, tag and reference-type refactor operations. Id fields take ids, qualified names such as `@table:billing.notes` or `@entity:Billing.Invoice`, and placeholders (`"as": "$pm"` names a new element for the whole batch), and the engine mints every missing id, so a batch needs no id written by hand (docs/mcp.md, "Batches by name"). A name or placeholder that finds nothing is MQ1012, a name that finds several is MQ1013 (use a longer form or the id), a misused identity (a placeholder declared twice, a misplaced `as`, a sub-element dropped and added again without its id) is MQ1014 and a malformed or misplaced name is MQ1015; any of them writes nothing. Prints a line per path written or deleted, then each name and placeholder with its id, and per reference-type refactor `<op> <type>: <n> uses, <m> rows moved, <k> rows removed, <t> translations removed`; `--dry-run` writes nothing and prints the diffs, the names, a `+` or `-` line per diagnostic the change adds or removes, and the impact: `referrer <kind> <name or id> <pointer> -> <target> (<change>)` per element that points at what the change alters or deletes, `database <name>` per database it can reach, then per pack `<pack>: <n> units` and `  <change> <key> <outputs>` per unit whose stored inputs it touches (or `<pack>: no unit states; generate once to list generated files`), as docs/mcp.md "Impact" explains; `--format json` prints the `apply_batch` answer. Exit 1 when the file is not a valid batch or the batch is invalid or refused, 3 on a conflict. The agent server's `patch_element` changes part of one element with an RFC 6902 JSON Patch instead; a patch that cannot be applied (an unknown operation, a path that does not resolve, a failed `test`, a change to `/id` or `/kind`) is MQ1016 and writes nothing. |
| `maquettiste binding drift [<entity>...]` | Per binding, the columns of its table file added, renamed, retyped and removed since its provenance was recorded, from files only (`--database`, `--all` for bindings in step too, `--format json`); `--check` exits 2 when a listed binding drifts. See "Provenance and drift" under Binding entities. |
| `maquettiste binding map --database <db> <entity...>` | Maps every attribute a binding leaves unmapped to the free column of the same name, ignoring case and separators, and records provenance; `--dry-run` shows the change. A refusal is MQ4089. |
| `maquettiste binding resync --database <db> <entity...>` | Brings bindings into step with their tables in one batch (renames, retypes, added and removed columns); `--keep-names` keeps every attribute name, `--column` limits one entity to some columns, `--dry-run` shows the change. A refusal is MQ4089. |
| `maquettiste snapshot create <name>` | Takes a snapshot of the whole model: a zip under `.maquettiste/model-snapshots/` named `<name in kebab case>-<yyyymmdd-hhmmss>.zip` (the snapshot's id) holding `maquettiste.json`, `model/`, `extensions/` and `branding/`; `--packs` holds the template packs too, `--description <text>`, `--format json`. |
| `maquettiste snapshot list` | The snapshots, newest first, with their elements and flags (`[published]`, `[packs]`, `[before-restore]`); `snapshot show <id>` prints one snapshot's metadata, `snapshot delete <id>` deletes it. |
| `maquettiste snapshot compare <from> [<to>]` | What differs between two snapshots, or a snapshot and the working model (`working`, the default `to`): counts per kind, then `+` added, `-` removed and `~` changed elements (a rename and a moved file say so) and the other documents; `--element <id>` prints that element's changed fields; `--format json`. |
| `maquettiste snapshot restore <id>` | Previews what restoring the snapshot changes; `--apply` takes a safety snapshot of the working model (`before-restore-<time>`, restore it to undo) and then makes the working model the snapshot's; `--packs` restores its packs too. Refused (exit 4) while a generation run holds the run lock. |
| `maquettiste snapshot export <id> --out <file>` | Copies a snapshot's archive out of the model folder, to mail or share; `snapshot import <file>` checks an archive (paths, sizes, metadata, every document parses and is canonical) and stores it as a new snapshot without touching the working model (exit 1 and the reasons when refused). |
| `maquettiste snapshot export --current --out <file>` | Writes the working model as a snapshot archive, named after the project and the time, without storing a snapshot in the project; `--packs` adds the template packs. A hosted server's first-run screen takes this file to load its model (`--current --packs` carries everything). |
| `maquettiste pack new <name>` | Scaffolds a pack under `.maquettiste/templates/<name>/` (`--from empty`, `sql-ddl` or `csharp-dapper`). Give it an `output` under an allowed root in `maquettiste.json` before the next `generate` (packs/README.md). |
| `maquettiste pack test [<pack>...]` | Runs the packs' own tests: each case under `tests/` against its `expected/` tree, then the helper tests (`--case <name>` for one case, `--update` to rewrite `expected/`). Exit 0 when all pass, 1 when any fails (see "Test a pack"). |

Progress (`--progress plain`, the default when stderr is not a terminal) prints each stage once, in order, with a start
and a done line; `generate --check` prints no write stage, since it writes nothing. When the operating system refuses a
write (the run lock under `.maquettiste/.cache`, the cache folder or an output file), the CLI prints one line naming the
path and exits 1; in a container on a Linux host this usually means the container runs as another user than the one that
owns the mounted folder, or that a file there belongs to another user, so start it with `--user 0:0` (below).

With the .NET SDK installed, the CLI is a .NET tool (`dotnet tool install -g Maquettiste.Cli --prerelease`).

### Reading the model as data

`model export` and `model stats` read the same pages the editor's API (`GET /api/model/elements`, `/api/model/resolved`,
`/api/model/kinds`) and the agent server's `get_elements`, `get_resolved_model` and `get_model_kinds` serve (docs/mcp.md,
"Reading a large model"), so a script can use whichever is at hand. For example, every entity's name and attributes, one per
line, then the tables of the database `main` as the generator sees them, one per line:

```sh
maquettiste model stats
# entity                         8
# ...
maquettiste model export --kind entity --fields name,attributes --format ndjson > entities.ndjson
maquettiste model export --resolved --scope tables --database main --format ndjson > tables.ndjson
# a first line with the contract version, then one line per table, each with the table's columns, keys, foreign keys and indexes:
# {"contract":"0.33.0","schema":"resolved-model.json"}
# {"id":"01J92P0V0ETQKXXP951CMMNHH3@01J92P0V1QRN2181XM2ZWE02W4","kind":"table","name":"customers","database":"01J92P0V1QRN2181XM2ZWE02W4","table":{...}}
```

### Snapshots

A snapshot is a named copy of the whole model at one moment, kept as one zip file under `.maquettiste/model-snapshots/`:
the model documents, `maquettiste.json`, the extensions and the project icon, and the template packs only when you ask
(`--packs`), so a snapshot taken with them generates exactly what it generated then. The same model always gives the same
bytes. Take one before a large change, compare it with the working model as you go, and restore it if the change goes
wrong:

```sh
maquettiste snapshot create "Before the billing split"
# Took snapshot before-the-billing-split-20261005-120000 (36 documents).
maquettiste snapshot compare before-the-billing-split-20261005-120000
# before-the-billing-split-20261005-120000 -> working: 1 added, 0 removed, 2 changed, 0 other documents
#   entity           +1 -0 ~2
# ~ entity Client (01J92P0V0ETQKXXP951CMMNHH3) (was Customer) (moved from model/entities/customer.json)
maquettiste snapshot restore before-the-billing-split-20261005-120000 --apply
# Restored before-the-billing-split-20261005-120000: 3 documents written, 1 deleted.
# Restore snapshot before-restore-20261005-121500 to undo this restore.
```

A restore never asks the editor's undo: it first takes a snapshot of the working model as it was, and restoring that one
puts everything back. Editor windows that are open see the restored model at once. Snapshots are files in the model folder,
so they travel with the repository unless the project ignores `.maquettiste/model-snapshots/`; to send one to someone
without the repository, `snapshot export` it and have them `snapshot import` the file. Agents have the same operations as
MCP tools (`list_snapshots`, `create_snapshot`, `compare_snapshots`, `restore_snapshot`; docs/mcp.md), and the editor's API
serves them under `/api/snapshots`.

**In the editor.** Click the project name in the top bar. The picker lists the working model and its snapshots, newest
first, with their date and time, who took them, their description and a **Published** badge (a safety snapshot says
**Safety**, one that holds the packs says **Packs**); the search box finds one by name, description or author.

- **Take snapshot…** asks for a name and a description. **Include the template packs** is off: tick it only when generating
  from the snapshot later must reproduce exactly.
- Click a snapshot to **open it as of**: the whole editor shows the model as it was, read-only. The top bar says *Viewing
  snapshot <name> (<date>) — read-only* with **Compare with working**, **Restore…** and **Back to working**; the address
  carries `?snapshot=<id>`, so a reload or a link someone else opens shows the same snapshot. The domain model, the
  diagrams, the databases, reference data, the inspector and the problems all read the snapshot; fields are read-only,
  undo is off, and nothing can be created or deleted. Generate and Settings work on the working model only and say so.
- The **…** menu of a snapshot has **Compare with working**, **Compare with…** (another snapshot), **Restore…**, **Export
  (.zip)**, **Rename or describe…**, **Publish** (or **Unpublish**) and **Delete…**. **Import snapshot…** (the arrow
  beside Take snapshot) adds an exported `.zip` as a new snapshot without touching the working model; through the editor an
  archive can be up to 512 MiB (the host's request limit, the same as the engine's), and `maquettiste snapshot import`
  has no such limit.
- **Compare** opens over the screen: the changed elements by kind with their counts (`+` added, `−` removed, `~` changed;
  a renamed element says *renamed from …*), a filter by change and a search by name, and the other changed documents
  (settings, translations, extensions, branding) on their own tab. Pick an element to see the fields that differ and both
  documents side by side. The list comes in pages of 500 (**Load more**); the filters and the search apply to what is
  loaded. Nothing is compared until you ask.
- **Restore…** says what happens first: a safety snapshot of the working model (`before-restore-<time>`), then the working
  model replaced by the snapshot, the packs only when the snapshot holds them and you tick the box, and every open window
  seeing the change. After it, **Undo: restore before-restore-<time>** puts the model back. While a generation run is
  writing, a restore is refused and nothing changes.

Who may do what follows the editor's roles: a viewer opens and compares; an editor also takes, renames, publishes and
exports; a maintainer also restores, deletes and imports. An action your role does not allow is greyed out and its tooltip
says which role it needs.

### From the Docker image

The editor image carries the CLI, so a machine with only Docker needs nothing else. Mount the repository at `/repo` and
make it the working directory:

```sh
docker run --rm --user 0:0 -v "$PWD:/repo" -w /repo mattjcowan/maquettiste:<tag> maquettiste init
docker run --rm --user 0:0 -v "$PWD:/repo" -w /repo mattjcowan/maquettiste:<tag> maquettiste generate
docker run --rm --user 0:0 -v "$PWD:/repo" -w /repo mattjcowan/maquettiste:<tag> maquettiste generate --check
docker run --rm -it --user 0:0 -v "$PWD:/repo" -w /repo mattjcowan/maquettiste:<tag> maquettiste generate --watch
```

A shell function saves typing (`-it` only when you are at a terminal, so it also works in scripts and CI):

```sh
maquettiste() { docker run --rm $([ -t 0 ] && echo -it) --user 0:0 -v "$PWD:/repo" -w /repo mattjcowan/maquettiste:<tag> maquettiste "$@"; }
```

Two variants of that function are worth knowing. A team should run the version the repository is on, so read the tag
from the one place that pins it, the compose file's `image:` line, and the editor, the command line and the agent server
then agree:

```sh
maquettiste() {
  local image
  image=$(sed -n 's/^ *image: *//p' docker-compose.yaml | head -n 1)
  docker run --rm $([ -t 0 ] && echo -it) --user 0:0 -v "$(pwd -P):/repo" -w /repo "$image" maquettiste "$@"
}
```

For a machine that only ever runs what it has pulled, the newest version tag on hand works too; it follows the local
images rather than the repository, so two people can end up on different versions:

```sh
maquettiste() {
  local tag
  tag=$(docker image ls mattjcowan/maquettiste --format '{{.Tag}}' | grep -E '^[0-9]+(\.[0-9]+)*$' | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)
  [ -n "$tag" ] || { echo "No maquettiste image pulled; run: docker pull mattjcowan/maquettiste:<tag>" >&2; return 1; }
  docker run --rm $([ -t 0 ] && echo -it) --user 0:0 -v "$(pwd -P):/repo" -w /repo "mattjcowan/maquettiste:$tag" maquettiste "$@"
}
```

Both mount `$(pwd -P)`, the real path of the folder: a repository reached through a link mounts by its real path, which
the container runtime on the Mac needs for file sharing.

**File ownership.** `--user 0:0` (as the function passes) starts the container as root only long enough for the image to
pick the user: the command then runs as the owner of the mounted folder, which is you, and writes the model and the generated
files as you. First it repairs what an earlier run left owned by another user (root, or UID 1654) in `.maquettiste/`, in the
output roots and in the files `init` writes at the project root: they become yours again, with one line on stderr,
`repaired N files owned by another user under <path>`. Without `--user` the image runs as UID 1654 and fails on a repository
that user cannot write, with "Access to the path ... is denied" (Linux) or "Permission denied" (the Mac); with
`--user "$(id -u):$(id -g)"` it runs as you but cannot repair a file root owns. The same function works under rootless Podman,
where root in the container is you outside it and the image stays root, so `--userns=keep-id` is not needed.
`MAQUETTISTE_UID` and `MAQUETTISTE_GID` (`-e MAQUETTISTE_UID=...`) pick another user, as for the editor. The CLI works under
any UID: when the image's own folders are not writable it keeps its cache in the container's `/tmp` for that run.

**Order with the editor.** Run `init` before `docker compose ... up`. The compose file bind-mounts `./.maquettiste`; when
the folder does not exist yet, Docker creates it empty (owned by root on Linux) and the editor starts on a project with no
`maquettiste.json`.

**Agents from the image.** `maquettiste init --mcp --docker mattjcowan/maquettiste:<tag>` (through the function above)
registers `maquettiste mcp` in `.mcp.json` as a `"type": "stdio"` server that the MCP client starts with `/bin/sh` and one
command line:

```json
"maquettiste": { "type": "stdio", "command": "/bin/sh", "args": ["-c", "export PATH=\"$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.docker/bin\"; mkdir -p .maquettiste/.cache; exec docker run -i --rm --user 0:0 -v \"$(pwd -P):/repo\" -w /repo -e MAQUETTISTE_CACHE_DIR=/repo/.maquettiste/.cache/cli -e MAQUETTISTE_WORKSPACE=\"$(git symbolic-ref --short -q HEAD 2>/dev/null || basename \"$(pwd -P)\")\" mattjcowan/maquettiste:<tag> maquettiste mcp 2>>.maquettiste/.cache/mcp.log"] }
```

so the client runs the server in the image as you over the repository. The added `PATH` finds `docker` when the client was
started from the desktop on the Mac (it does not inherit the shell's `PATH` then); `$(pwd -P)` mounts the real path of the
project folder, so a repository behind a symbolic link works; the server's messages go to `.maquettiste/.cache/mcp.log`, which
git ignores; `MAQUETTISTE_WORKSPACE` carries the branch git reads on your machine (else the folder's name), which `get_project`
reports as `workspace`. Nothing else is written to the repository. On Windows, which has no `/bin/sh`, `init` writes `docker` as the
command with the arguments `run -i --rm --user 0:0 -v ${PWD}:/repo -w /repo -e MAQUETTISTE_CACHE_DIR=/repo/.maquettiste/.cache/cli
-e MAQUETTISTE_WORKSPACE <image> maquettiste mcp`; the client expands `${PWD}` to the project folder, passes `MAQUETTISTE_WORKSPACE`
on when its environment sets it (otherwise the server reads the branch from `.git`), and keeps the server's messages in its own log.
Under Podman add `--runtime podman`, which writes `podman` in place of `docker`. A re-run with another tag replaces the entry
(either form) and removes the `mcp.sh` wrapper that earlier versions wrote. Add `--skill` to refresh the modeling skill too; your
own conventions belong in `CONVENTIONS.md` beside it, which the refresh never touches. docs/mcp.md has the details.

## Translations, seed CSV and reference data over the API

The `l10n` and `seed` commands above do the same from a terminal. The editor's API (and the matching MCP tools, see docs/mcp.md) serves the translations of the standard fields and the seed
rows as files people outside the model can work with (reference-types-seeds-localization.md sections 2.3 and 3.9):

- `GET /api/localization`: the default locale, the declared locales and, for each translated locale, its fallback chain and
  how complete each shard is (expected, translated, missing and stale fields).
- `GET /api/localization/fr/entries?owner=<id>` (or `?shard=<path>`): each field's default text, its French text, the text
  the fallback chain gives, and its state. `?missing=true` pages the fields that still need work, 200 at a time.
- `PUT /api/localization/fr/entries`: writes, removes or confirms translations in one save. Send the shard hashes you read as
  `expected`; if someone changed the shard since, the answer is 409 and nothing is written.
- `GET /api/localization/fr/export?format=xliff` (or `csv`) gives translators an XLIFF 2.1 or CSV file; `POST
  /api/localization/fr/import` with `{ format, content }` previews what the file adds and changes, and `?dryRun=false` applies it.
- `GET /api/seeds/<id>/csv` exports a seed's rows (`?bom=true` for spreadsheet programs, `?locale=fr` adds the French label
  and description columns); `POST /api/seeds/<id>/csv` with `{ content }` previews an import (rows match by `@id`, else by
  `@code`), and `?dryRun=false` applies it (`?mode=replace` also removes the rows the file leaves out).
- In a seed CSV, a table seed's foreign-key column is headed by the foreign key's name (its id when it has none) and
  holds the referenced row's natural key, a composite one as JSON array text. A seed whose rows a script computes
  exports those rows with their derived `@id`, and refuses an import (400).
- `GET /api/reference-types/<id>/usage` lists the attributes that use a reference type and how each database stores it.
- `GET /api/model/index?locale=fr` fills the display names from French, falling back as the settings say.
- A seed saved through the API (an element save, `POST /api/model/batch`) or by an agent may give its `columns` and its
  `key` by name (a table's column and unique constraint names, an entity's attribute names and to-one end roles) and a
  row's cells as a `values` object keyed by those columns. The seed is stored with ids and one cell per column; a name
  that finds nothing, or several, is MQ1002 and nothing is written (docs/mcp.md, "Seeds by name"). Templates find a
  seed by its name with `seed_named "<name>"` and one of its rows by key with `seed_row`.

**Rename, retire or merge codes.** Databases store reference rows by code, so a code change moves data. Four batch
operations (`POST /api/model/batch`, MCP `apply_batch`, `maquettiste model apply`) make the change and record it once
for every environment: `rename-code` (`id`, `code`, `to`) gives a row a new code, `retire-code` (`id`, `code`, `to`)
removes a row and moves its uses to another live code, `merge-reference-types` (`id`, `target`, optional `codes`) moves
every use of one type to another, and `rename-reference-type` (`id`, `name`) renames a type. Each rewrites every
default, `allowedValues` entry and seed cell that names a moved code, keeps the old code in the type's `formerCodes` (`{
code, replacedBy }`, a row id), and records one `value-map` migration fact per database that stores the codes, which
sql-ddl turns into a data step on PostgreSQL. A dry run lists what it would rewrite (`usage`) and the facts. One
refactor per type per batch; a refusal is MQ7020 with the reason. A former code stays understood: a seed import skips a
row that names one, `names-to-ids` turns it into its row's id, and csharp-dapper keeps an obsolete alias for it; a
default, `allowedValues` entry or seed cell that names one is MQ7019. A former code that is also a live code, is listed
twice or does not fit the type's code is MQ7017, and a `replacedBy` that is not a row of the type is MQ7018. The
[reference data guide](guides/reference-data-and-seeds.md#15-rename-retire-or-merge-codes) walks through all four on a
billing model. The editor has no menu for them yet: the batch endpoint takes them, and the type's JSON form edits
`formerCodes`.

Enums are stored as `int` or `string` columns. Storing an enum through a lookup table (`enumStorage` or a mapping's `storage`
set to `lookup`) is no longer offered: a file that still uses it does not load and reports error MQ7012. Convert the enum to a
reference type (its members become the rows of a seed) and pick the reference type's storage strategy, for example a lookup
table, under `referenceData.strategies`.

Tags and categories can be declared globally (`model/vocabularies/tags.json`, `categories.json`) and per domain: a tag vocabulary
or category tree with a `package` belongs to that domain and the domains nested in it (`model/vocabularies/<name>-tags.json`,
`<name>-categories.json`), at most one of each per scope (MQ1009; a second verb vocabulary is MQ1009 too). An element may use the tags and categories of its own domain,
of every enclosing domain and the global ones; one declared only in another domain is error MQ2008, and a domain vocabulary may
not redeclare a key or category name of the global vocabulary or of an enclosing domain (MQ3021).

**Tags already in use.** A model can use tags before it has a vocabulary; nothing checks them then. The first tag you add on
Settings › Tags (or on a domain's Tags tab) creates the vocabulary and declares the tags already in use with it, so none of them
turns into a note. Later, a tag used but declared nowhere on the element's chain is listed under **Tags in use, not declared**,
with its uses: **Add** declares it (or **Add all**). In the Problems panel each such tag is one note (MQ2006) with its count, not
one per use.

**Rename or remove a tag everywhere.** Each tag shows how many uses it has (hover for some of the elements). The pencil renames it
in the vocabulary and in every use; renaming to a key the vocabulary has already merges the two. The bin removes a tag nothing
uses at once, and asks first for one in use. Check several tags (declared or not) and **Remove everywhere…** removes them all from
the vocabulary and from every element and sub-element that uses them. Each is one undo step. On a domain's Tags tab only the
domain's own uses change: a tag the domain declares itself is kept when the global one with the same key goes. From the command
line or an agent: `apply_batch` with `{ "op": "retag", "tags": [...], "name": "<new key>", "package": "<domain>" }`
(`name` to rename, `package` for a domain's vocabulary), and `tag_usage` for the counts.

**Turn tags into a property.** Tags that carry a value, such as `status:draft` and `status:paid`, read better as a
custom property once one exists. The batch operation `tags-to-property` moves them:
`{ "op": "tags-to-property", "prefix": "status:", "name": "status" }` takes every tag that starts with `status:` off
each element and sub-element that holds it (in the scope `retag` would change; `package` for a domain's vocabulary) and
writes what follows the prefix into its `status` property. A property schema that applies to the holder must declare
the property, and it decides the value: a string takes one suffix, an array of strings all of them in their order, an
integer, number or boolean one parsed as written (`3`, `2.5`, `true`), an `enum` one of its values, and an `x-ref` the
id the suffix names, matched as `names-to-ids` matches names. The moved tags leave the vocabulary too, except a tag
that something without properties still uses (a relation end, for example): its declaration stays. With
`"elementIds": [...]` only those elements change and the declarations stay. Nothing is written when one holder cannot
take its value: no schema declares the property, the suffixes do not fit (two for a string, `big` for an integer), or
the holder already has another value there; each such holder is MQ5001 at its property. No matching tag is MQ1002.

## Bulk changes as rows

When you need to change many elements the same way (fix the descriptions of a hundred attributes, set a length on every
code column, add a dozen enum members), you can take them out of the model as rows, edit the rows in a spreadsheet, a
script or another tool, and bring them back. The import checks every row against the model, shows you what would change,
and applies all of it as one change, with the usual checks, or nothing at all. The model files stay the record; rows are
only a way in and out.

**A row set** is the elements of one kind, or the items of one list inside them:

- **Element rows**: one row per element of a kind (entities, enums, tables, reference types, ...).
- **List rows**: one row per item of a list inside those elements, for example an entity's `attributes`, an enum's
  `members` or a table's `columns`. Each row names the element that holds it.

The same filters as the explorers' bulk reads pick the elements: a domain, a tag, a category, a stereotype, a name that
contains some text, or a list of ids. Rows come in name order; list rows follow their element, then the list's own order.

**The columns.** Three columns start with `@`:

| Column | Element rows | List rows |
|---|---|---|
| `@id` | the element's id; empty for a new element | the item's id; empty for a new item |
| `@parent` | (none) | the id of the element that holds the item |
| `@hash` | the element's version when you exported it | the holding element's version, on each of its items |

The other columns are the fields, written as paths: `name`, `description`, `key.strategy` (a field inside `key`),
`properties.owner` (a custom property). By default you get every field the exported elements use, in the order the
editor shows them; you can also name the fields you want. Lists never appear as one cell (they have their own rows), and
ids are never fields. References hold ids (a package, a category, a type), as in the model files. A field whose members
are named by ids (such as the column records of a binding) is one cell holding the whole object, not a column per id. A
field whose own name holds a dot is left out, because a path cannot name it; the import leaves it as it is.

**The cells.** CSV files are UTF-8, comma separated, with one row per line, the same rules as seed CSV files: text in
quotes is always text; a cell without quotes is a number, `true`, `false`, a list (`["a","b"]`) or an object when it reads
as one, and text otherwise; an empty cell means "no value". Spreadsheet programs keep these rules when they save CSV. The
JSON form, for scripts, is `{ "kind", "list", "columns": [...], "rows": [ { "@id": ..., "<path>": value } ] }`, where a missing
or `null` field means "no value".

**How the import compares.** For each row:

1. It finds the element (or item) by `@id`. An empty `@id` adds a new one; so does an id that nothing in the model uses yet,
   with an empty `@hash`, so another tool can choose the ids. A new list item goes at the end of its element's list. An id
   that nothing uses with a `@hash` filled in is refused as not found: the row was exported, so its element was deleted
   since.
2. If `@hash` is filled in and the element changed since you exported it, the row is refused as a conflict: export again
   and redo that row. Leave `@hash` empty to skip this check.
3. It compares each cell: an empty cell removes the field, a value sets it, and a value equal to the current one changes
   nothing. A field that holds an explicit `null` exports as an empty cell and stays as it is.

Rows that change nothing are counted as unchanged. **Rows never delete**: a row you remove from the file leaves its element
as it is. Two rows for the same element, an id of another kind, or a `@parent` that is not an element of the kind are
refused. If any row is refused, nothing is written and the answer lists those rows with the reason. Row numbers count
every line after the header, blank lines included, so row 2 is the second line below the header.

**What rows change.** Rows change existing elements and add items to their lists. They add new elements only when one row
is enough to make a valid element: an enum, say, but not an entity with a key, since the key needs attributes, which are
rows of another set. Create those in the editor, or with a batch (`apply_batch`), then fill them in with rows.

**Sizes and separators.** Files must be comma separated; a file saved with semicolons is refused with that reason (save
it again as CSV with commas). The editor and its API take an import of up to 4 MB. For a bigger file, use the command
line or the agent server, which have no such limit, or export and import one domain at a time.

**In the editor.** In the Domain model explorer, the menu of the root and of each domain has **Export rows…** and **Import
rows…**. Export rows asks for the kind and, optionally, a list, and downloads `<kind>.csv` or `<kind>-<list>.csv` (from a
domain's menu, only that domain's elements and those of the domains under it). Import rows asks for the kind and list,
takes pasted text or a file (it shows the file's name and size, not its text, and says at once when the file is over
4 MB), and
**Preview** shows the counts, a table of the rows that change, are added or are refused (with the element's name and the
changed columns) and the problems the change would add. **Apply** writes it as one change that Undo takes back.

**Example** (the billing sample): give two of Customer's attributes better descriptions.

```sh
maquettiste model export-rows --kind entity --list attributes --fields name,description --ids 01J92P0V0ETQKXXP951CMMNHH3 --out attributes.csv
```

```csv
@id,@parent,@hash,name,description
01J92P0V0KGPC29TQQG8R57EBM,01J92P0V0ETQKXXP951CMMNHH3,99c25f7e...,id,
01J92P0V0MS09YFZHX07JQ3KMN,01J92P0V0ETQKXXP951CMMNHH3,99c25f7e...,name,
01J92P0V0NRX99014KNVAZGPEW,01J92P0V0ETQKXXP951CMMNHH3,99c25f7e...,email,
01J92P0V0P4MBJRM6QN6H0RSVP,01J92P0V0ETQKXXP951CMMNHH3,99c25f7e...,customerSince,
```

Fill in the two descriptions (`The customer's legal name.` and `Where invoices are sent.`), save, then preview and apply:

```sh
maquettiste model import-rows --kind entity --list attributes attributes.csv
# row 2  changed  name  description
# row 3  changed  email  description
# (the diff of customer.json, then the problems the change adds or removes)
maquettiste model import-rows --kind entity --list attributes attributes.csv --apply
```

Both rows change one file, so the import is one update of Customer. The agent server's `export_rows` and `import_rows`
(docs/mcp.md) and the editor's API (`GET` and `POST /api/model/rows`, docs/api/openapi.yaml) do the same. Seeds keep their
own CSV (Import CSV and Export CSV on a seed); rows are for the elements themselves.

`--package` takes only the elements directly in that domain. Add `--nested` to include the domains under the given domain,
at any depth. The API's `nested=true` and the agent server's `nested: true` do the same. Without `--package`, `--nested`
changes nothing.

For scripts on a large model, the JSON export can be read in pages (`limit` and `cursor`, then the `next` it answers), and
one import can carry several row sets (`{ "sets": [...] }`, or `sets` on `import_rows`), say an entity's rows and its
attributes' rows, as one change.

### Bulk editing in the editor

The editor changes many elements at once through the same rows, so every bulk change is previewed and applied as one
change that Undo takes back. Nothing reads the whole model on its own: lists are read in pages as you scroll or search.

- **Select across kinds.** In the explorer, Ctrl+click (Cmd+click) adds or removes an element, Shift+click and
  Shift+arrows select a range. Entities, enums, processes and any other elements can be selected together; the right-click
  menu then offers what all of them offer.
- **The panel for many elements.** With several elements selected, the inspector shows how many of each kind there are,
  their stereotypes and tags (a solid chip is on all of them, a dashed one on some, with a button to add it to all), the
  plain fields every selected kind has (Mixed when they differ), **Export rows of these** and **Delete**. A stereotype or
  tag change leaves out the kinds that cannot carry it, and says how many. Emptying a Mixed field changes nothing; the
  clear button beside a field removes its value on all of them.
- **Open as table.** On a kind folder or a domain, **Open as table** shows the elements of that kind (or the items of one
  of their lists, such as attributes) as rows in an editor tab. **Columns** picks the columns. Type in a cell, paste a block
  from a spreadsheet, or fill down with Ctrl+D (Cmd+D); edited cells wait until **Review changes**, which shows what the
  import would do, then **Apply**. Only the cells you edited are sent. A row whose element changed since it was read is
  refused: **Read again** reads the rows anew and keeps your edits over them. Closing the tab with edits not applied asks
  first.
- **Find and replace.** On the Domain model root (the whole model), a domain (with the domains under it) or a selection
  (**Find and replace in these…**): the text to find (Match case, Whole word), the columns to search (name, description,
  any other text columns), the kinds and, if you want, their lists. **Find** lists every change (element, column, before
  and after) with the import's preview; **Replace all** applies them as one change. Renaming is safe: elements point at
  each other by id, never by name, so no reference breaks. Ids and references are never changed.
- **Fix all.** When the Problems panel shows two or more findings of one rule whose quick fix needs no choice, a **Fix
  all** button for that rule (named in plain words, the rule id in its tooltip) fixes them together: it shows how many
  elements change and which problems go away or appear, then applies them as one change. Findings whose fix needs a
  choice, or cannot be worked out, are skipped and counted.

## Extending the model and the generation

Four kinds of files let a project add to what Maquettiste knows, without changing Maquettiste itself. All four are plain
files under `.maquettiste/`, so the editor, the command line, an agent and git see the same thing:

| What | Where | What it adds |
| --- | --- | --- |
| Custom properties | `.maquettiste/extensions/<name>.json` | Fields of your own on elements, shown in the inspector, checked by validation, read by templates |
| Script rules | `.maquettiste/extensions/rules/<name>.js` | Checks of your own, reported like the built-in rules |
| Rows scripts | `.maquettiste/extensions/seeds/<name>.js` | A seed's rows, computed from the model |
| Pack scripts | `.maquettiste/templates/<pack>/*.js` | Helpers, selectors, filters and transforms for one template pack |

In the editor, the **Extensions** node of the Generate explorer lists the custom property schemas and the script rules.
Its row has **New property schema…** and **New script rule…**; a click on the node or on a file opens the **Extensions**
tab beside the pack tabs. The tab lists the files (Custom properties, then Script rules) with **New property schema…**,
**New script rule…**, **Rename…** and **Delete…** above them, shows the chosen file in the code editor, and lists below it
the **Problems** of that file. Save (or Ctrl+S) writes the file on disk with the hash it was read with: when the file changed
on disk meanwhile, a bar offers Keep mine, Take theirs and Compare, as on a pack's Templates tab. A file save is not an undo
step: Undo and Redo cover model edits only, so rename or edit the file back to go back. An agent does the same with the MCP
tools `list_extension_files`, `read_extension_file`, `write_extension_file`, `move_extension_file` and
`delete_extension_file` (docs/mcp.md), and the editor API with `/api/extensions/files` and `/api/extensions/file`.

### Custom properties (`extensions/*.json`)

An extension schema declares properties that elements may carry in their `properties` object. The file holds:

| Member | Meaning |
| --- | --- |
| `name` | Required. A name for the set, shown nowhere else but in messages. |
| `description` | Optional. Shown as the hint of the inspector's fields. |
| `appliesTo.kinds` | The element kinds that get the properties: `entity`, `relation`, `enum`, `attribute`, `enum-member`, `column`, `check`, `table`, `process`, `guard`, `action`, `invoke`, `gate`, `actor`, `constraint` and the other kinds of the model. Empty or absent: every kind except `guard`, `action`, `invoke`, `gate` and `check`, which a schema reaches only by naming them or through a stereotype they carry. |
| `appliesTo.stereotypes` | Optional. Stereotype keys: when set, only elements that carry one of them get the properties. |
| `properties` | Required. A JSON Schema `properties` object: one schema per property name (`type`, `enum`, `minimum`, `maximum`, `pattern`, `items` and the rest of JSON Schema). |
| `required` | Optional. The property names an applicable element must set. |

The file's own schema is `.maquettiste/.schema/v1/extension.json`. On the Extensions tab the file is checked against it as
you type: a member it does not know, a kind that does not exist or a missing `properties` shows at once under Problems
(marked `schema`) and in the editor. A save that does not pass is refused with MQ5004 and writes nothing; one that passes is
written in the canonical form (the editor then shows the file as written). A file written by hand that is not valid is left
out of the model with MQ5004, and its properties go unchecked until it is fixed.

The parts of a process take properties too: a process's `guards`, `actions` and transition `gate`s, a state's `invoke`s and
an operation's `guards`. The first four also take `stereotypes`, which judge and give defaults as they do on a state.

`check` covers an entity's checks and a table's. Templates read `properties` on each, and a check that a stereotype gives its
carriers, or that a binding writes into a table, brings the properties it was declared with. Properties on a check describe
it for a pack: they never reach the check's SQL or a migration. A table's check holds `properties` only, not `stereotypes`.
A fold into a stereotype refuses a table check that holds properties, since a redefinition cannot hold them.

For example, `.maquettiste/extensions/retention.json` gives every entity with the `audited` stereotype a retention period:

```json
{
  "name": "retention",
  "description": "How long audited records are kept.",
  "appliesTo": {
    "kinds": ["entity"],
    "stereotypes": ["audited"]
  },
  "properties": {
    "retentionDays": {
      "type": "integer",
      "minimum": 1
    }
  }
}
```

The inspector of an audited entity then shows a **Custom properties** section with a **retentionDays** field. The section
has one field per property: a text box, a number box, a checkbox for a boolean, a picker for an `enum`, and comma-separated
values for an array. A value saves into the element's `properties` (`"properties": { "retentionDays": 365 }`); a stereotype's
`defaultProperties` show as the field's placeholder and apply when the element sets no value of its own. Keys no schema
declares are the element's property bag, edited under the custom properties (free keys, text values unless you pick
Number or True/false) and read by templates the same way. For attributes and enum members the properties are validated
and reach the templates the same way; edit them in the element's JSON. A table column's own properties edit in the
table inspector's column section, as a property bag. Validation reports a value that does not match as MQ5001 on `/properties/<name>`, and templates read the merged value
as `entity.properties.retentionDays`.

#### Example: who makes a lifecycle's decisions

Custom properties can describe behaviour the engine does not know, for a pack to build. For example, a team may want each
decision in a lifecycle to be made by a person (`manual`), by AI with a person confirming (`copilot`), or by AI alone
(`autopilot`). `.maquettiste/extensions/ai-mode.json` gives processes and states that choice:

```json
{
  "name": "ai-mode",
  "description": "Who makes a decision: a person, AI with a person confirming, or AI alone.",
  "appliesTo": { "kinds": ["process", "state"] },
  "properties": {
    "aiMode": { "type": "string", "enum": ["manual", "copilot", "autopilot"] }
  }
}
```

- The process holds the lifecycle's default: `"properties": { "aiMode": "copilot" }`.
- A decision is a state that waits for one event per path. It holds its own `aiMode` only when it differs from the
  default. A choice state is not a good holder: it picks a path from the data at once, so nobody makes a decision there.
- The inspector of a process or a state shows an **aiMode** picker, and validation refuses any other value (MQ5001).
- Templates read `state.properties.aiMode` and fall back to the process's value themselves.

The engine gives `aiMode` no meaning: simulation and scenarios ignore it, and nothing checks how it is used. Rules that go
with it belong to the pack. For example, a pack may treat any transition with a gate as manual, since signatures are
always given by people. An actor for the AI agent, allowed to send the decision's events, lets scenarios show it
choosing a path.

#### Example: how links follow revisions

The `links` list of a type's `revisions` block says what a revise of that type does to its links: **Stay**, **Move** or
**Duplicate** (see [Revisions](#revisions)). Some teams also need to say what a link does when the item it *points at* is
revised, and how many revisions of an item are in force at once. The engine has no words for these, so custom properties
can carry them for a pack. `.maquettiste/extensions/revision-links.json` gives relations three properties:

```json
{
  "name": "revision-links",
  "description": "What a link does when the item it points at is revised.",
  "appliesTo": { "kinds": ["relation"] },
  "properties": {
    "targetEnd": { "type": "string", "x-ref": { "kind": "end", "of": "$element" } },
    "targetBinding": { "type": "string", "enum": ["pinned", "floating", "float-then-freeze"] },
    "reResolve": { "type": "boolean" }
  }
}
```

- `targetEnd` names the end whose item gets revised. A relation's properties belong to the whole relation, not to one end,
  so this says which way the other two read. Its value is the end's id; a role name is MQ2010.
- `targetBinding` says what the link does when the target gets a new revision that comes into force. `pinned`: it stays on
  the revision it points at. `floating`: it moves to the new revision. `float-then-freeze`: it moves while the item holding it
  is still in draft, and stays put once that item is released.
- `reResolve` says that when the item holding the link is revised, the link its new revision gets (moved or duplicated, as
  the `links` list says) points at the target's latest revision in force, not the one the earlier revision pointed at.

`.maquettiste/extensions/revision-policy.json` gives entities the policy for their own revisions:

```json
{
  "name": "revision-policy",
  "description": "Whether one or several revisions of an item are in force at once.",
  "appliesTo": { "kinds": ["entity"] },
  "properties": {
    "revisionPolicy": { "type": "string", "enum": ["single-effective", "multiple-effective"] }
  }
}
```

With `single-effective`, a new revision coming into force replaces the one before it. With `multiple-effective`, several
are in force together, and each ends by its own rule.

Two built-in parts complete the picture:

- **Whether a revision is in force** can be a lifecycle on the type, such as Not yet effective, Effective, Superseded and
  Closed. Rights, trigger points and `in_state` can then read it, and scenarios can run it.
- **Checks and actions on these events** can be trigger points on your own verbs. Add verbs such as `float` and `pin`
  (see [Verbs](#verbs)), then trigger points that name them. A check with Severity Error refuses the step, and one with
  Warning lets it through with a warning; an action runs before the checks, with the change, or after commit. Checks and
  actions when the holder is revised go on `revise`. Narrow such points by type or with **Only if**: `ends` fits only
  `connect`, `disconnect`, `read`, `modify`, `freeze` and `thaw` (MQ8102), and the pack reads the relation's properties to
  know which links a point concerns.

The engine gives these properties no meaning. In a scenario, nothing moves a link when its target is revised, and one
object's revision coming into force does not change another's: both wait for scenarios across objects. Nothing checks how
the properties combine. A pack that reads them can build all of it.

#### Translatable properties (`x-translatable`)

A top-level string property of an extension file, or of a stereotype's `parameters`, can be marked
`"x-translatable": true`. Its text is then translated per locale like a display name or a description (see
[Translating the model in the editor](#translating-the-model-in-the-editor)), and templates read a locale's text with
`translate(entity, "properties/<name>")`, which walks the fallback chain to the element's own value. For example,
`.maquettiste/extensions/invoice-texts.json` gives every entity a footer text that each locale can translate:

```json
{
  "name": "invoice-texts",
  "appliesTo": { "kinds": ["entity"] },
  "properties": {
    "footer": { "type": "string", "x-translatable": true }
  }
}
```

The holders that are translated are the ones localization knows: the domain kinds and their attributes, enum members,
process states, transitions, events, guards, actions, invokes and gates. The keyword anywhere else is an error, MQ7212: under a nested schema, on a
property that is not a string, or with a value that is not `true` or `false`. A mark on a schema whose `appliesTo` kinds
all lack translations (tables, checks and other physical objects, mappings, diagrams, the vocabulary containers) is the warning
MQ7213, since it does nothing there. Both are reported on the extension file, or on the stereotype at
`/parameters/properties/<name>/x-translatable`.

#### Typed links (`x-ref`)

A property schema may type its value as a link with the `x-ref` keyword (`common.json#/$defs/xRef`): on a string, or on
an array's items, `"x-ref": { "kind": "entity" }` says the value is the id of an entity. The value stays an id, so a
rename changes nothing in the property, and where used (`get_references`) lists it with the schema that types it.

| Key | Meaning |
| --- | --- |
| `kind` | Required. An element kind (`entity`, `table`, ...), a sub-element kind (`attribute`, `column`, `enum-member`, `row`, ...) or a list of them. `operation`, `outcome`, `error`, `member`, `custom` and `custom:<type>` are accepted now; their values dangle (MQ2001) until those kinds arrive. |
| `of` | Sub-element kinds only. `"$element"`: a member of the element that holds the value, of its base entities or of its stereotypes (a column property may name a sibling column). An element id: a row of a seed of that element. |
| `sameDatabase` | Physical kinds only. The target is in the database of the element that holds the value. |
| `optional` | Whether a delete with `remove-references` may clear the value. Default `false`. |

For example, `.maquettiste/extensions/listing.json` lets an entity name the attribute its lists sort by:

```json
{
  "name": "listing",
  "appliesTo": { "kinds": ["entity"] },
  "properties": {
    "defaultSort": { "type": "string", "x-ref": { "kind": "attribute", "of": "$element", "optional": true } }
  }
}
```

Validation checks each value: a name or other text where the id belongs is MQ2010, an id that does not exist MQ2001, an
id of another kind MQ2002, and a target out of scope MQ2011 (a member of another element, a row of another list, another
database, an element with no single database for `sameDatabase`, or a stereotype default under `of: "$element"` or
`sameDatabase`, since a default serves many elements). A malformed or misplaced `x-ref` (an unknown kind or key, `of` or
`sameDatabase` where they do not fit, an `of` naming no element, a keyword not on a string or under `allOf`, `anyOf` and
the other applicators the link walk does not follow) is MQ2009 on the extension file.

**Names to ids.** A value written as a name (by hand, or before the schema typed the property) stays MQ2010 until it
becomes an id. The batch operation `names-to-ids` converts them all at once: `apply_batch` or `maquettiste model apply`
with `{ "op": "names-to-ids" }` looks at every document with typed values, stereotype defaults included, and
`"elementIds": [...]` (ids or names such as `@entity:Invoice`) limits it to those elements. Each name is matched against
what the keyword allows and its scope admits: an element by its name or a longer form such as `Billing.Invoice` (a
stereotype by its key), and within `of` a member by its own name (`issuedOn`), a column by its physical name and a row
of the list by its code. A value that finds one target gets its id; one that finds nothing, or several, is MQ2010 at the
value, and the whole batch is refused, so nothing changes until every name finds one target. A value that is already an
id is left alone, so a second run writes nothing. Preview it with `--dry-run` (`dryRun` for `apply_batch`).

Deletes treat a typed value as a reference. A plain delete refuses while one names the element. `remove-references`
clears an optional value and refuses a required one; `delete-dependents` clears it either way and keeps the element that
holds it. Either refuses (MQ2001, naming the property and the schema) when a schema that declares the property would
fail without the value: its `required` lists the property, or an array drops below its `minItems`. A save that removes a
sub-element (an attribute, a column, a member) clears the optional values that name it in every file, the saved one
included; a required value makes the save invalid, with MQ2001 at the value.

A pack's `parameterSchema` takes `x-ref` too. Its values are settings in `maquettiste.json`, so the pack load checks
them (`maquettiste validate`, and the MCP `plan` and `get_pack`): MQ2010, MQ2001, MQ2002 and MQ2011 at
`/packs/<name>/parameters/<key>`, and MQ2009 in `pack.json`, where `of: "$element"` and `sameDatabase` do not fit
because no element holds a parameter. A plain delete of an element that a parameter value names refuses with MQ2001 in
`maquettiste.json`. `remove-references` (an optional value) and `delete-dependents` remove the entry, or its array item,
in the same change, unless the parameter schema requires the parameter or its `minItems` would fail; a save that removes
a sub-element does the same with optional values. The delete plan lists those entries under `settings`, and warns about
an `of` in an extension or pack file that names the deleted element: once the element is gone, that keyword is MQ2009.

### Stereotype rules and parameters

A stereotype (`model/vocabularies/stereotypes/`) can say how it combines with others, and can type the custom properties
of the elements that carry it. Until the stereotype form follows, edit these keys in the stereotype's JSON.

| Key | Meaning |
| --- | --- |
| `group` | A label, not a link. An element carries at most one stereotype of a group (MQ2013). |
| `requires` | Stereotype keys an element that carries this one must also carry (MQ2014). |
| `conflicts` | Stereotype keys an element that carries this one must not carry (MQ2015). |
| `implies` | Stereotype keys applied with this one: an element that carries it carries them too. |
| `parameters` | `{ "properties": {...}, "required": [...] }`, shaped like an extension file: one JSON Schema per property name (`x-ref` and `x-translatable` included) and the names each carrier must have. |

`requires`, `conflicts` and `implies` hold keys, as an element's `stereotypes` does, and the keys are references: a
stereotype they name cannot be deleted plainly. An element's stereotypes are its own plus the ones they imply. The
implied ones come first and its own after, so where two give the same default property, its own stereotype wins, and an
element that lists an implied stereotype itself keeps its own entry. Implied stereotypes give virtual attributes, table
storage and defaults exactly as listed ones do, and templates see them in `stereotypes`, each implied one with
`implied_by` (the key of the stereotype that implies it). Implication is one level: a stereotype that implies one that
implies others is MQ2017, which also refuses a cycle.

The rules judge every element on its own and implied stereotypes together. Two of one group are MQ2013, a missing
required one MQ2014 and two that conflict MQ2015, each at the later stereotype's entry in the element's `stereotypes`
(for an implied one, the entry of the stereotype that implies it). An implied stereotype that does not apply to the
element's kind is MQ2004 at the implying entry. On the stereotype itself, MQ2016 reports a `requires`, `conflicts` or
`implies` entry that names an unknown key or the stereotype itself, a conflict with a stereotype it requires or implies,
and an implied stereotype of its own group. A save is judged on every element the change reaches, so giving an implied
stereotype a group that one of its carriers already fills is refused on that carrier.

For example, a `deletion` group keeps soft and hard deletes apart, and `audited` types its retention period:

```json
{
  "kind": "stereotype",
  "key": "audited",
  "name": "Audited",
  "appliesTo": ["entity", "table"],
  "parameters": {
    "properties": {
      "retentionDays": { "type": "integer", "minimum": 1 }
    },
    "required": ["retentionDays"]
  },
  "defaultProperties": { "retentionDays": 2555 }
}
```

Values stay in each element's `properties`, where templates read them merged with the defaults
(`table.properties.retentionDays`). A value that fails the parameters is MQ2018 at `/properties/<name>`; a required
parameter that neither the element nor a default sets is MQ2018 at the stereotype's entry. Defaults live only in
`defaultProperties` (a `default` keyword in the schema is ignored), and each is checked against its own property schema
without `required`, so a stereotype may leave a required parameter to the elements that carry it (MQ2018 at
`/defaultProperties/<name>`). `parameters` that is not a valid schema, or a `required` that names an undeclared
parameter, is MQ2019; a malformed `x-ref` in it is MQ2009 on the stereotype. MCP `get_schema` lists the parameters of
the stereotypes that may apply to a kind under `stereotypeParameters`.

### Custom kinds (`extensions/kinds/*.json`)

A project can declare kinds of its own for facts no built-in kind holds, such as settings, messages or feature flags.
Each kind is one file, `.maquettiste/extensions/kinds/<type>.json`, and its elements are files of `kind: "custom"` under
`model/custom/<type>/`. An element of a custom kind has what every element has (an id, a name, a package, a description,
tags, stereotypes) and a `content` object that the kind's schema checks. The engine gives the content no meaning; it
indexes it, checks it, translates it and hands it to templates.

| Key | Meaning |
| --- | --- |
| `type` | The kind's key, kebab-case, equal to the file name (`feature-flag` in `kinds/feature-flag.json`). Elements name it in their `type`. |
| `displayName`, `pluralName` | How tools and templates call the kind; absent, the type and its plural. |
| `description` | Text for people. |
| `properties` | One JSON Schema per content key, as in an extension file, with `x-ref`, `x-translatable` and `x-member`. |
| `required` | The content keys every element of the kind must set. |

For example, a `feature-flag` kind and one flag in the Billing domain:

```json
{
  "type": "feature-flag",
  "displayName": "Feature flag",
  "pluralName": "Feature flags",
  "properties": {
    "enabled": { "type": "boolean" },
    "rollout": { "type": "integer", "minimum": 0, "maximum": 100 },
    "owner": { "type": "string", "x-ref": { "kind": "actor", "optional": true } }
  },
  "required": ["enabled"]
}
```

```json
{
  "kind": "custom",
  "name": "early_invoicing",
  "package": "<id of Billing>",
  "type": "feature-flag",
  "content": { "enabled": false, "rollout": 10 }
}
```

A custom element's name is unique per type and package. An `x-ref` in its content is a reference like any other: the
element it names cannot be deleted plainly, and `get_references` lists the link. A template reads the same links with
`referenced_by <element or id> ["<field>"]`, and a page per custom element can list what links to it; its unit renders
again when a link comes or goes, or a holder changes. Each row has `id`, `kind`, `field`, `status` (the holder's own),
`from` (the holder) and `owner` (the element whose file holds it). `from` and `owner` are null when templates have no
object for it (a table's check, a stereotype's member, a mapping file), so test them first.
An `x-ref` anywhere in the project,
in a custom property schema too, can name a custom kind as `{ "kind": "custom:feature-flag" }`.

**Members.** An array marked `"x-member": true`, whose items are objects, makes each item a member: a sub-element with
an id the engine mints on save, so the item schema declares no `id`. Members nest, and a member whose item schema
declares a string `name` is named by it; two members of one array may not share a name (MQ3001). A content value with
`"x-ref": { "kind": "member" }` names a member of any custom element; with `"of": "$element"`, a member of the same
element (MQ2011 otherwise). Removing a member that a required value names is refused, and a delete with
`remove-references` clears the optional ones.

**Rules.** A custom kind file that is invalid (its `type` differs from its file name, its `properties` do not compile,
its `required` names an undeclared key) is MQ1017, a misplaced `x-member` MQ1018 and a misplaced `x-translatable`
MQ7212. An element whose `type` names no custom kind file is MQ1019, and its content is not checked; content that fails
the schema (a required key missing, an undeclared key, a value of the wrong shape, a member without an id) is MQ3033.
Deleting or moving a custom kind file that elements use is refused, with one MQ1019 per element.

**Names.** Every name of a custom element carries its type, because names are unique per type:
`@custom:feature-flag.early_invoicing` or `@custom:feature-flag.Billing.early_invoicing` in a batch; the plain name is
not a form. A member adds its name, and a nested one its parents' names: `@member:message.invoice_sent.subject`. The
ids a batch mints for a custom element and its members come back under `ids.minted` with their longest form.

**Templates.** A unit `"for": "each custom:<type>"` renders once per element of that kind, with the variable `custom`:
the element's common fields, `type`, `type_display_name`, `type_plural_name`, `content` (the keys as written, a member
array as a list of members) and `members` (every member at any depth, a member before its nested ones). A member has
`name`, `array`, `owner`, `parent` and `content`. From any unit, `custom_named "<type>" "<name>"` finds an element by
name (`"Billing.early_invoicing"` qualifies it; `null` when none matches), and `lookup` takes the id of a custom
element or a member. A unit renders again when an element it read changes, and when the custom kind file of a
`custom` record it read changes. MCP `get_template_context` lists the kind's content keys under `custom.content`.

For example, a pack unit that writes one line per flag:

```json
{ "id": "flag", "template": "flag.scriban", "for": "each custom:feature-flag", "output": "src/Generated/flags/{{ custom.name }}.txt" }
```

```scriban
{{ custom.name }}={{ custom.content.enabled }} ({{ custom.content.rollout }} %)
```

**Translations.** A top-level string of the content, or of a member's items, marked `x-translatable` is translated
as the field `content/<name>` (see [Translating the model in the editor](#translating-the-model-in-the-editor)).

**Tools.** MCP `get_schema` takes `custom:<type>` and returns the element schema with the kind's content. The `kind`
filter of `get_model_index` and `get_elements`, and `--kind` of the CLI's `model export` and `model stats`, take
`custom` for every custom element and `custom:<type>` for one kind. `get_model_kinds` counts one `custom:<type>` row per
kind, and `get_resolved_model` has the scope `custom-elements`. The extension file tools list, read, write, move and
delete `kinds/<type>.json`, and `format_model` writes them in canonical form. An operation's `requires` can name a
custom element, a flag the operation needs for instance, and deleting the element is then refused while the operation
names it.

In the editor a custom element shows as "Custom element" and is edited as JSON. A form driven by the kind's schema, an
explorer section per custom kind, a member list editor and a custom kind editor on the Extensions screen come later.

### Stereotypes that contribute structure

Many tables repeat a few small structures: audit timestamps, a row version, an owner column with its foreign key. A
stereotype that applies to tables can carry them as **members**: `columns`, `primaryKey`, `uniques`, `foreignKeys`,
`checks` and `indexes`, written as a table file writes its own. Every table that carries the stereotype inherits its
members, whether the table is designed or imported, so the structure is written once and a change to it reaches every table. Until the stereotype form follows,
edit these keys in the stereotype's JSON. In billing terms, `audited` keeps its attributes and gains two columns and an
index:

```json
{
  "kind": "stereotype",
  "key": "audited",
  "name": "Audited",
  "appliesTo": ["entity", "table", "column"],
  "columns": [
    { "id": "01JC7AVD1TC0000000000000C1", "name": "created_at", "type": "datetimeoffset", "nullable": false,
      "defaultSql": { "*": "CURRENT_TIMESTAMP" } },
    { "id": "01JC7AVD1TC0000000000000C2", "name": "updated_at", "type": "datetimeoffset" }
  ],
  "indexes": [ { "id": "01JC7AVD1TC0000000000000X1", "columns": [ { "column": "01JC7AVD1TC0000000000000C1" } ] } ]
}
```

Members differ from a table's own in a few ways, which MQ2024 to MQ2026 check on the stereotype:

- A stereotype whose `appliesTo` leaves out `table` has no members, and a member column has no `attribute` or
  `sequence` (MQ2024).
- A member key, index or check names only the stereotype's own columns (MQ2025) and has no `name` (MQ2024): each table
  names it by the naming conventions, so two tables never share a constraint name. A member primary key needs an `id`.
- A member foreign key names its target with `referencesTable` (one fixed table) or `referencesParameter`: the name of
  a required parameter of the stereotype typed
  `{ "type": "string", "x-ref": { "kind": "table", "sameDatabase": true } }` (MQ2026). Each table that carries the
  stereotype then names a table of its own database in its `properties`; one without the value is MQ2018 and gets no
  such key.

**Keyed ids.** An inherited member's id in a table is `<tableKey>.<memberId>`: the table file's id.
The `notes` table inherits `updated_at` as `01K6BND0000000000000000001.01JC7AVD1TC0000000000000C2`. Seeds, keys,
indexes, binding fields and queries name an inherited member by its keyed id, never by the member id alone (MQ4008 then
gives the keyed form), and `get_references` on a member lists every table and file that names a copy of it. MCP
`get_database_view` and `get_resolved_model` show each member's keyed id and `memberOrigin`: where it comes from
(`stereotype`, `schema-default` or `package-default`), the stereotype, the member id and the facets the table
redefines; own members have none. Templates read the same as `member_origin`, and sql-ddl writes inherited members as
it writes own ones.

**Order.** A table lists its own members first (its own columns), then the inherited ones: stereotype by stereotype in the order of its effective set, each in the stereotype's
order. Inherited checks continue the numbering of the table's own checks.

**Defaults.** A database schema entry and a package can list `defaultStereotypes`, which apply a stereotype to every
element they hold in one line. On the schema entry of database `main`:

```json
{ "id": "01J92P0V1RC04SKQ5353EAKHG2", "name": "billing", "defaultStereotypes": ["audited"] }
```

Now every table of schema `billing` carries `audited`. A schema's defaults reach its tables, views, sequences, routines,
database types and SQL objects; a package's reach every element of the package and its sub-packages (a seed takes its target's package, a scenario its process's). An element's stereotypes are
built in layers: the schema's defaults, then the package defaults from the outermost package in, then its own
`stereotypes`, each layer with the stereotypes it implies first; a key listed twice keeps its last place. A default
skips an element whose kind it does not apply to, so the schema default above gives nothing to a view or a sequence,
with no MQ2004. Group, requires and conflict rules judge the whole set (MQ2013 to MQ2015), and a finding about a default
names the schema or package that gives it; a default list with two stereotypes of one group, or two that conflict, is
MQ2031. Defaults reach top-level elements only, never columns, attributes or process nodes, and databases and the
project have none: list the schemas.

**Exceptions per table.** A table says only what differs:

- `excludeStereotypes` drops a stereotype a default gives, with the stereotypes it implies. An own stereotype, or one an
  own stereotype implies, cannot be excluded (MQ2029); an entry no default gives excludes nothing (MQ2030, a warning).
- `excludes` drops inherited members by member id: `notes` keeps its own `created_at` with
  `"excludes": ["01JC7AVD1TC0000000000000C1", "01JC7AVD1TC0000000000000X1"]`. Excluding a column that a kept key,
  index or check uses is MQ2028: exclude that member too (here, the index).
- `redefines` changes facets of one member and keeps its keyed id: Product's table states
  `"redefines": [{ "member": "01JC7AVD1TC0000000000000C1", "nullable": true }]`, and its `created_at` follows
  `audited` for every other facet. MQ2027 refuses an entry that names a member the table does not inherit, names one
  twice, states no facet or states a facet its member does not take; MQ4078 (a warning) reports a facet equal to the
  inherited value, which only stops the table from following the stereotype for it.

| Member | Facets a redefinition may state |
| --- | --- |
| Column | `nullable`, `default`, `defaultSql`, `defaultName`, `comment`, `collation` |
| Primary key | `columns`, `name`, `clustered` |
| Unique | `columns`, `name`, `nullsNotDistinct` |
| Foreign key | `name`, `onDelete`, `onDeleteColumns`, `onUpdate`, `deferrable` |
| Index | `name`, `where`, `method`, `storage` |
| Check | `name` |

Types and a column's name cannot be redefined: the stereotype's check expressions and index predicates name its columns
in SQL. A table that needs another type or name excludes the member and declares its own column. Setting `default` or
`defaultSql` replaces an inherited default of either form, but no redefinition removes one. A key's `columns` lists the
whole new list (own column ids and keyed ids), and an index's `storage` replaces the inherited map. Two primary keys are
MQ4076: an inherited one beside the table's own or its entity's, or beside another stereotype's. A partitioned table
adds its partition column with a `columns` redefinition of the inherited key.

**Migration facts.** Members are columns and keys of each table that carries them, so a change to a stereotype records
facts table by table, as a change to an own column does: adding a member records nothing, removing one records a
pending `drop` per table, renaming one a complete `rename` per table and changes no table file, a widening records
nothing and a narrowing a pending `change-type` per table. An `excludes` entry is a `drop` for that table, and a
redefinition that makes a column not null is a `backfill`. To make tables that already hold the same columns inherit
them instead, use the fold: [Fold columns into a stereotype](guides/schema-changes.md#fold-columns-into-a-stereotype).
A fold that cannot apply (a column that differs in its type, a facet that differs without `redefine`, a target that is
not a designed or imported table file) is MQ4077, one per refused table, and writes nothing.

### Script rules (`extensions/rules/*.js`)

A script rule is a check of your own, written in JavaScript. Each file directly in `extensions/rules/` registers one or more
rules with `maquettiste.rule`:

```js
maquettiste.rule({
  id: "money-columns",
  severity: "warning",
  kinds: ["entity"],
  check(element, model, report) {
    (element.attributes || []).forEach((attribute, i) => {
      if (/(amount|price|total)$/i.test(attribute.name) && attribute.type !== "decimal") {
        report(`${attribute.name} holds money and should be a decimal.`, { pointer: `/attributes/${i}/type` });
      }
    });
    const referrers = model.referencesTo(element.id);
    if (element.tags && element.tags.includes("deprecated") && referrers.length > 0) {
      report(`${element.name} is deprecated but still used ${referrers.length} times.`, { severity: "info" });
    }
  },
});
```

| Part | Meaning |
| --- | --- |
| `id` | The rule's id, without spaces. Its findings are `x/<id>` (here `x/money-columns`). Two rules may not share an id. |
| `severity` | `error` (the default), `warning` or `info`. An error stops generation, and a save in the editor or by an agent that would introduce one is refused. |
| `kinds` | The element kinds the rule checks. Empty or absent: every kind. |
| `check(element, model, report)` | Called once for each element of those kinds. |
| `element` | The element's JSON as saved (the canonical document), read-only. |
| `model.get(id)` | An element, or a part of one such as an attribute, by id; `null` when there is none. Read-only. |
| `model.all(kind)` | Every element of a kind, ordered by name, then id. Read-only. |
| `model.referencesTo(id)` | Where an element or part is referenced: `{ fromElementId, fromId, jsonPointer, field, toId }` for each reference, diagrams and the element's own file included. |
| `model.withStereotype(key)`, `model.withTag(tag)`, `model.withProperty(key)` | The elements whose file lists that stereotype, that tag, or that key in its own `properties`, ordered by name, then id. Read-only. Faster than filtering `model.all`. |
| `model.byQualifiedName(name)` | What `model.get` returns for each element or part a qualified name finds, such as `@entity:Billing.Invoice` or `@attribute:Invoice.total` (the names batches take), ordered by id: one when the name is unique, several when it is ambiguous, none when it finds nothing. A malformed name is an error of the rule. |
| `report(message, { pointer, severity })` | One finding on the element. `pointer` is a JSON pointer into the element (`/name`, `/attributes/0/type`), so the finding points at the right line; `severity` overrides the rule's for this finding. |

**Whole-model rules.** A check about the model as a whole, such as "every reference type is used", is a rule with
`scope: "model"`. Its `check(model, report)` runs once per validation of the whole model instead of once per element,
and each `report` names the element or part the finding is about with `element` (an id); the finding lands on that file,
and `pointer` is relative to that part:

```js
maquettiste.rule({
  id: "unused-reference-types",
  severity: "warning",
  scope: "model",
  check(model, report) {
    for (const type of model.all("reference-type")) {
      if (model.referencesTo(type.id).length === 0) {
        report(`${type.name} is not used.`, { element: type.id, pointer: "/name" });
      }
    }
  },
});
```

A whole-model rule runs in `maquettiste validate`, the MCP `validate` tool without `elementIds`, generation and the
editor's full validation, and when settings are saved (raising its finding to an error there refuses the save). It does
not run when an element is saved, so it never refuses a save over elements the change did not touch. `kinds` does not
apply to it (giving both is MQ5002), and one call spends one `scriptStatements` budget for the whole model. An `element`
that names nothing, or a `report` without one, is MQ5002 on the rule file. The MCP tool `list_extension_files` marks
such a rule (`wholeModel`).

**Rules on the resolved model.** A rule with `scope: "resolved"` checks what generation sees instead of what the files
hold: its `check(element, model, report)` runs once per resolved object of its `kinds`, with `element` and `model` the
read-only resolved views pack scripts get (inherited and virtual attributes included, and the calculated values below).
`kinds` is required and takes resolved kinds (`entity`, `attribute`, `table`, `column`, ...); an attribute an entity
inherits is checked once per entity that holds it. `report(message, { pointer, severity })` lands on the file that
declares the object, and on its entity for an attribute the entity does not own. Resolved rules run in the checks after
resolution: `maquettiste validate`, the MCP `validate` tool, the editor's full validation and generation, where an error
stops the run before planning. They never run on an element save or in a preview, and `includeScriptRules: false` leaves
them out with the other script rules. Their results are cached by object and by what they read, as element rules' are.
`list_extension_files` marks such a rule (`resolved`).

```js
maquettiste.rule({
  id: "public-names-unique",
  scope: "resolved",
  kinds: ["entity"],
  check(entity, model, report) {
    const name = entity.calculated.publicName;
    const other = model.entities.find((e) => e.id !== entity.id && e.calculated.publicName === name);
    if (other) report(`${entity.name} and ${other.name} share the public name ${name}.`);
  },
});
```

**New script rule…** writes a rule that reports nothing until you edit it, with this contract in its comments. In the code
editor, completion offers `maquettiste.rule` (a whole rule), `report`, `element.` and `model.` members, the severities and
the kinds; typing `report(` or `model.all(` shows the arguments.

**Where the findings show.** A rule's findings are `x/<id>` everywhere: in the Problems panel (grouped by element, a click
opens the element at the pointer), under the rule file's Problems on the Extensions tab ("this file's rules report n
findings", each opening its element), in `maquettiste validate` (text, `--format json`, and `--format sarif`, whose rules
list carries every `x/` id seen), in the MCP tool `validate` and in generation, where an error stops the run. Script rules run
by default everywhere: the editor's validation, `maquettiste validate`, `generate`, and the MCP `validate` tool, whose
`includeScriptRules` is true unless you pass false.

**Severities in Settings › Validation.** The family **Extensions and script rules** holds the built-in rules about these
files: MQ5001 (a custom property value that fails its schema), MQ5002 (a rule or calculation script error), MQ5003 (a
rule or calculation script that broke a sandbox limit), MQ5004 (an invalid extension file), MQ5005 (a rule, rows or
calculation script that keeps state at its top level), MQ5010 to MQ5013 (calculated values, below), MQ5014 to MQ5017
(rule declaration files, below) and MQ5018 to MQ5020 (suppressions, below). Below the built-in families, **Script
rules** lists every `x/<id>` the project's rule files register, with the severity the rule declares as its Default;
set a declared rule's severity with its `x/<id>` in `validation.rules`. Each row's picker sets `error`, `warning`, `info` or `off` in `validation.rules` of
`maquettiste.json`, as for the built-in rules; `off` stops the rule from running, and the severity you set also applies
to the rule's own failures (MQ5002 and MQ5003 on that rule).

**The sandbox.** Rules run in the same sandbox as pack scripts: no files, no network, no access to the .NET runtime, a
fixed clock in UTC and a `Math.random` seeded per file. Each rule file runs in its own function scope, and the globals
are frozen before the rule files run, so one file cannot share anything with another: a rule cannot call a function of
another rule file, and a file that sets a global (`globalThis.helper = ...`) or adds to a built-in prototype fails to
load with MQ5002. Copy a shared function into each file that needs it. Each call runs under the limits of `limits` in
`maquettiste.json`: `scriptTimeoutMs` (2000 ms by default), `scriptStatements` (5,000,000, at most 2,000,000,000),
`scriptRecursion` (256) and `scriptMemoryBytes` (64 MB). A rule that breaks one is reported as MQ5003 on that element,
and the other elements and rules still run. Rules run in parallel over the elements, so a rule must not rely on the
order of the calls or keep state between them.

**The same findings on every machine.** `scriptTimeoutMs` is a wall-clock limit, so a rule that runs close to it can
pass on a quiet machine and fail with MQ5003 on a busy one. `scriptTimeoutMs: 0` turns the clock off: the statement
limit and the memory limit then bound each call, and the findings no longer depend on the machine's load. Use 0 in CI.
`scriptMemoryBytes` counts every byte a call allocates, not what it keeps, so a long loop can reach 64 MB before the
statement limit: raise `scriptMemoryBytes` along with `scriptStatements`. Pack scripts share the setting, and so do the
guard and action expressions of processes, which lose their 50 ms deadline at 0; previews and path listings keep their
deadline of 8 seconds when it is 0. One bound stays on the clock: a regular expression match stops after 250 ms, because
a match cannot be interrupted. A match that times out is tried once more when it cannot have run script code, so a busy
machine fails it only when the thread waits that long twice in a row. For rules that CI runs, match regular expression
literals against strings and give them strings (`/^[A-Z]/.test(element.name)`), not objects or a replacer function.

**State between calls.** A rule keeps nothing between calls. The editor, the MCP server and
`maquettiste generate --watch` keep each rule's findings per element in memory, and run the rule on an element again
only when the element, the rule file, the limits or something the rule read through `model` changed; nothing is written
to disk. A rule file that declares a variable with `let` or `var` at its top level, outside every function, gets the
warning MQ5005 on its first such line, in `validate` and on the Extensions tab as soon as it is saved, since that
variable is state the sandbox cannot freeze: the file's results are never cached. Declare values computed once with
`const`, keep `let` and `var` inside functions, and never change an object a `const` holds (the sandbox cannot see
that).

**When a rule file is broken.**

- A syntax error, or a `maquettiste.rule` call without an `id`, with a bad `severity` or an unknown kind, is MQ5002 on that
  file, with its line and column. The Extensions tab shows it as soon as the file is saved (the save still writes the file,
  so work in progress is kept), and `validate` reports it too. The other rule files keep running without it.
- A `check` that throws is MQ5002 on the line of the rule file that threw, with the element it was checking; the findings the
  rule reported before it threw are kept, and the other elements are still checked.
- A rule id registered twice is MQ5002 on the second file.

Clicking such a finding in the Problems panel opens the rule file on the Extensions tab.

### Declared rules (`extensions/rules/*.json`)

A simple convention needs no script. A declaration file in `extensions/rules/` states rules as data: which resolved
objects a rule judges (`select`), what must hold for each (`require`) and the message of a finding. Prefer a
declaration when the convention fits; keep scripts for what it cannot say.

```json
{
  "$schema": "../../.schema/v1/declared-rules.json",
  "rules": [
    {
      "id": "audited-tables-have-updated-at",
      "severity": "error",
      "description": "Audited tables record when a row last changed.",
      "select": { "kind": "table", "stereotype": "audited" },
      "require": {
        "count": { "of": "columns", "where": { "equals": { "path": "name", "value": "updated_at" } }, "min": 1 }
      },
      "message": "Table {name} carries audited but has no updated_at column."
    }
  ]
}
```

- **A rule.** `id` (letters, digits, `.`, `_` and `-`; findings are `x/<id>`, unique across declarations and rule
  scripts), `severity` (`error` by default; `validation.rules` overrides it by `x/<id>`, and `off` skips the rule),
  `description`, `select`, `require` and `message`.
- **Selectors.** `kind` is required, and `custom:<type>` picks the elements of one custom kind where `custom` picks
  every custom element; `stereotype` (the effective set, defaults and implied keys included), `tag`,
  `property` (a custom property with a value) and `package` (the package or one nested in it) narrow it. Each key takes
  one value or a list, a list means any of its values, and the keys combine with AND.
- **Conditions.** Exactly one key each: `all`, `any`, `not`, `has` (a path holds a value), `equals` (`{ path, value }`),
  `count` (`{ of, where, min, max }` over a list of objects such as `columns`, `attributes` or a table's `indexes`;
  `min` 1 when no bound is given), `references` and `referencedBy` (`{ kind, field, min, max, excludeRetired }`: links
  through the index; a diagram that shows an element does not count, and with `excludeRetired` neither does an object that
  is retired or sits in a retired element, so a retired process no longer counts as meeting a rule), and `expression`, a condition in the [expression
  language](#expressions) over `member` paths, judged as a guard. A path is the names of resolved members joined by
  `.`, and may read a calculated value (`calculated.<name>`).
- **Messages.** `{<path>}` inserts the value at a path of the object (a resolved object by its name), `{$count}` the
  number a top-level `count`, `references` or `referencedBy` found, and `{{` and `}}` write braces.

Declared rules run on the resolved model, after resolution, wherever script rules with `scope: "resolved"` run:
`maquettiste validate`, the editor's validation, the MCP `validate` tool and generation, where an error stops the run.
They never run on element saves. A finding lands on the object's file as resolved-rule findings do. Whole-model
validations check the declarations first: a file that does not fit `declared-rules.json` is MQ5014 and declares nothing,
an id another declaration or a rule script already has is MQ5015 on the later file, and MQ5016 marks what does not exist
or apply (a kind, a stereotype key, a package id, a path, a calculated value, a link kind, bounds or a placeholder). A
broken declaration stops resolution as a broken rule script does. A rule that selects no object warns MQ5017 at its
`select`. The Extensions tab and `list_extension_files` list a declaration file as kind `declared-rules` with its rules.

**How a rule sees inherited members.** A declared rule reads the resolved object, never its file. A table's `columns`
lists every column generation sees: its own, the ones its stereotypes contribute (keyed `<table key>.<member id>`, with
the table's redefinitions applied) and, for a table a binding or mapping shapes, the ones resolution adds; a column the
table `excludes` is absent. The same holds for `indexes`, `checks`, `foreignKeys` and `primaryKey`. An entity's
`attributes` lists inherited, own and stereotype attributes, and `ownAttributes` its own. So when `audited` contributes
an `updated_at` column, every table that carries `audited` satisfies the rule above, a table that excludes the column
fails it again, and a redefinition that makes it nullable keeps it counted. A finding about an inherited column, from a
rule that selects `column`, lands on the table's file with the column's keyed id as its element id, so a suppression on
the table with that `member` matches it.

### Suppressions

Every team meets the one element a rule is wrong for. Instead of turning the rule off for everyone, the element accepts
the finding, with a reason, in its own file:

```json
"suppressions": [
  {
    "rule": "x/audited-tables-have-updated-at",
    "reason": "Notes are append-only; a row never changes after it is written."
  }
]
```

- **An entry.** `rule` is a built-in rule (`MQ` and four digits), a script rule or a declared rule (`x/<id>`); `reason`
  is required and says why this element is the exception; `member` (optional) limits the entry to one part of the
  element: a part in its file (its id), an attribute it holds through a base or a stereotype, or a member a table
  inherits (its keyed id, `<table key>.<member id>`). The key sits on the element's file only, never inside a part.
- **What it matches.** A finding on the element's file whose rule is the entry's rule; with `member`, only a finding on
  that part (its element id, or a pointer at or under the part, so moving the part in its array changes nothing). The
  first matching entry wins.
- **Where they apply.** Everywhere findings are reported, after `validation.rules` sets their severity: element saves
  (a suppressed error does not refuse a save), `maquettiste validate`, the editor, the MCP `validate` tool, the
  resolver's and the declared and resolved rules' findings, validation against a baseline, and generation, which runs
  when the only errors are suppressed. A project without suppressions pays nothing.
- **What you see.** Suppressed findings leave the counts and the diagnostics list. `maquettiste validate` prints
  `<n> findings suppressed` after its summary; `--format json` lists them under `suppressed` (the finding, the reason,
  the element and the entry's pointer, `/suppressions/<i>`); `--format sarif` writes each as a result with an in-source
  suppression whose justification is the reason. The MCP `validate` answer and `POST /api/validate` carry `suppressed`.
- **Rules on the entries.** MQ5018 (an error) for a rule that cannot be suppressed: MQ1xxx (a file that does not load),
  MQ4127, MQ7012 and MQ5018 to MQ5020. MQ5019 (a warning) for a rule nothing defines, a `member` the element does not hold,
  or an entry that repeats another's rule and member; `x/` ids are judged when every rule script loads and the
  declarations are valid. MQ5020 (a warning) for an entry that matched no finding in a whole-model validate whose model
  resolved, so an exception that is no longer needed shows up.

There is no expiry date (validation never depends on the clock), no wildcard and no suppression by selector: a rule
that is wrong for a group of elements needs a narrower `select`, and `validation.rules` still sets a rule's severity for
the whole project.

### Calculated values (`extensions/calculated/*.js`)

A calculated value is a named value your project computes for each object of some kinds, defined once and read by every
template, pack script and resolved rule. Each file directly in `extensions/calculated/` declares one or more with
`maquettiste.calculated`, and nothing else:

```js
// extensions/calculated/names.js
function kebab(text) {
  return text.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

maquettiste.calculated({
  name: "publicName",
  kinds: ["entity"],
  schema: { type: "string", pattern: "^[a-z][a-z0-9-]*$" },
  description: "The name clients see in URLs and payloads.",
  value(entity) {
    return kebab(entity.pluralName);
  },
});
```

In the billing example `Invoice` gets `invoices`, `InvoiceLine` gets `invoice-lines` and `Customer` gets `customers`.

| Part | Meaning |
| --- | --- |
| `name` | `^[a-z][A-Za-z0-9]*$`, at most 64 characters. Unique per kind across the calculation files; one name may serve several kinds. |
| `kinds` | Required: the resolved kinds whose objects get the value (`entity`, `attribute`, `table`, `column`, `enum`, ...). |
| `schema` | Required: a JSON Schema every value must fit. `null` is a value only when the schema allows it. |
| `description` | Optional: what the value means; `list_extension_files` and `get_calculated` show it. |
| `value(element, model)` | Called once per object of those kinds, with the read-only resolved views pack scripts get. Returns the value (`undefined` is `null`): a string, number, boolean, `null`, or a list or map of them. |

**Reading them.** A template reads `{{ element.calculated.publicName }}` and tests for one with `{{ if has_calculated
element "publicName" }}`, which evaluates nothing. A pack script, a helper, a resolved rule and another calculated value
read `entity.calculated.publicName`, and `"publicName" in entity.calculated` tests for one. A value is evaluated the
first time something reads it and reused after that, so a preview evaluates only the values of the objects it reads.
Reading a name the object's kind does not declare is MQ5012 on the reader. A rule with the default scope reads the saved
JSON, which has no calculated values; give it `scope: "resolved"` to read them.

**Seeing them.** `maquettiste model calculated --element <id>` and the MCP tool `get_calculated` give the values of the
objects you name, evaluated for those only. Each `get_resolved_model` page carries `calculated` for its records and the
attributes they list. `get_template_context` lists `calculated.<name>` among the scope's members.

**When a value fails.** A value function that throws, breaks a sandbox limit or returns something that is not JSON is
MQ5010 on the calculation file, at the failing line, with the object's id. A value that does not fit its schema is
MQ5011 at the `maquettiste.calculated` call. Values that read each other in a cycle are one MQ5013 naming the chain. A
value that reads a failed value fails too. `maquettiste validate`, the MCP `validate` tool and the editor's full
validation evaluate every value and report each failure once; generation stops on one before planning. A file that does
not load, a malformed declaration or a (name, kind) pair another file already declares is MQ5002 on that file (the later
file by path), shown on the Extensions tab as soon as it is saved. `validation.rules` may lower or turn off MQ5010 to
MQ5013.

**What it costs.** A project that declares no calculated value pays nothing: no sandbox is created and nothing is
evaluated. Otherwise each value is computed once per object of its kinds, in parallel; on a benchmark model of 5,000
entities, two values on entities add about 36 ms to `validate`. The editor, the MCP server and
`maquettiste generate --watch` cache each value by the keys it read (the object, what `model` returned, the calculation
file), so after an edit only the values that read what changed run again. A generated file that reads a calculated value
is planned again when that value changes, and only then.

**The sandbox.** Calculation files run in the sandbox rule files use, under the same `limits`, one function scope per
file and no script library. A file that declares `let` or `var` at its top level gets MQ5005 and its values are never
cached. Calculated values write no model file and never read a database.

### Rows scripts (`extensions/seeds/*.js`)

A seed can compute its rows from the model instead of listing them: the seed names a file directly in
`extensions/seeds/` with `rowsFrom: { "script": "seeds/<name>.js" }`, and the file calls `maquettiste.rows` once:

```js
maquettiste.rows((model, seed) => model.withStereotype("audited")
  .filter(d => d.kind === "entity")
  .map(d => ({ code: d.name.toLowerCase(), label: d.displayName ?? d.name })));
```

| Part | Meaning |
| --- | --- |
| `model` | The model documents, read-only, with the same calls as a rule's `model` (`get`, `all`, `referencesTo`, `withStereotype`, `withTag`, `withProperty`, `byQualifiedName`). Never the resolved model or a pack. |
| `seed` | The seed's document, frozen; several seeds may share one script and tell themselves apart by it. |
| The result | An array of plain objects keyed by the seed's column names: `code`, `label` and `description` for a reference type, an attribute's name or an end's role, a table column's name, a foreign key's name for a foreign-key entry. |

A scripted row's id is derived from the seed's id and the row's key, so it is the same on every run; a target with no
row key (a relation, for one) takes no scripted rows. The script runs in the same sandbox and under the same `limits`
as a rule, in its own scope with frozen globals; calling `maquettiste.rule` there, or `maquettiste.rows` in a rule file
or a pack script, fails to load. It runs only when something reads the seed's rows (a unit, `validate`, a save of the
seed, `maquettiste seed preview`, the MCP tool `preview_seed_rows`), and its rows are kept until the script, the seed or
something it read changes. Its failures are MQ7127 (it does not load, throws, breaks a limit or returns no array of
rows) and MQ7128 (a key no column has, or no row key), both on the seed at `rowsFrom.script`, and MQ5005 on the script
for a top-level `let` or `var`. The Generate explorer lists rows scripts under Extensions and opens them on the
Extensions tab, which has no group or New command for them yet; the MCP extension file tools and the API write them too
(kind `seed-rows`), and a write loads the script without running it. The [reference data
guide](guides/reference-data-and-seeds.md#14-compute-rows-with-a-script) has an example from start to end.

### Pack scripts (helpers, selectors and transforms)

A template pack may carry JavaScript of its own: every `*.js` in the pack folder (or the files its `pack.json` lists in
`scripts`) runs in the same sandbox and registers functions for that pack's templates. packs/README.md, section 6, has the
details; in short:

- `maquettiste.helper(name, fn)`: a function templates call like a built-in (`{{ join_path a b }}`), also in `output` paths.
  A name taken by a built-in helper is MQ6013.
- `maquettiste.selector(name, fn)`: `fn(model)` returns the elements (or their ids) a unit with `for: "select <name>"` runs
  for. An id the model does not know is MQ6017.
- `maquettiste.filter(name, fn)`: `fn(element, model)` decides whether a unit's `where.script` keeps an element.
- `maquettiste.transform(name, fn)`: `fn(element, model)` returns an object merged into the template's `data` for the units
  that list it in `transforms`.
- `maquettiste.params`: the pack's parameters, read-only.

Model objects reach pack scripts as read-only views of the resolved model that record what was read, so a unit re-renders
when what its scripts read changes. A script error is MQ6016 and a broken limit MQ6007.

A helper that reads many members in a loop can ask for plain copies instead of views:
`maquettiste.helper("columns_json", fn, { plain: true })`. Its arguments arrive as frozen plain objects and arrays,
which are faster to read, bounded by member hops so a copy never grows into the whole model. A model object passed as an
argument, or as an item of a list or map argument, is at hop 0 and has every member a view has. A model object one of
its members holds, directly or in a list, is at hop 1 and is copied the same way. From hop 2 a model object is only
`{ id, kind }`. So for a table, `table.columns[0].name` and `table.database.name` are there, and
`table.columns[0].attribute` is `{ id, kind }`. A copy has no functions: read `stereotypes` and `tags` rather than
calling `hasStereotype` or `hasTag`. Everything copied at hops 0 and 1 counts as read, whether the helper reads it or
not, so the unit renders again when any of it changes. The model itself cannot be passed (MQ6016, its copy would be the
whole model): pass the list the helper needs, such as `model.entities`. Any other option, or a `plain` that is not
`true` or `false`, stops the script from loading (MQ6016). Pack scripts are edited on the pack's
Templates tab (helpers.js and the other files of the pack), and agents use the pack file tools.

### Formatters and linters

The model folder is written by Maquettiste in its own canonical form: JSON with the keys in a fixed order, two-space
indentation, LF line endings and a final newline, so that every save, whoever makes it, gives the same bytes and a diff shows
only what changed. Its JavaScript files run in the sandbox above, not as modules of a JavaScript project. A repository's formatter or linter
therefore has nothing to fix there, and its rules (module syntax, globals it does not know such as `maquettiste`, quote and
comma styles) do not apply. Leave `.maquettiste/` out of them. Maquettiste writes none of these files for you; they are your
repository's, so add the lines yourself:

- `.prettierignore`: a line `.maquettiste/`.
- The linter's ignore list: in `eslint.config.js`, an entry `{ ignores: [".maquettiste/"] }` (or a `.maquettiste/` line in an
  older `.eslintignore`).
- `.editorconfig`: a section that keeps an editor from reformatting the files on save:

  ```ini
  [.maquettiste/**]
  indent_style = space
  indent_size = 2
  end_of_line = lf
  insert_final_newline = true
  trim_trailing_whitespace = false
  ```

- `.gitattributes`: a line `.maquettiste/** text eol=lf`, so a checkout on Windows keeps LF line endings.

Other formatters and linters have the same kind of ignore file or setting; give it `.maquettiste/`. `maquettiste init`
reminds you of this in the line it prints after its report.

If a formatter rewrites a model file anyway, nothing breaks: the file still loads, as long as it is still valid JSON with the
same content. An element file, `maquettiste.json` or a locale file that is no longer in canonical form gets the warning
MQ1003 ("not in canonical form"); **Rewrite in canonical form** on the finding in Problems rewrites that file, Settings ›
Validation › **Rewrite all model files in canonical form** rewrites every one, `maquettiste format` does the same from the
command line (`--check` lists them without writing), and the next save of the element from the editor or an agent
rewrites it too.

**Upgrading from 0.5.4 or earlier.** A project made before 0.5.5 usually still has `"commit": true` (or `false`) on its
`outputs.allow` entries. 0.5.5 ignores the flag and the canonical writer drops it, so such a project shows MQ1010 (an
information line per entry) and MQ1003 on `.maquettiste/maquettiste.json` until the file is rewritten: use the quick fix
in Problems, the Settings action or `maquettiste format` once, and both go. An extension schema
reformatted by hand gets no warning; its next save on the Extensions tab writes it in canonical form again. A rule script
that a formatter only re-indents still runs as before; one that a linter's automatic fixes turn into a module (`import`,
`export`, `require`) no longer loads and reports MQ5002 on its file.

## Where the details are

- SPEC.md: the specification, Sections 5 to 12 for the model and generation, 14 for the editor.
- docs/engineering/phase2-design.md: how the editor and its API are built.
- docs/api/openapi.yaml: the editor's API.
- packs/README.md: how to write a template pack.
- schemas/v1/extension.json: the schema of a custom property file.
- docs/engineering/explorer-redesign.md: the rail, the explorers, search and the element editors.
- docs/engineering/reference-types-seeds-localization.md: reference types, seeds and localization.
- docs/engineering/phase-3-design.md: processes, actors and scenarios, the interpreter, import and export, and the
  process units of the packs.
- packs/csharp-dapper/README.md, packs/sql-ddl/README.md, packs/process-docs/README.md and
  samples/typescript-pack/README.md: what each pack writes.
- docs/mcp.md: the same operations for agents.
