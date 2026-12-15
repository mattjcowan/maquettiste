using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Maquettiste.Engine;

namespace Maquettiste.Cli.Tests;

/// <summary>
/// <c>maquettiste pull</c> and <c>push --packs</c> against a fake hosted server that answers the session, the model download and the pack
/// file requests from a real model folder through the engine, as the editor's functions do.
/// </summary>
public sealed class PullPushTests
{
    private const string Key = "mq_test-key";
    private const string Url = "https://models.example.com/";
    private const string Template = ".maquettiste/templates/ddl/table.scriban";

    [Fact]
    public async Task Pull_into_a_folder_with_no_model_then_generate_writes_the_files()
    {
        await using var server = new FakeHostedServer(CliRepo.Billing());
        using var local = CliRepo.Empty();

        var pulled = await RunAsync(local, server, "pull");

        Assert.True(pulled.ExitCode == 0, pulled.ToString());
        Assert.Contains("Pulled the model from " + Url, pulled.Error, StringComparison.Ordinal);
        Assert.Contains("added", pulled.Error, StringComparison.Ordinal);
        Assert.Equal(server.Repo.Read(Template), local.Read(Template));
        Assert.True(File.Exists(local.PathOf(".maquettiste/.cache/pull.json")));

        var generated = await local.RunAsync("generate");
        Assert.True(generated.ExitCode == 0, generated.ToString());
        Assert.NotEmpty(local.Tree("db"));
    }

    [Fact]
    public async Task Pull_keeps_what_generate_recorded_so_the_generated_files_stay_tracked()
    {
        await using var server = new FakeHostedServer(CliRepo.Billing());
        using var local = CliRepo.Empty();
        Assert.Equal(0, (await RunAsync(local, server, "pull")).ExitCode);
        Assert.Equal(0, (await local.RunAsync("generate")).ExitCode);
        var manifests = local.Tree(".maquettiste/manifest");
        Assert.NotEmpty(manifests);

        var again = await RunAsync(local, server, "pull");

        Assert.True(again.ExitCode == 0, again.ToString());
        Assert.Contains("nothing changed", again.Error, StringComparison.Ordinal);
        Assert.Equal(manifests, local.Tree(".maquettiste/manifest"));
        var check = await local.RunAsync("generate", "--check");
        Assert.True(check.ExitCode == 0, check.ToString());
    }

    [Fact]
    public async Task Push_packs_sends_a_changed_pack_file_and_refuses_one_changed_on_the_server_since_the_pull()
    {
        await using var server = new FakeHostedServer(CliRepo.Billing());
        using var local = CliRepo.Empty();
        Assert.Equal(0, (await RunAsync(local, server, "pull")).ExitCode);

        var model = await RunAsync(local, server, "push");
        Assert.Equal(1, model.ExitCode);
        Assert.Contains("Model changes are not pushed", model.Error, StringComparison.Ordinal);

        local.Write(Template, local.Read(Template) + "\n-- changed here\n");
        var pushed = await RunAsync(local, server, "push", "--packs");
        Assert.True(pushed.ExitCode == 0, pushed.ToString());
        Assert.Equal(local.Read(Template), server.Repo.Read(Template));

        server.Repo.Write(Template, server.Repo.Read(Template) + "\n-- changed on the server\n");
        local.Write(Template, local.Read(Template) + "\n-- changed here again\n");
        var refused = await RunAsync(local, server, "push", "--packs");

        Assert.Equal(1, refused.ExitCode);
        Assert.Contains("templates/ddl/table.scriban", refused.Error, StringComparison.Ordinal);
        Assert.Contains("changed on the server", refused.Error, StringComparison.Ordinal);
        Assert.Contains("-- changed on the server", server.Repo.Read(Template), StringComparison.Ordinal);
        Assert.DoesNotContain("-- changed here again", server.Repo.Read(Template), StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_first_pull_over_a_different_local_model_is_refused_and_with_force_keeps_a_safety_snapshot()
    {
        await using var server = new FakeHostedServer(CliRepo.Billing());
        using var local = CliRepo.Billing();
        local.Write(Template, "-- a local template the server does not have\n");

        var refused = await RunAsync(local, server, "pull");

        Assert.Equal(1, refused.ExitCode);
        Assert.Contains("templates/ddl/table.scriban", refused.Error, StringComparison.Ordinal);
        Assert.Contains("--force", refused.Error, StringComparison.Ordinal);
        Assert.Equal("-- a local template the server does not have\n", local.Read(Template));

        var forced = await RunAsync(local, server, "pull", "--force");

        Assert.True(forced.ExitCode == 0, forced.ToString());
        Assert.Equal(server.Repo.Read(Template), local.Read(Template));
        var safety = Assert.Single(Directory.EnumerateFiles(local.PathOf(".maquettiste/model-snapshots"), "before-pull-*.zip"));
        Assert.Contains(Path.GetFileNameWithoutExtension(safety), forced.Error, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_push_that_stopped_part_way_resends_nothing_and_then_succeeds()
    {
        const string Second = ".maquettiste/templates/classes/entity.scriban";
        await using var server = new FakeHostedServer(CliRepo.Billing());
        using var local = CliRepo.Empty();
        Assert.Equal(0, (await RunAsync(local, server, "pull")).ExitCode);
        local.Write(Template, local.Read(Template) + "\n-- first\n");
        local.Write(Second, local.Read(Second) + "\n-- second\n");
        server.FailWritesAfter = 1;

        var stopped = await RunAsync(local, server, "push", "--packs");
        Assert.Equal(1, stopped.ExitCode);
        Assert.DoesNotContain("   at ", stopped.Error, StringComparison.Ordinal);

        server.FailWritesAfter = int.MaxValue;
        var resumed = await RunAsync(local, server, "push", "--packs");

        Assert.True(resumed.ExitCode == 0, resumed.ToString());
        Assert.Equal(local.Read(Template), server.Repo.Read(Template));
        Assert.Equal(local.Read(Second), server.Repo.Read(Second));
        Assert.All(server.Writes.GroupBy(w => w), g => Assert.Single(g));
    }

    [Fact]
    public async Task A_file_renamed_only_in_case_on_the_server_arrives_under_its_new_name()
    {
        await using var server = new FakeHostedServer(CliRepo.Billing());
        using var local = CliRepo.Empty();
        Assert.Equal(0, (await RunAsync(local, server, "pull")).ExitCode);
        var text = server.Repo.Read(Template);
        File.Move(server.Repo.PathOf(Template), server.Repo.PathOf(".maquettiste/templates/ddl/Table.scriban"));

        var pulled = await RunAsync(local, server, "pull");

        Assert.True(pulled.ExitCode == 0, pulled.ToString());
        var names = Directory.EnumerateFiles(local.PathOf(".maquettiste/templates/ddl")).Select(Path.GetFileName).ToList();
        Assert.Contains("Table.scriban", names);
        Assert.DoesNotContain("table.scriban", names);
        Assert.Equal(text, local.Read(".maquettiste/templates/ddl/Table.scriban"));
    }

    [Fact]
    public async Task A_refused_key_or_a_server_in_local_mode_pulls_nothing()
    {
        using var local = CliRepo.Empty();
        await using (var refusing = new FakeHostedServer(CliRepo.Billing()) { RefuseKey = true })
        {
            var refused = await RunAsync(local, refusing, "pull");
            Assert.Equal(1, refused.ExitCode);
            Assert.Contains("refused the API key", refused.Error, StringComparison.Ordinal);
        }

        await using (var localMode = new FakeHostedServer(CliRepo.Billing()) { Mode = "local" })
        {
            var refused = await RunAsync(local, localMode, "pull");
            Assert.Equal(1, refused.ExitCode);
            Assert.Contains("local mode", refused.Error, StringComparison.Ordinal);
        }

        Assert.False(File.Exists(local.PathOf(".maquettiste/maquettiste.json")));
    }

    /// <summary>Runs the CLI on the local repo with the server's address and key in the environment.</summary>
    private static async Task<CliResult> RunAsync(CliRepo local, FakeHostedServer server, params string[] args)
    {
        var output = new SharedWriter();
        var error = new SharedWriter();
        var environment = new CliEnvironment
        {
            Out = output,
            Error = error,
            CurrentDirectory = local.RepoRoot,
            GetEnvironmentVariable = name => name switch { "MAQUETTISTE_URL" => Url, "MAQUETTISTE_KEY" => Key, _ => null },
            HttpHandler = server,
        };
        var code = await new CliApp(environment).RunAsync([.. args, "--repo", local.RepoRoot, "--cache-dir", local.CacheDirectory], TestContext.Current.CancellationToken);
        return new CliResult(code, output.Text(), error.Text());
    }

    /// <summary>A hosted server for one model folder: the session, the model download and the pack file reads and writes.</summary>
    private sealed class FakeHostedServer : HttpMessageHandler, IAsyncDisposable
    {
        private readonly ModelStore _store;
        private readonly GenerationService _generation;
        private readonly SnapshotLibrary _snapshots;

        public FakeHostedServer(CliRepo repo)
        {
            Repo = repo;
            var options = new EngineOptions { RepoRoot = repo.RepoRoot, CacheDirectory = repo.CacheDirectory };
            _store = new ModelStore(options);
            _generation = new GenerationService(_store, options);
            _snapshots = new SnapshotLibrary(_store);
        }

        public CliRepo Repo { get; }

        public bool RefuseKey { get; init; }

        public string Mode { get; init; } = "hosted";

        /// <summary>How many pack file writes succeed before the server answers 503 to every write.</summary>
        public int FailWritesAfter { get; set; } = int.MaxValue;

        /// <summary>The pack files written, in order.</summary>
        public List<string> Writes { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            if (RefuseKey || request.Headers.Authorization?.ToString() != "Bearer " + Key)
                return Json(HttpStatusCode.Unauthorized, new { title = "Sign in first.", status = 401 });
            var path = request.RequestUri!.AbsolutePath;
            var query = System.Web.HttpUtility.ParseQueryString(request.RequestUri.Query);
            if (request.Method == HttpMethod.Get && path == "/api/session")
                return Json(HttpStatusCode.OK, new { user = new { name = "dana", displayName = "Dana", role = "editor" }, via = "key", mode = Mode });
            if (request.Method == HttpMethod.Get && path == "/api/project/export")
            {
                var zip = new MemoryStream();
                await _snapshots.ExportWorkingAsync(new SnapshotCreateRequest("Pulled model", null, true, "dana"), zip, ct);
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(zip.ToArray()) { Headers = { ContentType = new("application/zip") } } };
            }

            var parts = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
            if (request.Method == HttpMethod.Get && parts is ["api", "packs", var named])
            {
                var document = await _generation.GetPackAsync(named, ct);
                return document is null ? new HttpResponseMessage(HttpStatusCode.NotFound) : Tagged(Json(HttpStatusCode.OK, document), document.Hash);
            }

            if (parts is not ["api", "packs", var pack, "file"] || query["path"] is not { } file)
                return new HttpResponseMessage(HttpStatusCode.NotFound);
            if (request.Method == HttpMethod.Get)
            {
                var read = await _generation.ReadPackFileAsync(pack, file, ct);
                return read is null ? new HttpResponseMessage(HttpStatusCode.NotFound) : Tagged(Json(HttpStatusCode.OK, read), read.Hash);
            }

            if (Writes.Count >= FailWritesAfter)
                return Json(HttpStatusCode.ServiceUnavailable, new { title = "The model is not available right now.", status = 503 });
            var expected = request.Headers.IfMatch.FirstOrDefault()?.Tag.Trim('"');
            PackWriteResult result;
            if (request.Method == HttpMethod.Put)
            {
                var text = JsonNode.Parse(await request.Content!.ReadAsStringAsync(ct))!["text"]!.GetValue<string>();
                result = await _generation.WritePackFileAsync(pack, file, text, expected, ct);
            }
            else
            {
                result = await _generation.DeletePackFileAsync(pack, file, expected!, ct);
            }

            if (result.Outcome == SaveOutcome.Saved)
                Writes.Add(pack + "/" + file);
            return Tagged(Json(result.Outcome == SaveOutcome.Saved ? HttpStatusCode.OK : HttpStatusCode.Conflict, result), result.Hash);
        }

        private static HttpResponseMessage Tagged(HttpResponseMessage response, string? hash)
        {
            if (hash is not null)
                response.Headers.ETag = new("\"" + hash + "\"");
            return response;
        }

        private static HttpResponseMessage Json(HttpStatusCode status, object body) =>
            new(status) { Content = new StringContent(JsonSerializer.Serialize(body, JsonSerializerOptions.Web), Encoding.UTF8, "application/json") };

        public async ValueTask DisposeAsync()
        {
            await _store.DisposeAsync();
            Repo.Dispose();
            Dispose();
        }
    }
}
