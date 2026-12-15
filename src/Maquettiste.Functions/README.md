# Maquettiste.Functions

The editor's server side: the static-site-hosting function handlers in `_functions/` that serve the `/api/*` contract
(`docs/api/openapi.yaml`, phase2-design.md §3) over the Maquettiste engine.

- `_functions/` holds exactly the files that go into the site zip. The host compiles them at deploy time against the engine
  packages baked into the image; `Directives.cs` carries the `#:package` lines (with the stamped engine version) and is excluded
  from this project's own build.
- `Maquettiste.Functions.csproj` compiles the rest of `_functions/*.cs` as a library, so the IDE, `dotnet build` and
  `tests/Maquettiste.Functions.Tests` see the same code.

Conventions every handler follows:

- The body runs inside `Api.GuardAsync` (or `Api.Guard`). The host catches a handler's exception itself and answers
  `500 text/plain`, so the contract's problems are produced here: `IOException` and `UnauthorizedAccessException` become
  503 `model-unavailable`, anything else 500 `internal` with the trace id, and the failure is logged.
- Errors are RFC 9457 problems with a stable `code` (`Api.Problem`); bodies are read with `Api.ReadJsonAsync` (4 MB cap,
  JSON only); writes need `If-Match` (`Api.TryGetIfMatch`).
- `SignInGate` (middleware, order 0) decides the open editor (no token set), cookies, tokens and API keys before any handler runs.
  Roles are `viewer` < `editor` < `admin` (`Api.Require`); local-mode callers are all `admin`.
- Realtime events stay under `Api.MaxEventBytes` (the host refuses payloads over 256 KB).
- The assistant (`AssistEndpoints.cs`, `AssistService.cs`; erratum E44) is the one place that talks to the host's `IAiChat`. Its
  handlers check the caller themselves (function calls bypass `[AiAccess]`), `POST /api/assist/chat` answers with server-sent events
  written by an `IResult`, and conversations and per-day token usage live under the cache folder (`<cache>/assist/<user hash>/`),
  never in the model. The loop follows the host's tool rules (host-contracts.md §1.3); the tools come from the engine's `AgentTools`.

- Snapshots (`SnapshotEndpoints.cs`; docs/engineering/snapshots.md): `/api/snapshots` over the engine's `SnapshotLibrary`. The model
  reads the editor needs take `?snapshot=<id>` (`SnapshotEndpoints.AsOfAsync` swaps in the snapshot's read-only store and generation
  service); `SignInGate` refuses `?snapshot=` on anything else (409 `snapshot-read-only` for a write, 400 `snapshot-unsupported`
  for another read), and lets `POST /api/snapshots/import` through with an `application/zip` body. An import body over the host's
  request bound (536,870,912 bytes in static-site-hosting 0.4.0) answers 413 with `tooLarge` and MQ1011, from `Content-Length` or
  from the reader's 413, instead of the 503 `model-unavailable` the reader's `IOException` would map to.

- Hosted mode (`MAQUETTISTE_MODE=hosted`, read when the functions load): the site's data folder holds `model/` (the model root),
  `server/` (the accounts) and `output/` (the repo root unless `MAQUETTISTE_REPO_ROOT` is set). `AccountStore.cs` keeps users, API
  keys and the server settings in `server/accounts.json`, read once and written whole (temporary file, then move) under a lock;
  passwords are PBKDF2-SHA256 with 600,000 iterations, link tokens and keys are SHA-256 hashes. A start with no accounts makes
  `admin` with `MAQUETTISTE_ADMIN_PASSWORD`, or a generated password that is logged once, written to
  `server/bootstrap-password.txt` and must be changed at the first sign-in. `EditorAuth` reads the account on every request (cookie:
  id, security stamp, issue time; or `Authorization: Bearer mq_...`), so role changes, blocks and password changes apply at once; the
  editor token is ignored. `SignInGate` renders the account pages (`AccountPages.cs`: sign-in, `/signup`, `/invite/<token>`,
  `/account/password`) and holds an account with a temporary password on that page. `AccountEndpoints.cs` serves the account, user
  and server settings operations (404 `not-hosted` in local mode) and publishes `session.changed`. The server settings turn off
  writing generated files (`generation-writes-off`) and the assistant for viewers (`assistant-off`). `SaveAuthors` remembers in
  memory who saved what for `savedBy` on save conflicts and `by` on `model.changed`. `docker/compose.hosted.yaml` runs it on one
  named volume.

- Hosted backups (`BackupService.cs`, `BackupEndpoints.cs`, `BucketClient.cs`; admins only, 404 `not-hosted` in local mode): a
  backup is a snapshot with packs whose origin is `backup` (`SnapshotLibrary.CreateBackupAsync`), so it shows in Snapshots; keep
  the last N deletes backups only, on the server and in the bucket. Settings, the last run and the schedule's bookkeeping live in
  `server/backups.json` (the bucket's secret key encrypted with the host's `IDataProtectionProvider`, never sent back). `[Every("1m")]`
  checks whether the daily time (in the server's time zone) has come since the last run; a semaphore and `server/backup.lock`
  keep two runs from overlapping, also while a deploy overlaps two builds. `BucketClient` is a small S3 client on the host's
  `IHttpClientFactory` (Signature Version 4; put, get, list v2, delete; one PUT per backup, so 5 GB at most; no timeout on object
  bodies, two minutes for other calls). A bucket-only backup is fetched and imported as a backup (`ImportBackupAsync`, same id, no
  upload size limit) and restored; an uploaded archive never keeps origin `backup`, and only an admin deletes a backup. The file
  is read from disk on every use and the schedule decides while holding the lock file, so two overlapping builds never run one
  slot twice; a slot counts as done only when its run ends (a run stopped by a restart is recorded and tried again).

- Workspace detection (`WorkspaceDetection.cs`): the name `GET /api/project` and the assistant's `get_project` report,
  from `MAQUETTISTE_WORKSPACE` or the files a checkout keeps (`.git/HEAD`, a linked worktree's `.git` file), read
  without running git. It is a host feature because the engine reads no version control (next-phase-1-design.md section
  3.1): the hosts pass what they found to the engine as a `WorkspaceInfo`. `GET /api/project` detects it on each
  request; the assistant (`AssistService`, a singleton) and `maquettiste mcp` detect it once, when they start, so they
  report the old branch after a switch until restarted. The file uses the base class library only, and
  `Maquettiste.Cli.csproj` compiles this same file through a linked `<Compile Include>` for `maquettiste mcp`, so one
  copy exists and no project references both hosts; the image's CLI stage (`docker/Dockerfile`) copies the file for it.
  The top bar's git status (`GitStatus.cs`) stays a host feature too.

Test with `dotnet test tests/Maquettiste.Functions.Tests`; `EditorHost` runs requests through the gate and a reflection router
the way the host does, including its `500 text/plain` for an escaped exception (`EditorHost.HostFailures`).
