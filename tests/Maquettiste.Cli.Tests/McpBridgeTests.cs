using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Maquettiste.Cli.Mcp;

namespace Maquettiste.Cli.Tests;

/// <summary><c>maquettiste mcp --url --key</c>: passes stdio messages through to a hosted server's <c>/mcp</c>, against a fake server.</summary>
public sealed class McpBridgeTests
{
    private const string Key = "mq_test-key";

    [Fact]
    public async Task Messages_pass_through_to_the_server_with_the_key_and_answers_come_back()
    {
        var server = new FakeServer("hosted");
        var input = """
            {"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}
            {"jsonrpc":"2.0","method":"notifications/initialized"}
            {"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}

            """;
        var (code, output, error) = await RunAsync(server, input, "mcp", "--url", "https://models.example.com/");

        Assert.True(code == 0, error);
        var answers = output.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => JsonNode.Parse(l)!).ToList();
        Assert.Equal("fake", answers.Single(a => a["id"]?.GetValue<int>() == 1)["result"]!["serverInfo"]!["name"]!.GetValue<string>());
        Assert.Equal("get_element", answers.Single(a => a["id"]?.GetValue<int>() == 2)["result"]!["tools"]![0]!["name"]!.GetValue<string>());
        Assert.All(server.Posts, p => Assert.Equal("Bearer " + Key, p.Authorization));
        Assert.All(server.Posts, p => Assert.Equal("/mcp", p.Path));
    }

    [Fact]
    public async Task A_tool_call_slower_than_the_startup_check_s_limit_still_gets_its_answer()
    {
        var limit = McpBridge.CheckTimeout;
        McpBridge.CheckTimeout = TimeSpan.FromSeconds(1);
        try
        {
            var server = new FakeServer("hosted") { Delay = TimeSpan.FromSeconds(3) };
            var (code, output, error) = await RunAsync(server, "{\"jsonrpc\":\"2.0\",\"id\":7,\"method\":\"tools/list\",\"params\":{}}\n",
                "mcp", "--url", "https://models.example.com");

            Assert.True(code == 0, error);
            Assert.Contains("get_element", output, StringComparison.Ordinal);
        }
        finally
        {
            McpBridge.CheckTimeout = limit;
        }
    }

    [Fact]
    public async Task A_refused_key_or_a_server_in_local_mode_stops_with_a_clear_message()
    {
        var refused = await RunAsync(new FakeServer("hosted", refuse: true), "", "mcp", "--url", "https://models.example.com");
        Assert.Equal(1, refused.Code);
        Assert.Contains("refused the API key", refused.Error, StringComparison.Ordinal);

        var local = await RunAsync(new FakeServer("local"), "", "mcp", "--url", "https://models.example.com");
        Assert.Equal(1, local.Code);
        Assert.Contains("local mode", local.Error, StringComparison.Ordinal);

        var missing = await RunAsync(new FakeServer("hosted"), "", "mcp", "--url", "https://models.example.com", "--no-key");
        Assert.NotEqual(0, missing.Code);
    }

    private static async Task<(int Code, string Out, string Error)> RunAsync(FakeServer server, string input, params string[] args)
    {
        var useKey = !args.Contains("--no-key");
        var stdout = new MemoryStream();
        var error = new SharedWriter();
        var environment = new CliEnvironment
        {
            Out = new SharedWriter(),
            Error = error,
            CurrentDirectory = Path.GetTempPath(),
            GetEnvironmentVariable = name => name == "MAQUETTISTE_MCP_KEY" && useKey ? Key : null,
            OpenStandardInput = () => new MemoryStream(Encoding.UTF8.GetBytes(input)),
            OpenStandardOutput = () => stdout,
            HttpHandler = server,
        };
        var code = await new CliApp(environment).RunAsync([.. args.Where(a => a != "--no-key")], TestContext.Current.CancellationToken);
        return (code, Encoding.UTF8.GetString(stdout.ToArray()), error.Text());
    }

    /// <summary>Answers <c>GET /api/session</c> and, for <c>POST /mcp</c>, each request with one server-sent event.</summary>
    private sealed class FakeServer(string mode, bool refuse = false) : HttpMessageHandler
    {
        public List<(string Path, string? Authorization)> Posts { get; } = [];

        /// <summary>How long a tool list takes to answer.</summary>
        public TimeSpan Delay { get; init; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (refuse)
                return Json(HttpStatusCode.Unauthorized, """{"title":"The editor token is not valid.","status":401,"code":"bad-token"}""");
            if (request.Method == HttpMethod.Get && request.RequestUri!.AbsolutePath == "/api/session")
                return Json(HttpStatusCode.OK, $$"""{"user":{"name":"dana","displayName":"Dana","role":"editor"},"via":"key","mode":"{{mode}}"}""");
            if (request.Method != HttpMethod.Post)
                return new HttpResponseMessage(HttpStatusCode.MethodNotAllowed);

            lock (Posts)
                Posts.Add((request.RequestUri!.AbsolutePath, request.Headers.Authorization?.ToString()));
            var message = JsonNode.Parse(await request.Content!.ReadAsStringAsync(cancellationToken))!;
            if (message["id"] is null)
                return new HttpResponseMessage(HttpStatusCode.Accepted);
            if (message["method"]!.GetValue<string>() == "tools/list")
                await Task.Delay(Delay, cancellationToken);
            JsonNode result = message["method"]!.GetValue<string>() == "initialize"
                ? JsonNode.Parse("""{"protocolVersion":"2025-06-18","capabilities":{"tools":{}},"serverInfo":{"name":"fake","version":"1"}}""")!
                : JsonNode.Parse("""{"tools":[{"name":"get_element","inputSchema":{"type":"object"}}]}""")!;
            var answer = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = message["id"]!.DeepClone(), ["result"] = result };
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("event: message\ndata: " + answer.ToJsonString() + "\n\n", Encoding.UTF8, "text/event-stream"),
            };
        }

        private static HttpResponseMessage Json(HttpStatusCode status, string body) =>
            new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    }
}
