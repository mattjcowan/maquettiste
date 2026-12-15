using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using Maquettiste.Cli.Commands;
using Maquettiste.Engine;

namespace Maquettiste.Cli;

/// <summary>How much the CLI writes to stderr.</summary>
internal enum Verbosity
{
    /// <summary>Errors and diagnostics only; no progress, no summary.</summary>
    Quiet,

    /// <summary>Progress and a summary.</summary>
    Normal,

    /// <summary>Also stage timings.</summary>
    Detailed,
}

/// <summary>The progress style (<c>--progress</c>).</summary>
internal enum ProgressStyle
{
    /// <summary>No progress.</summary>
    None,

    /// <summary>A line when each stage starts and ends.</summary>
    Plain,

    /// <summary>One rewritten line on a terminal.</summary>
    Terminal,

    /// <summary>One JSON line per update.</summary>
    Json,
}

/// <summary>The global options, resolved.</summary>
/// <param name="Environment">The process view.</param>
/// <param name="Line">The parsed command line.</param>
/// <param name="Verbosity">The verbosity.</param>
/// <param name="Progress">The progress style.</param>
/// <param name="Jobs">The <c>--jobs</c> value.</param>
internal sealed record GlobalContext(CliEnvironment Environment, CommandLine Line, Verbosity Verbosity, ProgressStyle Progress, int? Jobs)
{
    /// <summary>Results.</summary>
    public TextWriter Out => Environment.Out;

    /// <summary>Messages.</summary>
    public TextWriter Error => Environment.Error;

    /// <summary>The model folder name under the repo root.</summary>
    public const string ModelFolder = ".maquettiste";

    /// <summary>
    /// The repo root: <c>--repo</c> when given (relative to the current directory), else the nearest ancestor of the current directory
    /// holding <c>.maquettiste/maquettiste.json</c>, else the current directory.
    /// </summary>
    /// <param name="search">Whether to search ancestors (<c>init</c> does not).</param>
    /// <returns>The absolute repo root, without a trailing separator.</returns>
    public string RepoRoot(bool search = true)
    {
        if (Line.Value("--repo") is { } repo)
            return Path.TrimEndingDirectorySeparator(Path.GetFullPath(repo, Environment.CurrentDirectory));
        var current = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Environment.CurrentDirectory));
        if (search)
        {
            for (var dir = new DirectoryInfo(current); dir is not null; dir = dir.Parent)
            {
                if (File.Exists(Path.Combine(dir.FullName, ModelFolder, "maquettiste.json")))
                    return Path.TrimEndingDirectorySeparator(dir.FullName);
            }
        }

        return current;
    }

    /// <summary>
    /// The cache folder (D13): <c>--cache-dir</c>, else <c>$MAQUETTISTE_CACHE_DIR</c>, else the OS user cache folder
    /// <c>…/maquettiste/&lt;first 16 hex of SHA-256 of the repo path&gt;</c>.
    /// </summary>
    /// <param name="repoRoot">The repo root.</param>
    /// <returns>The absolute cache folder.</returns>
    public string CacheDirectory(string repoRoot)
    {
        if (Line.Value("--cache-dir") is { } dir)
            return Path.GetFullPath(dir, Environment.CurrentDirectory);
        if (Environment.GetEnvironmentVariable("MAQUETTISTE_CACHE_DIR") is { Length: > 0 } fromEnv)
            return Path.GetFullPath(fromEnv, Environment.CurrentDirectory);
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(repoRoot)))[..16];
        return Path.Combine(UserCacheRoot(), "maquettiste", hash);
    }

    /// <summary>Engine options for a repo.</summary>
    /// <param name="repoRoot">The repo root.</param>
    /// <returns>The options.</returns>
    public EngineOptions EngineOptions(string repoRoot) => new()
    {
        RepoRoot = repoRoot,
        CacheDirectory = CacheDirectory(repoRoot),
        MaxDegreeOfParallelism = Jobs ?? 0,
    };

    /// <summary>Writes a line to stderr unless quiet.</summary>
    /// <param name="message">The message.</param>
    public void Info(string message)
    {
        if (Verbosity != Verbosity.Quiet)
            Error.WriteLine(message);
    }

    private string UserCacheRoot()
    {
        if (OperatingSystem.IsWindows())
            return System.Environment.GetFolderPath(System.Environment.SpecialFolder.LocalApplicationData, System.Environment.SpecialFolderOption.DoNotVerify);
        var home = Environment.GetEnvironmentVariable("HOME") is { Length: > 0 } h
            ? h
            : System.Environment.GetFolderPath(System.Environment.SpecialFolder.UserProfile, System.Environment.SpecialFolderOption.DoNotVerify);
        if (OperatingSystem.IsMacOS())
            return Path.Combine(home, "Library", "Caches");
        return Environment.GetEnvironmentVariable("XDG_CACHE_HOME") is { Length: > 0 } xdg && Path.IsPathFullyQualified(xdg) ? xdg : Path.Combine(home, ".cache");
    }
}

/// <summary>Parses the command line, resolves the global options and runs one command.</summary>
/// <param name="environment">The process view.</param>
public sealed class CliApp(CliEnvironment environment)
{
    private const string Usage = """
        Usage: maquettiste [global options] <command> [options]

        Commands:
          init                  Create .maquettiste/, the schema files and a starter pack
                                  --pack sql-ddl|csharp-dapper|none (default sql-ddl), --hooks,
                                  --mcp (.mcp.json), --skill (.claude/skills), --agent-setup (both),
                                  --agents <names>|all (the MCP file and skill of each AI tool named: claude, codex,
                                  copilot, cursor, grok, kiro, junie, devin, amp; claude writes the --agent-setup files),
                                  --force (overwrite a skill edited by hand; else it goes to SKILL.md.new),
                                  --skill --check (write nothing; exit 2 when a copy of the skill is missing, stale or edited),
                                  --docker <image> (implies --mcp unless --agents: the files run the server in the image),
                                  --runtime docker|podman (the container command for --docker, default docker),
                                  --name <project name> (default: package.json name, git remote, folder)
          validate              Validate the model and packs
                                  --against <snapshot id | folder> (also compare with a baseline: changes
                                  that need a migration fact and have none are MQ4102),
                                  --format text|json|sarif, --output <file>
          generate              Incremental generation
                                  --pack <name> (repeatable), --force,
                                  --hand-edits fail|overwrite|skip, --watch, --dry-run, --diff,
                                  --check (render every root in memory; exit 2 when a file would change),
                                  --against <snapshot id | folder> (diff the schema from a baseline model
                                  for this run; the committed snapshots stay as they are),
                                  --unit <pack/unit | unit> and --element <id> (repeatable: only those units
                                  run, values of one option OR, the two AND; every other file stays as it is),
                                  --format text|json, --no-wait
          migrate               Upgrade the model format (format 1 is current)
          migration list        The open migration facts in applied order: order, id, fact, state and the intent
                                  it lacks, stale, summary; --database <name|id>, --format text|json
          migration fold        Remove stale facts and join consecutive facts on one object into the last one:
                                  --database <name|id>, --against <snapshot id | folder> (its facts stay; default:
                                  the facts the committed snapshot rendered, else pending facts only), --dry-run,
                                  --format text|json
          migration ledger      Print the migration ledger's DDL for a PostgreSQL database (contract version 1):
                                  --database <name|id> (default: the only PostgreSQL database), --grant-read <role>
                                  (also print the read grant), --format text|json, --output <file>
          format                Rewrite every model file in canonical form and report the count
                                  --check (write nothing; exit 2 when a file would change)
          pack new <name>       Scaffold a template pack under .maquettiste/templates/<name>/
                                  --from empty|sql-ddl|csharp-dapper; --library writes a library pack (no units,
                                  partials/header.scriban, a helpers.js) that other packs list in their uses
          pack remove <name>    Preview removing a pack (its folder, its packs.<name> settings entry and its manifests);
                                  --apply removes it; the files it generated stay on disk, untracked; --format text|json
          pack rename <name> <new-name>
                                Preview renaming a pack (its folder, its packs.<name> settings entry, its manifests and unit
                                  states); --apply renames it and moves the generation hints that name it (--keep-hints
                                  leaves them); the files it generated stay tracked; --format text|json
          pack exports <pack>   Print the names a pack exports per element, evaluated now from the model: --element <id>
                                  (repeatable, at most 20; without it, the model-scope record), --format text|json
          pack test [<pack>...] Run the tests in each pack's tests/ folder (every pack that has one by default): each case
                                  runs as a fresh project and its output must equal its expected/ tree; tests/*.test.js
                                  run the helper tests. --case <name> (repeatable; runs no helper tests), --update
                                  (rewrite each case's expected/ from its output), --format text|json; exit 1 on a failure
          bench                 Run the synthetic benchmark
                                  --out <dir>, --seed, --entities, --relations, --enums, --fanout, --keep,
                                  --baseline <file>, --max-regression <percent>, --format text|json, --no-example-packs,
                                  --advisory-budgets (budgets reported only; the regression gate decides)
          l10n status           Default locale, declared locales, completeness per locale and shard (--format text|json)
          l10n export <locale>  Translations as XLIFF 2.1 or CSV: --format xliff|csv, --out <file>
          l10n import <locale> <file>
                                Preview an XLIFF or CSV import (added, changed, stale confirmed); --apply writes it,
                                  --check exits 2 when it would change something, --format text|json
          l10n prune            List orphan translations (MQ7203); --apply removes them
          l10n set-default <locale>
                                Preview making a locale the default (texts swap between files and shards); --apply
          seed new <type>       Create a reference type's seed with the code, label and description columns
          seed export <seed>    A seed's rows as CSV (seed id or name, or the id or name of the element it seeds), a
                                  scripted seed's rows as its script returns them
                                  --locale <tag> (repeatable: its label and description columns), --out <file>
          seed import <seed> <file>
                                Preview a CSV import: --mode merge|replace; --apply writes it, --check, --format text|json;
                                  a seed whose rows a script computes takes none
          seed preview <seed>   A seed's rows, written or scripted, one line per row (key, id, cells); --database
                                  <name|id> gives them as that database receives them (stable ids, foreign-key values),
                                  --format text|json
          process simulate <process>
                                Run a process through inputs: --inputs <file|-> (an array of steps, or { start, steps }),
                                  --scenario <id|name> (its steps first), --from <index>, --format text|json
          process record <process> <name>
                                Preview a scenario recorded from --inputs <file> (expectations from the replay); --apply writes it
          process verify [<process>...]
                                Replay the scenarios of the processes (all by default); exit 1 on a failure; --format text|json
          process export <process>
                                The process as an XState machine config: --format xstate, --out <file>
          process import <file> Preview an XState config import: --domain <package> (new process), --name, --use,
                                  --subject (listed in subjects), or --into <process> (keeps its ids and its subjects' form);
                                  --apply writes it, --format text|json
          process sync-enum <process>
                                Preview syncing a lifecycle's bound enum with its states; --entity <id|name> (the subject whose
                                  enum, else its one enum binding), --apply, --check, --format text|json
          process sync-codes <process> <entity> <attribute>
                                Preview giving the states codes from the attribute's type (a reference type's codes, enum
                                  members, allowedValues) and binding it; lists what is unmatched; --apply, --check, --format
          process trigger-sequence <lifecycle> --verb <key>
                                What runs, in order, when the verb happens: the built-in steps, then each trigger point;
                                  --state, --entity, --attribute (repeatable), --end, --transition, --format text|json
          model export          The model as data: canonical documents, or with --resolved the resolved model's records
                                  --format json|ndjson (default json: one array), --out <file>, --fields <a,b,...>,
                                  --kind, --package <id|name>, --tag, --category, --stereotype, --query, --ids <a,b,...>;
                                  --resolved --scope all|entities|relations|processes|databases|tables|... --database <id|name>
          model export-rows --kind <kind>
                                The elements of a kind, or with --list <list> the items of one of its lists (attributes,
                                  members...), as rows to edit in a spreadsheet: --format csv|json (default csv), --out <file>,
                                  --fields <a,b.c,...>, --package <id|name>, --nested (also the packages under it), --tag,
                                  --category, --stereotype, --query, --ids
          model import-rows --kind <kind> <file>
                                Compare edited rows with the model and preview the change as one batch: --list <list>,
                                  --apply (write it, all or nothing), --format text|json; rows never delete
          model stats           The kinds present with their counts: --by kind|package, --kind <kind>, --format text|json
          model delete <id|name>
                                Delete an element: --resolution refuse|remove-references|delete-dependents (default refuse;
                                  delete-dependents also deletes what cannot exist without it), --dry-run (print what the
                                  delete would do and write nothing), --format text|json
          model apply <batch.json>
                                Apply a batch all or nothing ({ "operations": [...] } or the bare array, as apply_batch
                                  takes it): id fields take ids, qualified names (@table:billing.notes) or placeholders ($t,
                                  declared with "as"), and missing ids are minted; prints the paths written and the names
                                  with their ids; --dry-run (print the diffs, the diagnostics added and removed and the
                                  impact: referrers, databases reached and per pack the units and files it touches; write
                                  nothing), --format text|json
          model materialize tables --database <id|name> <entity...>
                                Write a designed table per entity with the shape the conventions give it and bind the entity
                                  to it (name a hierarchy whole): --schema <id|name>, --hierarchy one-table|per-concrete|per-type
                                  or <root entity>=<shape> (repeatable), --list-storage table|json or <Entity.attribute>=<storage>
                                  (repeatable), --dry-run (print the plan and write nothing), --format text|json
          model materialize entities --database <id|name> --package <id|name> <table...>
                                Write an entity per table or view, bound to it, and a relation per foreign key between them:
                                  --dry-run, --format text|json
          model materialize attributes --database <id|name> <entity...>
                                Add to each bound entity an attribute per column of its source that nothing in the binding
                                  names, mapped to it: --column <key|name> (repeatable, one entity: those columns), --dry-run,
                                  --format text|json
          model materialize columns --database <id|name> <entity...>
                                Add to each bound entity's table a column per attribute its binding leaves unmapped, shaped
                                  as the projection would make it, mapped to it: --attribute <id|name> (repeatable, one
                                  entity: those attributes), --dry-run, --format text|json
          model calculated --element <id>...
                                The calculated values of the elements given (repeat --element; an attribute id gives one
                                  line per holder), evaluated for them only: --name <name> (repeatable), --format text|json;
                                  exit 1 when a value failed
          model diff <a> [<b>]  Review what differs between two models, each working, a model snapshot id or a folder
                                  (default <b>: working), grouped by package, each changed element with its field changes
                                  and migration facts per database: --format text|json|markdown, --element <id> (one
                                  element's field changes); exit 4 when a side names nothing
          binding drift [<entity>...]
                                What changed in each binding's table since its provenance was recorded (added, renamed,
                                  retyped and removed columns): --database <id|name>, --all (also the bindings in step),
                                  --check (exit 2 when a listed binding drifts), --format text|json
          binding map --database <id|name> <entity...>
                                Map every attribute a binding leaves unmapped to the free column of the same loose name and
                                  record the binding's provenance: --dry-run, --format text|json
          binding resync --database <id|name> <entity...>
                                Bring each binding into step with its table in one batch: rename the attributes that followed
                                  their column (--keep-names keeps every name), retype, map by name, add attributes for added
                                  columns, drop the fields of removed ones: --column <key|name> (repeatable, one entity),
                                  --dry-run, --format text|json
          expression preview <element> [--at <pointer>]
                                One expression in the expression language (a check, a derived value, a guard) of an element or
                                  of the check, guard or attribute that holds it: its text, type, nullability, JavaScript and
                                  PostgreSQL text (or why there is none), reading that element only. --at <pointer> (the site,
                                  /checks/0/condition; needed when the element holds several), --database <id|name> (the binding
                                  an entity's expression lowers through), --lifecycle <id|name> (a named right's condition read
                                  as if that lifecycle used the right), --values <json|file|-> (the row it reads, by member
                                  name: also print its answer under the site's mode), --format text|json
          expression preview --text <text> --on <element> --site check|value|guard|right|<pointer>
                                The same for text that is not saved, at a site of that kind or at the site the pointer names
          snapshot create <name>
                                Take a snapshot of the model (a zip under .maquettiste/model-snapshots/): --description,
                                  --packs (hold the template packs too), --format text|json
          snapshot list         The snapshots, newest first (--format text|json)
          snapshot show <id>    One snapshot's metadata (--format text|json)
          snapshot delete <id>  Delete a snapshot (--format text|json)
          snapshot compare <from> [<to>]
                                What differs: snapshot ids or working (default to: working); --element <id> for one
                                  element's fields, --format text|json
          snapshot restore <id> Preview making the working model the snapshot's; --apply restores it after a safety
                                  snapshot (before-restore-<time>; restore that one to undo), --packs, --format text|json
          snapshot export <id> --out <file>
                                Copy a snapshot's archive out of the model folder
          snapshot export --current --out <file>
                                Write the working model as a snapshot archive without storing a snapshot (--packs adds
                                  the packs); a hosted server imports it as is
          snapshot import <file>
                                Check an exported archive and store it as a new snapshot (--format text|json)
          mcp                   Serve the model to agents over the Model Context Protocol (stdio; see docs/mcp.md)
          mcp --url <server> --key <api key>
                                Pass MCP messages through to a hosted server's /mcp (the key may come from
                                  $MAQUETTISTE_KEY instead)
          pull [--url <server>] [--key <api key>]
                                Replace this repository's model and packs with a hosted server's; generation state stays,
                                  so 'maquettiste pull && maquettiste generate' works in CI. The address may come from
                                  $MAQUETTISTE_URL (else the last pull's server), the key from $MAQUETTISTE_KEY. Local
                                  work it would replace (pack files changed since the last pull; on a first pull, any file
                                  that differs from the server's) is refused unless --force, which keeps it in a safety
                                  snapshot first
          push --packs [--url <server>] [--key <api key>]
                                Send the pack files added, changed or deleted here since the pull back to its server
                                  (editor role); a file changed on the server since the pull stops the push and is named.
                                  The model is never pushed: change it in the browser or through Claude

        Global options:
          --repo <dir>          The repo root (default: nearest ancestor holding .maquettiste/maquettiste.json, else the current directory)
          --cache-dir <dir>     The index and plan cache (default: $MAQUETTISTE_CACHE_DIR, else the user cache folder)
          --jobs <n>            Parallelism (default: processor count)
          --progress auto|plain|json|none
          --verbosity quiet|normal|detailed, --quiet (-q)
          --no-color, --version, --help (-h)

        Exit codes: 0 success, 1 validation or read errors, 2 drift (or a --check preview that would change something), 3 hand-edit conflicts (or a file changed while a write ran), 4 internal or usage error (a refused write too).
        """;

    private readonly CliEnvironment _environment = environment ?? throw new ArgumentNullException(nameof(environment));

    /// <summary>Runs one command.</summary>
    /// <param name="args">The arguments.</param>
    /// <param name="ct">Cancellation (Ctrl+C); a cancelled command exits 4, except <c>generate --watch</c>, which stops with 0.</param>
    /// <returns>The exit code.</returns>
    public async Task<int> RunAsync(IReadOnlyList<string> args, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(args);
        try
        {
            var line = CommandLine.Parse(args);
            if (line.Has("--version"))
            {
                if (line.Positionals.Count > 0)
                    throw new UsageException("--version takes no command.");
                await _environment.Out.WriteLineAsync(VersionLine()).ConfigureAwait(false);
                return Program.ExitCodes.Success;
            }

            if (line.Has("--help") || line.Positionals.Count == 0)
            {
                await (line.Has("--help") ? _environment.Out : _environment.Error).WriteLineAsync(Usage.Replace("\r\n", "\n", StringComparison.Ordinal)).ConfigureAwait(false);
                return line.Has("--help") ? Program.ExitCodes.Success : Program.ExitCodes.Internal;
            }

            var context = Resolve(line);
            var command = line.Positionals[0];
            return command switch
            {
                "init" => await InitCommand.RunAsync(context, ct).ConfigureAwait(false),
                "validate" => await ValidateCommand.RunAsync(context, ct).ConfigureAwait(false),
                "generate" => await GenerateCommand.RunAsync(context, ct).ConfigureAwait(false),
                "migrate" => await MigrateCommand.RunAsync(context, ct).ConfigureAwait(false),
                "migration" => await MigrationCommand.RunAsync(context, ct).ConfigureAwait(false),
                "format" => await FormatCommand.RunAsync(context, ct).ConfigureAwait(false),
                "pack" => await PackNewCommand.RunAsync(context, ct).ConfigureAwait(false),
                "bench" => await BenchCommand.RunAsync(context, ct).ConfigureAwait(false),
                "l10n" => await L10nCommand.RunAsync(context, ct).ConfigureAwait(false),
                "seed" => await SeedCommand.RunAsync(context, ct).ConfigureAwait(false),
                "process" => await ProcessCommand.RunAsync(context, ct).ConfigureAwait(false),
                "model" => await ModelCommand.RunAsync(context, ct).ConfigureAwait(false),
                "binding" => await BindingCommand.RunAsync(context, ct).ConfigureAwait(false),
                "expression" => await ExpressionCommand.RunAsync(context, ct).ConfigureAwait(false),
                "snapshot" => await SnapshotCommand.RunAsync(context, ct).ConfigureAwait(false),
                "mcp" => await McpCommand.RunAsync(context, ct).ConfigureAwait(false),
                "pull" => await PullCommand.RunAsync(context, ct).ConfigureAwait(false),
                "push" => await PushCommand.RunAsync(context, ct).ConfigureAwait(false),
                _ => throw new UsageException($"Unknown command '{command}'. Run 'maquettiste --help'."),
            };
        }
        catch (UsageException e)
        {
            await _environment.Error.WriteLineAsync("maquettiste: " + e.Message).ConfigureAwait(false);
            return Program.ExitCodes.Internal;
        }
        catch (RefusedWriteException e)
        {
            await _environment.Error.WriteLineAsync("maquettiste: " + e.Message).ConfigureAwait(false);
            return Program.ExitCodes.Internal;
        }
        catch (Exception e) when (PermissionError.Find(e) is { } denied)
        {
            await _environment.Error.WriteLineAsync(PermissionError.Message(denied, OperatingSystem.IsLinux())).ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            await _environment.Error.WriteLineAsync("maquettiste: cancelled.").ConfigureAwait(false);
            return Program.ExitCodes.Internal;
        }
#pragma warning disable CA1031 // The CLI turns any unexpected failure into exit code 4 with a message.
        catch (Exception e)
#pragma warning restore CA1031
        {
            await _environment.Error.WriteLineAsync("maquettiste: internal error: " + e.Message).ConfigureAwait(false);
            await _environment.Error.WriteLineAsync(e.ToString()).ConfigureAwait(false);
            return Program.ExitCodes.Internal;
        }
    }

    private GlobalContext Resolve(CommandLine line)
    {
        var verbosity = line.Has("--quiet")
            ? Verbosity.Quiet
            : line.Choice("--verbosity", "normal", "quiet", "normal", "detailed") switch
            {
                "quiet" => Verbosity.Quiet,
                "detailed" => Verbosity.Detailed,
                _ => Verbosity.Normal,
            };
        if (line.Has("--quiet") && line.Value("--verbosity") is { } v && v != "quiet")
            throw new UsageException("--quiet contradicts --verbosity " + v + ".");
        var progressOption = line.Choice("--progress", "auto", "auto", "plain", "json", "none");
        var progress = progressOption switch
        {
            "plain" => ProgressStyle.Plain,
            "json" => ProgressStyle.Json,
            "none" => ProgressStyle.None,
            _ when verbosity == Verbosity.Quiet => ProgressStyle.None,
            _ => _environment.ErrorIsTerminal ? ProgressStyle.Terminal : ProgressStyle.Plain,
        };
        var jobs = line.Int("--jobs", 1);
        return new GlobalContext(_environment, line, verbosity, progress, jobs);
    }

    /// <summary>
    /// The release (<see cref="EngineVersion.Product"/>: the package version the build was given, without its build metadata or the
    /// image's build marker) with the engine's contract version and the model format beside it:
    /// "maquettiste 0.1.0 (engine contract 1.0.0, model format 1)".
    /// </summary>
    /// <returns>The line <c>--version</c> prints.</returns>
    public static string VersionLine() =>
        $"maquettiste {EngineVersion.Product} (engine contract {EngineVersion.Value}, model format {EngineVersion.FormatVersion})";
}
