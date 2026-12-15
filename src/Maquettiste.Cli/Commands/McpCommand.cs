using Maquettiste.Cli.Mcp;
using Maquettiste.Mcp;
using Maquettiste.Engine;
using Maquettiste.Engine.Json;
using Microsoft.Extensions.Logging.Abstractions;
using ModelContextProtocol.Server;

namespace Maquettiste.Cli.Commands;

/// <summary>
/// <c>maquettiste mcp</c>: serves the repository's model over the Model Context Protocol on stdin and stdout (docs/mcp.md). The
/// server runs in-process over one <see cref="ModelStore"/> and one <see cref="GenerationService"/> for the repository that
/// <c>generate</c> would use (<c>--repo</c>, else the nearest ancestor holding <c>.maquettiste/maquettiste.json</c>) with the same cache
/// folder (<c>--cache-dir</c>, <c>$MAQUETTISTE_CACHE_DIR</c>, else the user cache folder). Stdout carries JSON-RPC messages only;
/// messages for people go to stderr. The command ends with exit code 0 when the client closes stdin (after answering the requests it has read) or on Ctrl+C.
/// With <c>--url &lt;server&gt;</c> and <c>--key</c> (or <c>$MAQUETTISTE_MCP_KEY</c>) it serves no model of its own: it passes every message
/// through to that hosted server's <c>/mcp</c> (<see cref="McpBridge"/>).
/// </summary>
internal static class McpCommand
{

    /// <summary>Runs the command.</summary>
    /// <param name="context">The global context.</param>
    /// <param name="ct">Cancellation (Ctrl+C); stops the server.</param>
    /// <returns>The exit code: 0 when the client disconnected or on Ctrl+C, 1 when there is no model.</returns>
    public static async Task<int> RunAsync(GlobalContext context, CancellationToken ct)
    {
        context.Line.Expect("mcp", 1, "--url", "--key");
        if (context.Line.Value("--url") is { } url)
        {
            var key = context.Line.Value("--key") ?? context.Environment.GetEnvironmentVariable(McpBridge.KeyVariable);
            if (string.IsNullOrWhiteSpace(key))
                throw new UsageException($"mcp --url needs an API key: --key <key>, or the environment variable {McpBridge.KeyVariable}.");
            return await McpBridge.RunAsync(context, url, key.Trim(), context.Environment.HttpHandler, ct).ConfigureAwait(false);
        }

        if (context.Line.Has("--key"))
            throw new UsageException("--key goes with --url <server address>.");
        if (context.Environment.OpenStandardInput is not { } openInput || context.Environment.OpenStandardOutput is not { } openOutput)
            throw new UsageException("mcp needs the process's standard input and output.");
        if (await ProjectGuard.RepoAsync(context).ConfigureAwait(false) is not { } repo)
            return Program.ExitCodes.Invalid;

        var options = context.EngineOptions(repo);
        await RefreshSchemasAsync(context, options, ct).ConfigureAwait(false);
        var store = new ModelStore(options);
        await using (store.ConfigureAwait(false))
        {
            await store.LoadAsync(ct).ConfigureAwait(false);
            // plan's against may name a folder here (the server runs on the user's machine); the library keeps a snapshot baseline
            // loaded for the server's life, and is the server's one library: the snapshot tools and the catalog's use it too.
            var generation = new GenerationService(store, options) { Baselines = new SnapshotLibrary(store), AllowFolderBaselines = true };
            var tools = new ModelTools(store, generation, repo, TextWriter.Synchronized(context.Error),
                Functions.WorkspaceDetection.Detect(repo, context.Environment.GetEnvironmentVariable(WorkspaceInfo.Variable)),
                starters: StarterPacks.Names.ToDictionary(n => n, n => StarterPacks.Files(n, out _), StringComparer.Ordinal));
            var serverOptions = McpServerSetup.CreateOptions(tools, repo);
            context.Info($"maquettiste: serving {repo} over MCP (stdio).");

            // Every request read is answered before the end of stdin stops the server (echo request | maquettiste mcp).
            var stdio = new DrainingStdio(openInput(), openOutput());
            var input = stdio.Input;
            var output = stdio.Output;
            await using (input.ConfigureAwait(false))
            await using (output.ConfigureAwait(false))
            {
                var transport = new StreamServerTransport(input, output, "maquettiste", NullLoggerFactory.Instance);
                await using (transport.ConfigureAwait(false))
                {
                    var server = McpServer.Create(transport, serverOptions, NullLoggerFactory.Instance);
                    await using (server.ConfigureAwait(false))
                    {
                        try
                        {
                            await server.RunAsync(ct).ConfigureAwait(false);
                        }
                        catch (OperationCanceledException) when (ct.IsCancellationRequested)
                        {
                            // Ctrl+C: stop serving.
                        }
                    }
                }
            }
        }

        return Program.ExitCodes.Success;
    }

    /// <summary>
    /// Refreshes <c>.maquettiste/.schema/v1/</c> when it differs from the embedded schemas, as the editor does at its start, and says so on
    /// stderr in one line; a folder that cannot be written is reported and the server starts anyway.
    /// </summary>
    /// <param name="context">The global context.</param>
    /// <param name="options">The engine options.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>A task.</returns>
    private static async Task RefreshSchemasAsync(GlobalContext context, EngineOptions options, CancellationToken ct)
    {
        try
        {
            var before = await SchemaFolder.RefreshAsync(options, ct).ConfigureAwait(false);
            if (!before.IsCurrent)
                context.Info($"maquettiste: refreshed the schema copies in .maquettiste/.schema/v1/: {before.Describe()}.");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            await context.Error.WriteLineAsync($"maquettiste: cannot refresh the schema copies in .maquettiste/.schema/v1/ ({ex.Message}); validate and generate warn MQ1008 until they are refreshed.").ConfigureAwait(false);
        }
    }
}
