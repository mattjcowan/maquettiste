# Next

The one list of what is not built yet, and of every item on the roadmap of 2026-10-30 with where it stands. It
changes with every change that builds, moves or drops an item. The record of what is built stays in `status.md`, the
design documents and `docs/releases.md`.

How to read the tables:

- **#** is the roadmap's item number. The designs cite these numbers ("scope 3.3").
- **Requested** is "yes" when a team that uses Maquettiste asked for the item, whatever its status here. Where the team
  asked for more than the item builds, or for a different form, the notes say so and "Not doing" lists what was
  declined.
- **Status** is "built" with the version, "build next" or "later", "covered" by other items, or "not doing".
- **Build next** and **later** are the owner's decisions of 2026-11-02, taken after an independent review of every item
  not built. *Build next*: most teams need it soon. *Later*: kept on the roadmap with no date; picked when what it
  depends on exists, or when it becomes the most needed. Nothing on the roadmap is dropped, except what "Not doing"
  lists.

Every roadmap item not built yet was requested, except projections (3.12), views (3.13) and declared environments
(6.9). The older open work at the end came from the owner's reviews.

The build-next order of 2026-11-02, one pull request each, now all built (pull requests #3 to #10): operations, first cut (3.6);
project-defined kinds (3.7); the small fixes marked below, validation speed first; library packs with exports (5.1,
5.3); tests for packs (8.2), whose design builds on libraries; calculated values (5.2); declarative rules and
suppressions (8.3); the model diff with impact before apply (7.3, 7.2).

## Build next

The owner's decisions of 2026-11-05, taken after asking the team that requested 3.10. In this order, one pull request
each. An item with no number is new to the roadmap. Each new name and format is held to one test: it stays for good, it
must help any team whether they use it or not, and it stays optional.

| # | Item | Requested | Status | Notes |
| --- | --- | --- | --- | --- |
| | A template helper that lists what links to an element (`referenced_by`) | yes | Built, 0.12.2 | Each row says the holder's kind and status and the field that made the link, and reaches parts such as a gate. A unit that reads it renders again when a link comes or goes, or a holder changes. |
| | Declared rules that select one custom type | yes | Built, 0.12.2 | `custom:<type>` in a rule's `select`; `custom` still judges every custom type. |
| | Create or update by name in a batch | yes | Built, 0.12.2 | The operation `upsert`: one step for a script that refreshes elements from another source. An update replaces the whole document. It never moves an element or takes over another, an element that exists must send the ids of the parts it keeps, and seeds are left out. |
| | Declared rules that leave retired linking elements out of a count | yes | Built, 0.12.2 | `excludeRetired` on `references` and `referencedBy`. Without it a retired process or scenario still counts. A general filter was not added: a condition on the holder cannot see that a part sits in a retired element. |
| 3.10 | Requirements as a project's own custom kind, with typed links and declared rules, and a guide that shows how | yes | Built, 0.12.2 | [Requirements as a kind of your own](../guides/requirements-as-your-own-kind.md). Replaces the built-in kind of [design 4.3](next-phase-2-design.md#43-requirements), which is in "Not doing". |
| | Custom properties and stereotypes on guards, actions, invokes and gates, and custom properties on checks and constraints | yes | Built, 0.12.2 | [Design 4.4](next-phase-2-design.md#44-shared-guards-actions-and-gate-policies), decision 9, plus checks and constraints. An operation's guards hold them as well. Properties on a check never reach its SQL. |
| 4.2 | Shared process guards, actions and gate policies | yes | Built, 0.12.2 | [Design 4.4](next-phase-2-design.md#44-shared-guards-actions-and-gate-policies). A library's guard holds an expression, not a condition, since a condition names one process's context. The editor edits a library through the JSON view. |
| 4.1 | Lifecycles any implementation can follow: a stable code per state, `subjects` for one lifecycle on many types (the one-subject form deprecated with a warning), the state held in an attribute as one option, guard conditions that read the object, and a scenario's objects | yes | Built, 0.13.0 | [The design](lifecycle-design.md), with the owner's decisions of 2026-11-05, checked four times. Built in #36 to #39, each reviewed independently, in about four hours by agents. [What lifecycle systems can do](lifecycle-capabilities.md) is its yardstick, and [Who, what and when](lifecycle-actors-scenarios.md) sets the order of the items that follow. |
| | Change-driven edits: an edit costs what it changes, not the whole model | yes (the owner) | Order approved 2026-11-28 ([design](change-driven-edits-design.md), section 9); steps 1 to 3 released in 0.30.0 (#101 to #106): one edit allocates 1.2 GB instead of 2.7 GB and takes about 2 s; reuse (step 4) and ruling R1 wait for the owner ([results](change-driven-edits-design.md#10-results-after-steps-2-and-3-2026-11-28)) | Measured on 2026-11-27: after a one-entity edit of the 5,000-entity bench model, only rendering is limited to what changed (57 of 100,050 units). Rescan, validation, resolve, the skip check and the manifest and unit-state files all cover the whole model, so the edit allocates about 2.8 GB (0.56 MB per entity) and takes about 3.6 s against the 2 s budget; the old resolved model also stays alive while the new one is built. Done only for changed work, an edit should allocate about 30 to 60 MB. Steps: release the old model before resolving; pass the rescan's changes to the run; keep manifests and unit states in memory and write only what changed; validate changed files and their referrers; check only units that read a changed key; a cheaper rescan (about two weeks together); then resolve only what the edit affects (two to four weeks), [sketched in the Resolution README](../../src/Maquettiste.Engine/Resolution/README.md#not-built-reuse-across-an-edit). |

## Bulk changes and editor speed (the owner, 2026-12-11)

Teams with large models copy parts of the model into another database or a spreadsheet to change many things at once,
then merge the changes back with scripts of their own. These steps give one row form of the model's elements and one
safe path back (rows, then a previewed batch, then one change undo reverts), then build the editor's bulk screens on
that same path, so outside tools and the editor never drift apart. In this order, one pull request each.

Decided by the owner on 2026-12-11: the explorer will allow selecting elements of different kinds together (step 3
changes the one-kind rule of [explorer-redesign.md section 1.8](explorer-redesign.md)); a short form for types (such as
`str(100)`) and spacing choices for diagram layout are not built for now, and can come back if wanted.

| # | Item | Requested | Status | Notes |
| --- | --- | --- | --- | --- |
| | Small editor fixes | yes (the owner) | Released in 0.31.0 (#109) | One click toggles a yes/no cell in the attribute and column grids; a double-click on an entity card or a relation line opens its editor; the path above the screen follows Databases, Generate and Settings; no "(not found)" flash on the Storage tab; screens load ahead, so switching shows no full-screen spinner; a state's name shows once on a process diagram, its shortcut hints sit behind a Shortcuts button, and the doubled heading in a process's code generation hints is gone; Explain picks an element by name; generation hints offer the project's packs; Ctrl+S (Cmd+S) saves what is pending and says so. |
| | Export the model as rows and import them back | yes | Released in 0.31.0 | [Design](rows-design.md). The elements of one kind, or one list inside them (such as attributes), as CSV or JSON rows, in the editor (Export rows…, Import rows…), the API, the CLI (`model export-rows`, `model import-rows`) and MCP (`export_rows`, `import_rows`). The import compares each row with the model, previews the changes, and applies them as one batch that undo reverts; a row whose element changed since the export is refused. Rows never delete, and keyed entities are created in the editor or with a batch first (both are later work, design section 8). The API and the editor take files up to 4 MB; larger ones go through the CLI or MCP. Since 0.32.0, an optional `nested` choice (`--nested` on the CLI) also takes the domains under a domain; the editor's Export rows on a domain uses it. |
| | Bulk editing in the editor, on the same rows | yes | Released in 0.31.0 | [Design](bulk-editing-design.md). Selection across kinds in the explorer; a full panel for many selected elements (counts per kind, stereotypes and tags on all or some, shared fields, Export rows of these, Delete); Open as table on a kind folder or a domain (paged rows, a column picker, typing, paste and fill down, Review changes, Apply); Find and replace in the whole model, a domain or a selection; Fix all for a rule whose quick fix needs no choice. Each change is one batch and one undo step. The API and MCP gained paged JSON rows (`limit`, `cursor`, `next`), several row sets in one import (`sets`) and a batch dry run over HTTP. Limits: the table never adds or deletes rows; Delete takes up to 200 elements; undo of a very large change sends whole documents and can exceed the 4 MB request limit (design section 8). |
| | The attribute and column grids catch up with the reference data grid | yes (the owner) | Released in 0.31.0 | [Design](bulk-editing-design.md), "Grids". Both grids select many rows (click, Shift, Ctrl/Cmd, Shift+arrows, Escape), copy (Ctrl+C with a header line), paste from a spreadsheet (by column names or by position; cells that do not fit are left out and counted), move rows (Alt+Up, Alt+Down, a handle), duplicate (Ctrl+D), delete (Ctrl+Delete) and flip a yes/no column on all selected rows (Space). The column grid gains Add column (Ctrl+Enter). Each action is one change and one undo step. |
| | Layout, diagram and command palette polish | yes (the owner) | Released in 0.32.0 (#121, #122) | The inspector and the Problems panel start closed while empty; right-click menus on Domain model diagram cards, lines and the empty canvas; recent elements in an empty Ctrl+K; a grouped domain menu; layout fixes (editor header cap, tab strip, Generate file list, explorer totals, Open editor in the inspector, table card double click, Explain packs before a plan). |
| | Grid and editor ideas from the outside UI plan, not in the steps above | no | Later | Kept so they are not lost (the owner, 2026-12-11); none is scheduled. Making a new enum or value object from the type picker when nothing matches what was typed; a filter inside the attribute grid (Ctrl+F) and faster drawing of entities with many attributes; column types suggested for the database's kind of SQL in the column grid; stereotype and base-entity badges in the entity editor that open what they point to. |
| | Ideas from the 2026-12 browser review | no | Later | Each needs a design choice. Readable names next to ids (and plain lists instead of JSON) in Open as table and the rows CSV, with the ids kept so an import still matches its rows; old and new values in the Import rows preview and in the table's Review changes; a columns picker in Export rows, so blank fields can be added; per-match check boxes and keep-case in Find and replace; one zip for an export of several kinds. |

## One hosted server for a company (the owner, 2026-12-14)

One Maquettiste server that the whole company browses, where subject-matter experts edit and work together, that people
reach from Claude Desktop, and from which developers pull the model to generate code in their own repositories. The
model stays on the server's disk (a Docker volume); storing it in PostgreSQL waits until a company needs more than one
server. In this order, one pull request each, and one release at the end.

| # | Item | Requested | Status | Notes |
| --- | --- | --- | --- | --- |
| | Hosted mode and named accounts | yes (the owner) | Released in 0.33.0 (#124) | `MAQUETTISTE_MODE=hosted`: sign-in with a user name and password; viewer, editor and admin roles (the earlier maintainer level is gone; editors also change packs and generation settings); a Users screen for admins (one-time links or temporary passwords, block, delete, roles); sign-up requests an admin approves (off by default); personal API keys; a first admin from `MAQUETTISTE_ADMIN_PASSWORD` or a generated password that must be changed; viewers get the read-only editor; names on presence and in the conflict screen; server switches for the assistant for viewers (on) and writing generated files on the server (off). `docker/compose.hosted.yaml`. Local mode is unchanged. |
| | Move a local model to the server | yes (the owner) | Released in 0.33.0 (#125) | `maquettiste snapshot export --current --packs --out model.zip` writes the working model as a snapshot zip without storing a snapshot; on an empty hosted server an admin sees "Set up this server's model" (upload the zip, which is imported and restored with its packs, or start an empty model with a name); others read that an administrator sets it up. |
| | Backups in Settings | yes (the owner) | Released in 0.33.0 (#126) | Settings › Backups for admins of a hosted server: off or daily at a time in the server's time zone, keep the last N (30), Back up now, Download and Restore (with packs, after a safety snapshot), and an optional copy to an S3-compatible bucket with Test connection (a small built-in client; the secret is stored encrypted and never sent back). A backup is a snapshot with packs whose origin is `backup`, so it shows in Snapshots as Backup; pruning touches backups only. Settings live in `server/backups.json`. The first-run screen restores a bucket backup on a server that lost its disk. |
| | Claude Desktop on the server (MCP) | yes (the owner) | Released in 0.33.0 (#127) | `/mcp` on a hosted server: the MCP tools of `maquettiste mcp` (now one shared library, `src/Maquettiste.Mcp`) over the stateless streamable HTTP transport, authenticated by a personal API key or the session cookie; viewers get the read, validate, preview and explain tools, editors also the writes, and `generate`/`apply_plan` only while the server writes generated files. Saves name the key's owner in open editors. `maquettiste mcp --url <server> --key <key>` (or `MAQUETTISTE_KEY`) passes stdio messages through for servers on a company network. The account menu's "Use with Claude Desktop" shows the address, makes a key, and explains both ways to connect. |
| | `pull` and `push --packs` | yes (the owner) | Released in 0.33.0 (#128) | `maquettiste pull --url <server>` (or `MAQUETTISTE_URL`, key in `--key` or `MAQUETTISTE_KEY`) downloads the hosted model and packs (`GET /api/project/export`, viewer, a snapshot zip whose index carries each pack file's hash) and replaces the repository's model and packs; generation manifests, schema snapshots, stored snapshots and the run journal stay, so `maquettiste pull && maquettiste generate` runs in CI. It works on a folder with no model, reports elements and pack files added, changed and removed, and records the server and pack file hashes in `.maquettiste/.cache/pull.json`; it refuses to overwrite pack files changed since the last pull, or on a first pull any local file that differs from the server's, unless `--force`, which takes a safety snapshot first. `maquettiste push --packs` sends added, changed and deleted pack files through the pack file requests with the pulled hash as `If-Match`, after checking every file first: one changed on the server since the pull stops the push and is named. New packs and pack removals stay in the editor. Without `--packs` it explains that model changes are made in the browser or through Claude. Maquettiste never runs git. |
| | Load test and hosting guide | yes (the owner) | Released in 0.33.0 (#129) | `docs/hosting.md` (compose file, the two admins, accounts, moving a model up, backups, an optional git export job, Claude Desktop, pull and push, the load test and its numbers) and `Maquettiste.Bench load-test`, run by hand: 50 viewers and 10 editors for two minutes against a running server, reports p50, p95 and max for reads and saves, exits 1 over the target. Measured: saves p95 44 ms against the 300 ms target. A measured answer for 50 people browsing and 10 editing at once, and the guide for running the server. |

## Lifecycles after 4.1 (the owner, 2026-11-05)

The owner's order for what follows 4.1, from [Who, what and when](lifecycle-actors-scenarios.md#10-order) and
[what comes next](lifecycle-design.md#12-what-comes-next). Each needs its own design first. None has a roadmap number.
The model keeps two keys on a subject entry for the last items, but does not accept them yet: `when` and `owner`.

| # | Item | Requested | Status | Notes |
| --- | --- | --- | --- | --- |
| | Actors: membership, relative actors starting with the owner, roles within a context, the system, and participants | yes (the owner) | Built, 0.14.0 (#47, #49) | [Design](actors-design.md). Also brings the explorer's later steps: a role lists its members, participants sit with their scenarios, and the system actor shows as **Automatic**. The owner kept the word "participants". |
| | A stereotype as a set of types: a lifecycle's subject naming a stereotype covers every entity that carries it, and guards and owner fields read its attributes | yes (the owner) | Built, 0.14.0 (#50) | [Design](stereotype-sets-design.md). Comes right after actors ([actors decision 19](actors-design.md)). |
| | Verbs: a built-in set and the project's own, with events and operations naming theirs | yes (the owner) | Built, 0.14.0 (#51) | [Design](verbs-design.md), from [section 5](lifecycle-actors-scenarios.md#5-what-verbs). 27 built-in verbs with fixed meanings, the project's own in `verbs.json`, and a verb on events, automatic moves and operations. The owner kept all 27. |
| | Setting the object's data from a move, and reading another lifecycle's state | yes (the owner) | Built, 0.14.0 (#52) | [Design](object-effects-design.md), from [section 6](lifecycle-actors-scenarios.md#6-two-prerequisites-setting-the-objects-data-and-reading-another-lifecycles-state). Rights need both. An action lists `sets` (an attribute and a value in the expression language), which run in simulation; the language gains `current_actor()` and `in_state(object, state, …)` for the subject or a to-one link; scenario objects give their `states`. The owner kept the names, with `current_actor()` in place of the working `actor()`. |
| | Rights: named rights, defaults, combining, freezing, and refusal reasons in scenarios | yes (the owner) | Built: part 1, 0.15.0 (#55); part 2, 0.16.0 (#57) | [Design](rights-design.md), from [section 7](lifecycle-actors-scenarios.md#7-when-rights-with-rules-and-freezing-folded-in). Built in two parts, each its own release. Part 1: a lifecycle lists rights (allow or deny, who, who not with `except`, which verbs, in which states, under a condition) and a default; a named right is its own element, reused by many lifecycles; each lifecycle answers on its own, and any "no" wins; a scenario step can do an object verb, a refused step names what refused it, and "who can do what" shows the answers. Part 2: freezing (while frozen, an object or link can't be modified, connected, disconnected or deleted) and rights on one attribute. The owner answered on 2026-11-06: `access` in place of `effect`, `except` added, rights on types with no lifecycle later. Left for the owner: confirm three new names before part 1's release, and before part 2 that naming `freeze` is the opt-in to freezing. About 4 to 4.5 hours for part 1, and 2 to 2.5 hours for part 2. |
| | Trigger points on every verb, as check, override and action, with generated step methods | yes (the owner) | Built: part 1, 0.17.0 (#60); part 2, 0.18.0 (#63). Part 2 holds named trigger points for types with no lifecycle or shared by many types (covers, except, "Never skipped", "Runs for"), and in `csharp-dapper` the opt-in bulk-load bypass and dry run | [Design](trigger-points-design.md), from [section 10](lifecycle-actors-scenarios.md#10-order), step 6. Part 1 holds trigger points on lifecycles for every verb, the fixed order, `old.`, check outcomes in scenario `assume`, "What happens when" in the editor, and `csharp-dapper` step methods with a per-type runner and an after-commit relay. A lifecycle lists `triggerPoints`: a check (refuse with a message, or only warn), an action (before the checks, with the change, or after commit), or a replace of a verb's built-in effect on delete, disconnect, copy and revise only. Optional keys say where: states, into states, moves, types, attributes, link ends. Every verb runs in one fixed order after frozen, rights, guards and signatures; a move whose check refuses is treated like one whose guard is false. `csharp-dapper` writes step methods per verb, writes nothing before the checks pass, and hands after-commit work to its outbox. The fixes of two independent reviews are applied. Built in two parts: lifecycles first, then named trigger points for types with no lifecycle, with the bulk-load bypass and the dry run. The owner decided all six questions as recommended: the names stay, part 1 ships alone as 0.17.0 and part 2 as 0.18.0, a check that refuses the signature completing a gate leaves it uncounted and audited as refused, recording writes the full list of trigger points only on request, and the bypass and dry run come in part 2. About 4.5 to 5 hours for part 1, and about 3 hours for part 2. |
| | Richer sign-off: several named signatures, conditions on who must sign, delegation, escalation, separation of duties | yes (the owner) | Released: part 1 in 0.19.0 (#65), part 2 in 0.20.0 (#67). Part 1 holds approvals with one stage: named signatures with their own signers and counts, "Needed when" and "Not by", and the responses sign, reject, ignore and withdraw, with scenarios, simulation and both packs. Part 2 holds several stages in rounds, "Skip unless" on a stage, delegation, reminders and escalation that the running system sends, and signing again with a password | [Design](signoff-design.md), from [section 10](lifecycle-actors-scenarios.md#10-order), step 7. Comes with approval stages (4.3). A gate may hold stages of named signatures, each with its own signers and count, an optional condition on whether it is needed, and who it may not be signed by. Signers answer with sign, reject (a veto that moves nothing), ignore or withdraw; a move on rejection is an ordinary transition whose verb is `reject`. A gate with today's fields keeps today's meaning. Built in two parts, on the owner's answers of 2026-11-08: part 1 (0.19.0) holds one stage; part 2 (0.20.0) adds rounds in series and side by side, a stage skipped by a condition, delegation, reminders and escalation, and signing again with a password. About 3 hours for part 1, and about 2.5 hours for part 2. Checked independently before part 1. The owner confirmed part 2's names on 2026-11-08. |
| | Relations with several types at an end | yes (the owner) | Released: part 1 in 0.21.0 (#70), part 2 in 0.22.0 (#72). The owner answered part 2's questions, kept the collapsed both-ends box and confirmed its names on 2026-11-09. | [Design](several-types-design.md), from [section 11](lifecycle-actors-scenarios.md#11-relations-with-several-types-at-an-end). Nothing blocks it now: stereotype sets were built in 0.14.0, and the owner agreed the drawing on 2026-11-08 (section 11). The owner answered the design's six questions as recommended on 2026-11-08: part 1 (0.21.0) is the model, rules, processes, scenarios and the editor, with no storage. Part 2 (0.22.0, design section 19) is an optional mapping that describes, per end, how the team's own tables hold each link, and several types or any entity at both ends of a relation; an independent check is applied, and the owner's four questions are answered as recommended. Part 1 took about 3 hours; part 2 is estimated at about 360M cached re-reads before cuts, and about 4.3 hours and 335M with the two recommended cuts. |
| | Revisions: a revision sequence, revising to a chosen name, and release moving the revision on | yes (the owner) | Built, 0.23.0 | [Design](revisions-design.md), [capabilities, part G](lifecycle-capabilities.md#g-revisions). One `revisions` block on a type: levels, separator, Held in, and what a revise carries over (lifecycles, attributes, links); `nextRevision` on a move; scenarios and `process-docs`. Waits: readings in conditions (`is_latest`, `at_revision`), what a copy carries over, an edit that revises by itself, links in a run. Not the same as sealing migration facts (6.2). |
| | Lifecycles on custom kinds and tables, not only entities | yes (the owner) | Later | [Design, section 12](lifecycle-design.md#12-what-comes-next). Needs the `when` key. |
| | One of several lifecycles per object | yes (the owner) | Later | [Design, section 2 and decision on subjects](lifecycle-design.md#2-what-the-owner-said). Adds a `when` condition to the subject entry; an entry without one keeps its meaning. |
| | Rights on types with no lifecycle | yes (the owner) | Later | [Rights design, decision 8](rights-design.md). The owner put it later on 2026-11-06. Until then a type with no lifecycle has no rights. |
| | Revisions, the rest: reading the revision in conditions (`is_latest`, `at_revision`), what a copy carries over, an edit that revises by itself, links in a run | yes (the owner) | Later; what a copy carries over: covered, built in 0.27.0 | What revisions (0.23.0) left out; see its row above and [the design](revisions-design.md). What a copy carries over is the `copy` block of [the parts and copy design](parts-and-copy-design.md). |

## Phase 1: built in 0.11.0

Designed in `next-phase-1-design.md`. 0.11.0 was published only as previews; its items are released in 0.12.0.

| # | Item | Requested | Status | Notes |
| --- | --- | --- | --- | --- |
| 3.1 | Typed references inside extension properties (`x-ref`), stored as ids, with names converted to ids | yes | Built, 0.11.0 | The editor's forms do not show the new keys yet; the JSON tab edits them. |
| 3.2 | Stereotype groups, `requires`, `conflicts`, `implies` and typed parameters | yes | Built, 0.11.0 | |
| 3.4 | Package membership for every kind, and `dependsOn` layering | yes | Built, 0.11.0 | A package owning database schemas, and model import by package, are in "Not doing". |
| 3.9 | Translatable text in extension properties (`x-translatable`), and a refactor from tags to a typed property | yes | Built, 0.11.0 | Typed `key:value` tags are in "Not doing". |
| 3.11 | `rationale`, `decision` and `status` on every element | yes | Built, 0.11.0 | Templates do not see them on enum members, stereotypes and categories yet. |
| 5.4 | Seeds by name in templates (`seed_named`, `seed_row`) | yes | Built, 0.11.0 | |
| 5.7 | Copy units and closing block markers | yes | Built, 0.11.0 | |
| 5.9 | Template helpers and the null contract of the resolved model | yes | Built, 0.11.0 | |
| 5.10 | Generation by unit or element; baselines from a model snapshot or a folder | yes | Built, 0.11.0 | The trace map is phase 4. Generation at a git ref is in "Not doing". |
| 6.2 | Migration facts in a ledger, `validate --against`, fold, and the ledger table contract (version 1, frozen 2026-11-01) | yes | Built, 0.11.0 | Left: sealing facts into a revision and squashing (deferred), and facts for dialects other than PostgreSQL (MQ4056 until a team needs one). |
| 6.5 | Index and constraint name rules per dialect; literal defaults checked against their type | yes | Built, 0.11.0 | The first part of 6.5; `db check` is phase 3. |
| 6.8 | Index `nulls`, `range` and `multirange` types, SQL objects with environments and run-once | yes | Built, 0.11.0 | |
| 7.1 | Batches by name, with ids minted by the engine | yes | Built, 0.11.0 | |
| 7.5 | MCP answers that fit an agent's context | yes | Built, 0.11.0 | |
| 8.4 | Script rules that scale | yes | Built, 0.11.0 | |

## Phase 2: built in 0.12.0

Milestone D is designed in section 3 of `next-phase-2-design.md` and was merged in pull request #1. The first cut of
operations (section 4.1) was merged in pull request #3, project-defined kinds (4.2) in #4, the small fixes in #5, and
library packs with exports (5.2, 5.3) in #6, tests for packs (5.4) in #7, calculated values (5.5) in #8, declarative
rules (5.6) in #9, and the model diff and impact before apply (6.1, 6.2) in #10. 0.12.0 was released on 2026-11-04.

| # | Item | Requested | Status | Design |
| --- | --- | --- | --- | --- |
| 3.3 | Stereotypes that contribute columns, keys, indexes and checks, inherited by id; redefinition by facet; schema and package default stereotypes; fold into a stereotype | yes | Built, 0.12.0 | [3.1](next-phase-2-design.md#31-stereotypes-that-contribute-structure) |
| 6.4 | Columns typed by an enum, a reference type or a scalar type next to their physical type; `sensitive` on columns | yes | Built, 0.12.0; the column's own `typeRef` removed in 0.28.0 | [3.2](next-phase-2-design.md#32-columns-typed-by-reference-types-enums-and-scalar-types). The owner's rule (2026-11-26): storage never names the model; entities point down at storage through their bindings. A column's type of values is now its bound type, the type of the attribute the bindings map to it; the checks (MQ4083, MQ4084, MQ7014, MQ7019), templates and usage read it, and a binding never changes DDL or migrations. A file with `typeRef` fails with MQ4082 |
| 3.5 | Bindings that record their provenance; a drift rule and re-sync; materialize types attributes by reference type | yes | Built, 0.12.0 | [3.3](next-phase-2-design.md#33-bindings-that-record-their-provenance-and-drift) |
| 6.6 | Seed foreign keys by natural key, stable derived ids, rows computed by a script | yes | Built, 0.12.0 | [3.4](next-phase-2-design.md#34-seeds-by-natural-key-stable-ids-and-scripted-rows) |
| 6.7 | Rename, retire and merge reference-type codes and types, each recording a value map | yes | Built, 0.12.0 | [3.5](next-phase-2-design.md#35-reference-type-refactors) |
| 3.6 | Operations, first cut: the kind with `subject`, `level` and `effect`; input members by type or key; outcomes with `completes` and `returns`; errors with `code` and `input`; `fires` and `requires`; `each operation`; csharp-dapper's `operation-contracts` unit | yes | Built, 0.12.0 | [4.1](next-phase-2-design.md#41-operations) |
| 3.6 | Operations, second cut: errors shared from stereotypes (`redefines`, `excludes`, MQ3029), file members and returns, paging, csharp-dapper's `operation-endpoints` unit | yes | Built, 0.12.0 | [4.1](next-phase-2-design.md#41-operations) |
| 3.7 | Project-defined kinds: the `custom` kind with project-declared types in kind files, members that have ids, content validation, translations, `each custom:<type>` and the tools for kind files and rows | yes | Built, 0.12.0 | [4.2](next-phase-2-design.md#42-project-defined-kinds) |
| 5.1 | Library packs: `uses` with version ranges, shared partials and namespaced helpers, libraries in project rule scripts, `pack new --library` | yes | Built, 0.12.0 | [5.2](next-phase-2-design.md#52-library-packs) |
| 5.3 | Packs that read each other's exports: unit `exports`, `exported`, incremental keys that follow them, `pack exports` | yes | Built, 0.12.0 | [5.3](next-phase-2-design.md#53-packs-that-read-each-others-exports) |
| 8.2 | Tests for packs: cases compared byte for byte, helper tests in the sandbox, `pack test` and `test_pack`, a case for each shipped pack | yes | Built, 0.12.0 | [5.4](next-phase-2-design.md#54-tests-for-packs) |
| 5.2 | Values calculated once by project scripts: calculation files per kind, `calculated` in templates, rules and agents, checks after resolution; nothing when a project declares none | yes | Built, 0.12.0 | [5.5](next-phase-2-design.md#55-values-calculated-by-project-scripts) |
| 8.3 | Declarative rules (selector, condition, severity, message) on the resolved model, and per-element suppressions with a required reason, for built-in rules too | yes | Built, 0.12.0 | [5.6](next-phase-2-design.md#56-declarative-rules) |
| 7.2 | Impact before apply: a batch's dry run lists referrers, diagnostics added and removed, reached databases and, per pack, the touched units and files | yes | Built, 0.12.0 | [6.1](next-phase-2-design.md#61-impact-before-apply) |
| 7.3 | A model diff between snapshots, folders and the working model, graded and grouped by package, with a Markdown form | yes | Built, 0.12.0 | [6.2](next-phase-2-design.md#62-a-model-diff-between-two-models) |

## Phase 3: built in 0.12.0

The design, `next-phase-3-design.md`, was approved on 2026-11-03 and merged in pull request #14; tasks H1 to H14 build
it. 0.12.0 was released on 2026-11-04.

| # | Item | Requested | Status | Notes |
| --- | --- | --- | --- | --- |
| 3.8 | One expression language for checks, validations, derived values and guards, lowered to SQL and JavaScript | yes | Built, 0.12.0 | [3.1](next-phase-3-design.md#31-one-expression-language-for-checks-validations-derived-values-and-guards). PostgreSQL only (MQ4056 elsewhere); actions keep their JavaScript form and sets, and may call an operation (4.6). The editor's text box for expressions is with the other screens below. |

## Left over from built items

| Item | Requested | Status | Notes |
| --- | --- | --- | --- |
| Editor screens for the items above | yes | Later | Screens for operations and project-defined kinds come first, since the JSON form handles their nested members worst. For custom kinds, in this order: an explorer section per kind, one form built from a kind's schema with a link picker, then custom properties on process nodes. Each item ships in the engine, the CLI and MCP first; the generic JSON form edits what has no screen yet. Each design section lists its screens under "Editor follow-ups". Built in 0.28.0: the type column on a binding and the entity's Copy tab. |
| Sign-off part 2: the simulation panel's Start row clips one select, and the Verbs tab doesn't count `delegate`'s uses | no | Later | Found in 0.20.0's browser passes. The owner said on 2026-11-08 they can wait; neither changes a name. |
| The provided packs as examples: cut `csharp-dapper`'s lifecycle runtime (step runners, trigger point pipelines, sign-off and delegation) back to examples of reading the model, and have gate 3 check that the generated code builds rather than run every scenario through it | no (proposed) | Proposed, waits for the owner's word | The owner, 2026-11-09: the packs are "an example of how you access the variety of settings", to make it easier to author custom packs; Maquettiste "doesn't just take a model and generate a working system". New designs follow this from revisions on. Cutting the runtime already released changes pack output, so it needs a note in the release notes. |
| Sealing facts into a revision, and squashing (6.2) | yes | Later | Built with the live planner (6.1): squashing must check each environment's ledger, which only 6.1 reads. Facts stay open until then. |
| Hand-written queries (5.5): SQL text in a separate `.sql` file beside the query, and for views and routines too | no | Later, if teams ask | [Design, section 19](sql-queries-design.md#19-what-comes-next), question 4. Needs sidecar loading, watching, renames and snapshots for three kinds at once. |
| Hand-written queries (5.5): a recursion limit (`maxRecursion`) and cycle detection on a recursive named query | no | Later, if teams ask | [Design, section 19](sql-queries-design.md#19-what-comes-next), decision 13. Each dialect says it differently. |
| Hand-written queries (5.5): **Convert to SQL text** on a built query | no | Later, if teams ask | [Design, section 19](sql-queries-design.md#19-what-comes-next). Starts a hand-written query from the built one's SQL. |
| Hand-written queries (5.5): one row, or one value, as a query's result | no | Later, if teams ask | [Design, section 19](sql-queries-design.md#19-what-comes-next). A new result shape for both query forms. |
| Hand-written queries (5.5): `table.written_by`, the queries that write a table | no | Later, if teams ask | [Design, section 19](sql-queries-design.md#19-what-comes-next). Templates can filter `database.queries` by `writes` today. |
| Hand-written queries (5.5): writes to views | no | Later, if teams ask | [Design, section 19](sql-queries-design.md#19-what-comes-next). Few teams write through views. |
| Hand-written queries (5.5): declared columns checked against a live database | no | Later | [Design, section 19](sql-queries-design.md#19-what-comes-next). Comes with `db check` (6.5). |
| Rationale, decision and status in templates for enum members, stereotypes and categories (3.11) | yes | Built, 0.12.0 | |
| Expression checks on a table an entity's mapping projects, naming the entity's columns (3.8) | yes | Built, 0.12.1 | An overlay's tree check names the entity's attributes and value object members by attribute name, since validation cannot know the column names the conventions give them; resolution lowers it through the projected table's columns, and an attribute the table does not store is MQ4008 at the check. |

## Phase 2: not built yet

Designed in sections 4 to 6 of `next-phase-2-design.md`. Every *build next* item of phase 2 is built; what follows is
*later*.

| # | Item | Requested | Status | Tasks | Design | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 5.8 | DDL as structured steps from the engine | yes | Later | 18 | [5.1](next-phase-2-design.md#51-ddl-as-structured-steps-from-the-engine) | The same output; built with the live planner (6.1), the only item it pays back, never on its own. |
| 6.9 | Declared environments | no | Later | 4 | [6.3](next-phase-2-design.md#63-declared-environments) | Added by the roadmap's review; mostly preparation for reading live databases. |

## Phase 3: not designed yet

| # | Item | Requested | Status | Notes |
| --- | --- | --- | --- | --- |
| 3.12 | Projections | no | Later | Added by the roadmap's review; operation payloads and scenarios use them. Needs 3.8. |
| 5.5 | The query kind for hand-written SQL, and CTEs in the structured query | yes | Built, 0.25.0 (#82) | [Design](sql-queries-design.md). For database-first teams. Written tables and result columns are declared, not read from the SQL text. Includes raw SQL as a binding's read source (from the bindings work below), built through hand-written queries. |
| 6.1 | A live PostgreSQL planner: `db plan`, `db apply`, `db adopt` | yes | Later | Large, PostgreSQL only. Built when more than one team manages databases with Maquettiste. |
| 6.5 | `db check`: generated DDL run against a scratch database | yes | Later | The second part of 6.5. A SQL parser is decided after `db check` shows how much is left. |
| 6.3 | SQL objects that revert | yes | Later | Built with the live planner (6.1), which runs the revert statements. |
| 6.3 | Typed triggers and row-level security policies | yes | Later | SQL objects cover these today. Typed grants are in "Not doing". Decided 2026-11-12: a policy's conditions (`using`, `withCheck`) and a trigger's `when` are written in the expression language (3.8), checked against the table's columns and lowered to SQL, with a SQL-text form kept for what the language can't say. PostgreSQL first, as for every expression (MQ4056 elsewhere). |
| 7.6 | Conventions tied to the rules that check them; where each resolved value came from | yes | Later | Helps agents explain answers. |
| 4.3 | Approval gates with stages | yes | Built, 0.20.0 (#67) | Built with richer sign-off part 2: [design](signoff-design.md) (rounds in series and side by side, and a stage skipped by a condition). |
| 4.4 | Timers from elements, task contracts, editable fields per state | yes | Later | Close to a team's workflow engine; after the lifecycle (4.1) and shared guards (4.2). Timers are an optional extra and reach beyond charts (the owner, 2026-11-10): before building, list every place a time limit fits (waits on moves, approval reminders, escalation and deadlines, how long a signature stays valid, service steps and people's tasks, time windows in rights, operations started on a schedule, effective dates, retention) and agree one shared way to say how long, counted from what, in which calendar, and what happens when time runs out. Service steps already name their operation (4.6); 4.4 can give them inputs in the shape of a call's. |
| 7.4 | A merge driver for model files | yes | Later | An optional integration for teams that keep models in git; the product never needs it. The model diff (7.3) covers review. |

## Phase 4: not designed yet

| # | Item | Requested | Status | Notes |
| --- | --- | --- | --- | --- |
| 3.13 | Views of the model: saved criteria that select elements | no | Later | Added by the roadmap's review. It was to be part of the documentation pack (5.6), which is not being built for now. |
| 5.10 | The trace map from generated lines to element ids | yes | Later | The second part of 5.10. |
| 4.6 | Processes linked to operations (was "Charts joined to operations"): checks on the operations that fire events, actions that call an operation with typed inputs, service steps that name their operation, both directions in the resolved model, the editor screens | yes | Built, 0.25.0 (#80) | [Design](processes-operations-design.md). Trimmed by the owner on 2026-11-10: no generated process runtime; Maquettiste models processes and runs none, and says exactly what each link states and what is left to the team. |
| 4.5 | A structure hash per process, and records in flight when a process changes | yes | Later | Needs the lifecycle (4.1); the state map is a step in the migration ledger (6.2). |
| 8.1 | Scenarios run against the running system | yes | Later | Needs operations (3.6) and projections (3.12); the team writes the test template. |
| 8.5 | Upgrade tests from history | yes | Covered | No separate feature: build the previous version from a folder or snapshot, migrate, run the suite. The guide page "Upgrade tests" walks through it. |

## Not doing

Decided on 2026-10-30 unless a row says otherwise, each with what to use instead.

| Not doing | Instead | Requested |
| --- | --- | --- |
| A separate trait (mixin) kind | Stereotypes that contribute structure, inherited by id (3.3) | yes |
| A stored by-name binding mode | Map by name as an authoring action, with provenance, a drift rule and re-sync (3.5) | yes |
| Relations inferred from foreign keys when the model resolves | Materialize writes them; bindings stay explicit (3.5) | yes |
| A package owning database schemas | Tables in packages; the database routes packages to schemas (3.4) | yes |
| Model import by package now | Cross-model imports, with phase C of the model service (below) | yes |
| New engine kinds per project concept | One `custom` kind with a project schema per type (3.7) | yes |
| A built-in message kind | A custom kind with translatable text (3.7, 3.9) | yes |
| Typed `key:value` tags | Properties through extension schemas, and the tags-to-property refactor (3.9) | yes |
| Open issues stored on elements | A tracker link in `decision` (3.11) | yes |
| Engine emitters for C# or other languages | The engine lowers expressions to SQL and JavaScript; packs render other languages from the typed tree (3.8) | yes |
| Connectors to outside requirement tools | A batch written by a script (3.10) | no |
| A built-in requirement kind, with `fulfills`, `verifies` and a coverage report (3.10, design 4.3) | A project's own custom kind, typed links, declared rules and a pack. Decided 2026-11-05; it comes back only if a team needs what a custom kind cannot give | yes |
| CSV import for custom kinds | A batch written by a script. Decided 2026-11-05; since 2026-12-11, rows export and import cover every kind, custom kinds included (see "Bulk changes and editor speed") | no |
| A helper that renders the SQL to copy a whole record with new ids (decided 2026-11-26) | The parts in foreign-key order and the copy description, read by a pack that writes its own copy statements; ids are made in too many ways for one helper | yes |
| A save mode for tables holding standard rows plus each owner's changes (decided 2026-11-26) | A pack's own statements; the binding writes the table it names | yes |
| Business calendars and escalation chains in the engine | Custom kinds (3.7); an escalation is a chain of timers | yes |
| A version element for processes | A structure hash per process, and a state map in the ledger (4.5) | yes |
| The engine running processes, or a process runtime generated by a provided pack | A team's own runtime, built from what the model holds. The generated runtime was dropped from 4.6 on 2026-11-10 | no |
| Documentation or SysML v2 export in the engine | A team's own pack, written from the resolved model | yes |
| Model documentation as an example pack (5.6), for now | A team's own pack; the process-docs pack covers process pages. Decided 2026-11-04 | yes |
| SysML v2 export as an example pack (9), for now | A team's own pack, written from the resolved model. Decided 2026-11-04 | yes |
| SysML v2 import | None planned | yes |
| Migration facts stored on elements | One fact file each in the ledger, projected onto resolved elements (6.2) | yes |
| Element ids in database object comments | The ledger table (6.1, 6.2) | yes |
| Typed grants; roles as product elements | Grants as SQL objects that revert; roles as names or a custom kind (6.3) | yes |
| Seed rows stored by column name | Rows keyed by column id; names accepted on every input (6.6) | yes |
| Reading version control: a git provider, `generate --at <ref>`, baselines and diffs from git refs | A model snapshot or a folder; Maquettiste also runs hosted, with no repository (5.10, 7.3) | yes |
| A physical snapshot committed with each revision | One hash per object; baselines from a model snapshot or a folder (6.2). The committed physical snapshot stays as an option. | no |
| Prompting for migration facts | One classifier records facts on every write; only intent is left pending (6.2) | no |
| Redefinition by restating a whole member | Redefinition by facet, keeping the inherited id (3.3) | no |
| JavaScript guards on operations | Operation guards in the expression language (3.8) | no |

## Other open work

Queued at 0.7.1, before the roadmap, from the owner's reviews; none of it was requested by a team that uses
Maquettiste. The old item "Migrations as recorded facts" became the migration ledger (6.2) and is built.

### Validation speed (fixed in 0.12.0)

The gate 3 bench line "MQ90xx-MQ92xx, whole model, added to validate" (400 ms budget) ran between 400 and 850 ms since
0.6.0. The cause: validation compiled every process expression into a shared cache of 512 entries only to find parse
errors, so with 1,000 processes the cache cleared itself on every run and its locks serialized the validation threads.
Validation now parses without compiling; the line measures 0 to 63 ms.

Scenario replay compiled through the same cache; the compiled expressions now travel with the process object, so a
model of any size compiles each process once (replay on the bench: 2,377 ms to 2,105 ms, 3,000 ms budget). Left: check
the editor's validation on the 5,000-entity scale dataset (`explorer-redesign.md` §4.5).

### Bindings, the rest (`binding` phases B and C)

Built in 0.6.0: an entity binds to a table, view or query of a database, with constant columns, a field map, write
columns and delete by key or soft delete; bulk auto-map, create tables, remove bindings, entities from tables.
Milestone D added provenance, drift and re-sync (3.5).

Built since:

- **The unmapped-attribute rule in the engine.** MQ4058 (a stored attribute of a bound entity that no field maps) is a
  binding rule of the engine, as the editor's field map reports it.
- **Raw SQL as a read source (0.25.0, #82).** A binding reads from a hand-written SQL statement, not only a table, view
  or built query. It came with hand-written queries (5.5): a binding's source may be a query written as SQL text.
- **Two fixes to the statements (0.26.1).** A field on a column a constant writes is read but never written, so an
  insert no longer names the column twice. A source query's parameter with a field's name is now MQ4121, since the
  select by key gave both one placeholder. Requested.
- **Subtypes in one table (0.27.0).** The base entity's binding names the type column once (`discriminatorColumn`); each
  derived binding's type code (its `discriminatorValue`, else its name) then filters reads, updates and deletes and is the
  value an insert writes. Reading a derived entity also returns the rows of the entities derived from it in the same table.
  The code is one value per entity per database: the same `discriminatorValue` serves relation ends with several types.
  Reading the base returns every row of its hierarchy, subtypes included, and none of another entity's in the table; the
  base is saved only when its binding writes, its insert then writes its own code, and its updates and deletes keep the
  same codes. A field on the type column is read only. A derived entity in its base's table may not name its own column.
  MQ4122 to MQ4126 check the column and the codes. Requested.
- **The parts of a whole record (0.27.0).** `entity.parts` lists each entity's composition parts at every level, with the
  owning end, the parent part, an order safe for foreign keys (reversed for deletes; a circle of links marked `in_cycle`)
  and per database the foreign key to the owner. A part end with several types is left out. [The design](parts-and-copy-design.md).
  Requested.
- **What a copy carries over (0.27.0).** An entity's optional `copy` block: per field `reset`, `clear` or `original`; per
  kind of part `all`, `one` (by a condition or a state, else the latest by a field) or `none`; links inside the copy
  pointed at the copies, links out kept. `entity.copy` resolves it for templates; MQ3045 to MQ3048. Scenarios don't run
  copies yet. Covers "Revisions, the rest: what a copy carries over". [The design](parts-and-copy-design.md). Requested.
- **Editor screens for the type column and the copy block (0.28.0).** The Storage tab's binding card has a Type column
  section (a base picks the column and code; a derived entity sees the column from its base, sets its code and sees the
  codes its reads keep), and the entity editor has a Copy tab for the `copy` block (fields, links, and the tree of parts with
  all, one or none, a condition or state choice and latest by). The parts tree and the codes are worked out in the editor
  from the documents; no API change. Part of "Editor screens for the items above".
- **Queries stop naming entities (0.27.0).** A query that names an `entity` as its rows' shape or has `collections` is
  warning MQ4127, once per file (at `/entity`, else `/collections`); teams may change its severity or turn it off in
  `validation.rules`. Such a query still resolves and renders as before; removal comes in a later version. The way now:
  the query declares only its columns, the entity reads it through its binding's `source`, and a record's parts come
  through composition (`entity.parts`), each part with its own binding. `csharp-dapper` teaches the binding way and still
  renders a query that names an entity; the reference sample's `OpenSalesOrders` query lost its entity and its lines
  collection, and the new read-only entity `OpenSalesOrder` binds to it. Requested.
- **A table per type (0.29.0, pull request 1 of "Retiring projection", released 2026-11-28).** A derived entity's binding names its
  table's foreign key to the base's table (`baseForeignKey`) and maps only the entity's own attributes. The key is the
  foreign key's columns; reads join up the chain; each base's table renders its insert, update and delete for the derived
  entity (its type code, the base's constants), the root's insert returning the generated key; a soft delete is the base's;
  `exists` probes a row. Type-column membership and several types read it. MQ4128 to MQ4136. A relation mapping's
  `attributes[].column` also works on the foreign-key shape. `csharp-dapper` builds the repository. Child tables and
  deeper field paths follow in the same pull request. [The design](retire-projection-design.md).
- **Child tables and field paths of any depth (0.29.0, pull request 1 of "Retiring projection", released 2026-11-28).** A binding
  keeps a list attribute, or a single value object, in a table of its own (`childTables`: the attribute, the table, the
  owner foreign key on the owning table's primary or unique key, fields, an integer order column for a list, constants,
  columns). Each entry renders its select by owner (ordered), delete by owner and insert of one row; writes replace the rows,
  after the owner's insert, and a delete removes them first unless the key cascades. Inherited attributes work with a table
  per type and with one table per hierarchy; a copy carries the rows as the attribute's `onCopy` says. Field paths walk
  nested value objects to any depth, and a path that ends at a nested value object or a list maps a JSON column. MQ4137 to
  MQ4144; MQ4058 counts nested members. `csharp-dapper` loads and writes the rows in one unit, its bases' too, and its delete
  checks the row first. The Storage tab has a Child tables section and a Base table section, the field map walks nested
  paths, and the SQL preview shows every level and child table. [The design](retire-projection-design.md), section 5.
- **"Create tables…" proposes every shape (0.29.0, pull request 2 of "Retiring projection", step 2a, released 2026-11-28).**
  `materialize-tables` proposes tables with its own designer, outside resolution, only when asked: a hierarchy, named whole,
  as one table, a table per concrete entity or a table per type (`hierarchy`); a list in a child table with a `childTables`
  entry, or a JSON column (`listStorage`); a junction table and relation mapping for a many-to-many relationship; a relation
  mapping naming a one-to-many foreign key; an attribute's default expression as the column's SQL default; a list of a
  reference type in a table of its own. The preview answers `choices`. The editor's dialog asks once per hierarchy and once
  per list. Proved on the billing model (every dialect, each hierarchy shape), the reference sample and the bench's
  synthetic model: the same table scripts but for the reference constraints and lookup tables the pack wrote in seed.sql, now
  declared, and no schema change (one migration with the rekey fact's ledger rows). Entity seeds now write through bindings and
  relation mappings in `sql-ddl` (a table per type, child tables, junction and foreign-key relations). Step 2b is
  done (0.29.0): the reference sample (210 designed tables, 439 relation mappings, every entity bound), the
  billing, processes and schemas fixtures and the bench's synthetic model now use designed tables, bindings and relation
  mappings, and every database says `byConvention: none`. The generated DDL is the same but for the lookup tables and
  reference constraints, which move from seed.sql into the schema. The sample's storage lives in `domain/storage/`. Pull
  request 3 deleted the projected copies of the billing and processes fixtures and of the physical and mappings validation
  families, and converted or deleted what still projected: the validation fixtures names-keys, values and reference-data, and
  the editor's several-types-storage fixtures. [The design](retire-projection-design.md), sections 6 and 7.
- **Projection removed (0.29.0, pull request 3 of "Retiring projection", released 2026-11-28).** Tables are no longer laid out
  from entities; every table is designed. A file with a removed key is error MQ4145 (one per file; no setting changes
  it). A database with no `byConvention` is warning MQ4146 while an entity is not bound to it (its quick fix writes `none`). Baselines and snapshots from
  before 0.29.0 read with the removed keys dropped. The Settings › Conventions "Older projects" panel and the overlay mode
  are gone. Requested flag as above. [The design](retire-projection-design.md), section 9.
- **Queries stop naming entities: removal (0.28.0).** `entity`, `collections` and a select field's `attribute` are gone
  from the query format, the resolved model, the SQL renderer (`query_collection_sql` too), `csharp-dapper` and the
  editor. A file that still has one does not load: MQ4127 is now an error at load that no setting changes, naming the
  replacement. The rules that only judged those keys (MQ4025, MQ4026, MQ4027, MQ4032, MQ4033, MQ4041, MQ4116) left the
  catalog, their ids not reused. The billing fixture's two older queries now declare their own columns. Requested.

Left:

- **Split.** One entity read from and written to several tables.
- **Routine bindings.** Read, write and delete through stored routines.
- **Converters** as named, reusable elements on a field map.

Requested on 2026-11-26; the owner approved the order and the decisions the same day. The requesting team answered the
design questions on 2026-11-26; their answers are folded in below.

- **The parts of a whole record** and **what a copy carries over.** Built in 0.27.0; see "Built since" above. Settled: a
  part that is not copied leaves its own parts out too; `reset` on a column the database fills means the insert leaves it
  to the column's default, so the copy gets a fresh value.
- **Queries stop naming entities.** Built: retired in 0.27.0 (warning MQ4127), removed in 0.28.0 (MQ4127 an error at
  load); see "Built since" above. A query's `entity` (its rows' shape) and `collections` (an entity's lists filled per
  relation end) predated the decision below that the database knows no entities.
- **Views and functions a stereotype adds.** Later. A script works them out from a table's columns and the model treats
  them like written ones; a script that writes them into the model with `upsert` works today.

Decided: the database knows no entities; entities own their bindings; writes of attribute-per-row (EAV) tables are out.

- **Retiring projection (tables made from entities).** Built and released in 0.29.0 on 2026-11-28 (all three pull requests: the binding shapes; "Create tables…" for every shape and our converted models; the removal). Removed: `byConvention` all and packages, entity mappings, overlays, the promoted shape, six rules (MQ4007, MQ4012, MQ4013, MQ4014, MQ4054, MQ4079) and the template members that described them. Old files are error MQ4145; a database with no `byConvention` is MQ4146 while an entity is unbound. The validation fixtures names-keys, values and reference-data and the editor's several-types-storage fixtures were converted or deleted, and the projected fixture copies are deleted. Design: [retire-projection-design.md](retire-projection-design.md).
  Asked for by the owner on 2026-11-26 (not requested by a team). One release (0.29.0), three pull requests: bindings
  learn every shape projection makes (table per type with `baseForeignKey`; an attribute in a child table, as a list or
  a single value, with `childTables`; field paths of any depth; relation attributes on a foreign key; entity seeds
  through bindings); "Create tables…" proposes every shape and converts our sample, fixtures and bench model with no DDL
  change and no migration; then conventions that lay out tables, overlays, the entity half of mapping elements and the
  promoted shape are removed, with guards for old database files and baselines. Relation mappings stay. Revision 3
  folds in a Fable review; about 14 to 17 days. The requesting team answered on 2026-11-26 that they use none of what is
  removed. The team's two follow-up answers (section 10) clear the guards for them. The owner confirmed D1 to D4 on 2026-11-26.

### Model service: persistence providers, snapshots, a model library (snapshots built in 0.8.0)

The model stops being only "the JSON files in this checkout" and becomes something an instance serves; generation stays
something a checkout does. One central instance can hold many models (title, entity and table counts, last updated),
each with snapshots (name, date) that can be opened read-only, restored, compared, exported and imported.

**Built (2026-10-05, phase A, engine, server and editor).** Snapshots as deterministic zip archives under
`.maquettiste/model-snapshots/`, with take, list, rename and publish, delete, open read-only, compare, restore, export
and import, over the API, the CLI, MCP and the editor. `snapshots.md` and erratum E45 record them.

Left in phase A: instance capabilities (`model: read`, `generation: off`, `packs: read|off`); generating from a snapshot
with its packs.

**Snapshots in object storage (asked 2026-10-05, on hold).** Keep snapshot archives in an S3-compatible bucket instead
of the model folder. The credentials never go in `maquettiste.json` (it is in the repository): they are host site
variables, the secret key marked secret (encrypted by the host, never sent back), and environment variables for the CLI.
Settings › Snapshots shows where snapshots go and a connection test, never the key. Every snapshot operation works the
same; opening one downloads its archive once into the cache; compare reads the two small index entries first. Proposed,
to confirm when it is picked up: the bucket is the only store when configured, with a one-time "Upload local snapshots";
configured per instance (fits the central service), not per project.

Phases B (an http provider, multi-model service mode, the library picker, `generate --model <url>`) and C (a database
provider with versions as history, accounts and single sign-on, per-model permissions, cross-model imports) are
unchanged.

Decided: one central service, many models, one URL; working models are visible, and a snapshot can be marked published;
packs travel with a snapshot only when asked; compare is in phase A; snapshots are zip files on the file provider.

Open questions:

1. Do developers need a local copy of the model, or is `generate --model <url>` enough (and what about offline work)?
2. Auth for the first cut: is one shared token per instance enough until accounts arrive?
3. Should cross-model imports (shared vocabularies) be designed now, since they shape the archive format (it can carry
   an `imports` list later)?
4. Should anything in a working model be hidden from a reviewer?
5. Should a project keep its snapshots out of version control (the product writes no ignore file), or are they model
   history to keep?

### The assistant, next steps

Built in 0.7.0: the sidebar reads the whole model and proposes model changes as reviewed diffs.

- Let it propose pack and extension file edits, reviewed the same way.
- Let it run a plan and show the diff (apply stays a user action).
- Drafting a template from an example output (the spec's last assist task) waits on pack writes.

### Setting up other AI tools

| Item | Requested | Status | Notes |
| --- | --- | --- | --- |
| `init --agents <names>` or `all`: set up AI tools other than Claude Code | yes (the owner) | Built, 0.24.0 (#76) | For each tool named, init writes the file the tool reads to find the server and a copy of the modeling skill. Nine tools: Claude Code, Codex, GitHub Copilot, Cursor, Grok Build, Kiro, Junie, Devin and Amp. Nothing is written for a tool that is not named. `init --skill` refreshes, and `--skill --check` checks, every copy of the skill Maquettiste owns; a copy without its header is the team's own and is left alone. A JSON file with comments is never rewritten, and every path is checked before the first write. |

### The resolved model's contract

| Item | Requested | Status | Notes |
| --- | --- | --- | --- |
| A versioned contract for the resolved model: a JSON Schema and a readable reference, made from the engine's own record types, copied into every project, with the version in every answer | yes (the owner) | Built, 0.24.0 (#78) | [The design](resolved-contract-design.md). Not frozen before version 1: the version is the release, and any release may change it. Checks between versions come with version 1. Left out for now: completion in the pack editor, typed reader packages and a guide for process runtimes. |

### Smaller items

- **The store rescans every file per request.** Reading the model snapshot stats every model file each time (about
  150 ms on 40,000 files); a file watcher or a cheaper change check would remove most of a warm preview's time.
- **Oracle DDL against a server.** Every other dialect ran against a real server in 0.6.0; Oracle did not.
- **Other lifecycle capabilities that may come after the items above.** Per-state access, required fields on entry and
  exit (partly 4.4), a reject path, observers and acknowledgers. Listed as directions to confirm in
  [lifecycle-capabilities.md](lifecycle-capabilities.md#what-this-changes-for-item-41).
- **No sign-in without a token, and host names (the owner, 2026-11-25).** Built, 0.26.0 (#86). In local mode with
  no `MAQUETTISTE_EDITOR_TOKEN`, nobody signs in, from any address; with a token, everyone does. The address and
  host-name rules, `MAQUETTISTE_LOCAL_PEERS` and `MAQUETTISTE_LOCAL_TRUST` are gone, so Docker Desktop no longer shows
  a sign-in page. The image moves to static-site-hosting 0.10.2: the editor also answers at `localhost` and `127.0.0.1`
  (`MAQUETTISTE_EDITOR_HOST`, which can add public names behind a reverse proxy, with a token), the host's admin app moves
  to `maquettiste-admin.localhost` (`MAQUETTISTE_ADMIN_HOST`), `MAQUETTISTE_TRUST_PROXY` lets a proxy's forwarded headers
  through, and the first-boot key shim is gone. Accounts come later, on top of this.
- **Lock files.** The project-reference ranges in `packages.lock.json` still read `1.0.0-alpha.1` (harmless metadata
  from the first restore). Refreshing them would mean a release script that re-evaluates the locks at every version
  bump.

### Editor approachability (waits on a walkthrough with the owner)

- A reorganization for non-experts: onboarding, naming, empty states, a clearer first screen. Collect confusion points
  in a live walkthrough first.
- **Found by a browser walkthrough (2026-11-06), older than 4.1:**
  - Large charts open at about 5% zoom on first view.
  - Pickers, favorites and some messages show internal names or raw ids where display names belong; a reference error names
    an id rather than the element.
  - A Problems row reveals its element only with Enter, not with a click or double-click. Fixed in 0.25.1: a click opens
    the element's editor.
  - Clicking a scenario row in the process editor doesn't select it in the inspector.
  - The dark theme was not checked properly; check it in the walkthrough.
- **The Processes explorer is too flat (the owner, 2026-11-05). Built for 0.13.1 in #41.** Today each domain lists every process in one list
  (lifecycles, orchestrations and libraries mixed), and Actors is one flat list after the domains. Proposed:
  - In each domain, processes grouped by use: **Lifecycles**, **Orchestrations** and **Libraries**. A lifecycle shows
    the entities it governs beside its name.
  - Under a process: **States**, **Events**, **Guards and actions** and **Gates**, then **Scenarios**, failed ones
    first, each with its status.
  - **Actors** grouped by type: **People**, **Roles** and **Systems**. "Systems" is the folder's label only: the
    actor type stays `external-system` in files, and its label elsewhere stays "external system". The system itself,
    which a later item makes the actor of automatic moves, is labeled **Automatic**, so the two aren't confused. Once
    actors have membership, a role lists its members, and scenario personas sit with their scenarios.
  - In the Domain model explorer, an entity lists the lifecycles that govern it. An actor's row says where it acts.
  - **Built right after 4.1 (the owner, 2026-11-05).**
