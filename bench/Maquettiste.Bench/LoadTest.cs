using Stopwatch = System.Diagnostics.Stopwatch;
using System.Net.Http.Headers;
using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Maquettiste.Bench;

/// <summary>
/// <c>Maquettiste.Bench load-test</c>: simulated people against a running hosted server. It signs in as the admin, creates real
/// accounts (viewers and editors) through the API, and for the chosen time has the viewers browse (project, model index, a page of
/// the index, element reads) and the editors read an element and save a small change to it with If-Match, each editor on its own
/// elements. Each editor also holds one realtime connection (the host's SignalR hub, over a web socket). It reports read and save
/// times (p50, p95, max, errors), deletes the accounts it made, and exits 0 when the saves' p95 meets the target, 1 when not. It runs
/// by hand and before a release, never in CI on every push (bench/README.md "Load test").
/// </summary>
public static class LoadTest
{
    /// <summary>The verb.</summary>
    public const string Verb = "load-test";

    /// <summary>The usage line.</summary>
    public const string Usage =
        "usage: Maquettiste.Bench load-test --url <server> --admin-password <password> [--admin-user admin] [--viewers 50] [--editors 10]\n" +
        "                                   [--duration 120] [--target-ms 300] [--no-realtime]\n" +
        "       (the password may also come from MAQUETTISTE_ADMIN_PASSWORD; --duration is in seconds; exit 0 when the saves' p95 is\n" +
        "        within --target-ms, 1 when not, 4 on a usage or setup error)\n";

    private const string Password = "load-test-password-0001";

    private sealed record Options(Uri Url, string AdminUser, string AdminPassword, int Viewers, int Editors, int Seconds, double TargetMs, bool Realtime);

    private sealed class Series
    {
        private readonly ConcurrentBag<double> _times = [];
        private int _errors;
        public void Ok(double ms) => _times.Add(ms);
        public void Fail() => Interlocked.Increment(ref _errors);
        public int Errors => _errors;
        public double[] Sorted()
        {
            var a = _times.ToArray();
            Array.Sort(a);
            return a;
        }
    }

    private sealed class Account(string id, string name, HttpClient http)
    {
        public string Id { get; } = id;
        public string Name { get; } = name;
        public HttpClient Http { get; } = http;
        public CookieContainer? Cookies { get; init; }
    }

    private sealed record Row(string Id, string Kind, string Hash);

    /// <summary>Runs the verb.</summary>
    /// <param name="args">The arguments after the verb.</param>
    /// <param name="output">Where the report goes.</param>
    /// <param name="error">Where progress and errors go.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>0 when the target is met, 1 when not, 4 for a usage or setup error.</returns>
    public static async Task<int> RunAsync(IReadOnlyList<string> args, TextWriter output, TextWriter error, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(args);
        ArgumentNullException.ThrowIfNull(output);
        ArgumentNullException.ThrowIfNull(error);
        if (!TryParse(args, out var o, out var problem))
        {
            await error.WriteAsync(problem + "\n" + Usage).ConfigureAwait(false);
            return 4;
        }

        var created = new List<Account>();
        Account? admin = null;
        try
        {
            admin = await SignInAsync(o.Url, o.AdminUser, o.AdminPassword, ct).ConfigureAwait(false);
            await error.WriteLineAsync("Signed in as " + o.AdminUser + ".").ConfigureAwait(false);
            var tag = DateTime.UtcNow.ToString("HHmmss", CultureInfo.InvariantCulture);
            for (var i = 1; i <= o.Viewers + o.Editors; i++)
            {
                var viewer = i <= o.Viewers;
                var name = string.Create(CultureInfo.InvariantCulture, $"load-{(viewer ? "v" : "e")}{(viewer ? i : i - o.Viewers)}-{tag}");
                created.Add(await CreateAccountAsync(o.Url, admin, name, viewer ? "viewer" : "editor", ct).ConfigureAwait(false));
            }

            await error.WriteLineAsync(string.Create(CultureInfo.InvariantCulture, $"Created {created.Count} accounts.")).ConfigureAwait(false);

            var index = await ReadIndexAsync(created[0].Http, ct).ConfigureAwait(false);
            var editable = index.Where(r => r.Kind == "entity").ToList();
            if (editable.Count < o.Editors)
                editable = index.Where(r => r.Kind != "package").ToList();
            if (editable.Count < o.Editors || index.Count == 0)
            {
                await error.WriteLineAsync("The server's model is too small for " + o.Editors.ToString(CultureInfo.InvariantCulture) + " editors; load a model first.").ConfigureAwait(false);
                return 4;
            }

            var reads = new Series();
            var saves = new Series();
            var browse = new Series();
            var realtime = new int[2];
            await error.WriteLineAsync(string.Create(CultureInfo.InvariantCulture, $"Model: {index.Count} elements. Running {o.Viewers} viewers and {o.Editors} editors for {o.Seconds} s.")).ConfigureAwait(false);
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(ct);
            stop.CancelAfter(TimeSpan.FromSeconds(o.Seconds));
            var tasks = new List<Task>();
            for (var i = 0; i < o.Viewers; i++)
            {
                var a = created[i];
                var seed = i;
                tasks.Add(Task.Run(() => ViewerAsync(a, index, browse, reads, seed, stop.Token), CancellationToken.None));
            }

            for (var i = 0; i < o.Editors; i++)
            {
                var a = created[o.Viewers + i];
                var mine = editable.Where((_, n) => n % o.Editors == i).Take(40).ToList();
                var seed = 1000 + i;
                tasks.Add(Task.Run(() => EditorAsync(a, mine, reads, saves, seed, stop.Token), CancellationToken.None));
                if (o.Realtime)
                    tasks.Add(Task.Run(() => RealtimeAsync(o.Url, a, realtime, stop.Token), CancellationToken.None));
            }

            var timer = Stopwatch.StartNew();
            await Task.WhenAll(tasks).ConfigureAwait(false);
            timer.Stop();

            var s = saves.Sorted();
            var p95 = Percentile(s, 95);
            var met = s.Length > 0 && p95 <= o.TargetMs && saves.Errors == 0;
            await output.WriteAsync(Report(o, index.Count, timer.Elapsed.TotalSeconds, browse, reads, saves, realtime, p95, met)).ConfigureAwait(false);
            return met ? 0 : 1;
        }
        catch (OperationCanceledException)
        {
            await error.WriteLineAsync("Cancelled.").ConfigureAwait(false);
            return 4;
        }
        catch (Exception e) when (e is HttpRequestException or InvalidOperationException or JsonException or IOException)
        {
            await error.WriteLineAsync("load-test: " + e.Message).ConfigureAwait(false);
            return 4;
        }
        finally
        {
            if (admin is not null)
            {
                foreach (var a in created)
                {
                    try
                    {
                        using var r = await admin.Http.DeleteAsync(new Uri(o.Url, "/api/users/" + a.Id), CancellationToken.None).ConfigureAwait(false);
                    }
                    catch (HttpRequestException)
                    {
                        // best effort: the accounts are named load-* and an admin can delete them in Settings > Users
                    }
                }
            }
        }
    }

    private static bool TryParse(IReadOnlyList<string> args, out Options options, out string error)
    {
        options = new Options(new Uri("http://localhost:8080"), "admin", "", 50, 10, 120, 300, true);
        error = "";
        string? url = null;
        string? user = null;
        var password = Environment.GetEnvironmentVariable("MAQUETTISTE_ADMIN_PASSWORD") ?? "";
        int viewers = 50, editors = 10, seconds = 120;
        double target = 300;
        var realtime = true;
        for (var i = 0; i < args.Count; i++)
        {
            string Next()
            {
                if (i + 1 >= args.Count)
                    throw new ArgumentException(args[i] + " needs a value.");
                return args[++i];
            }

            try
            {
                switch (args[i])
                {
                    case "--url": url = Next(); break;
                    case "--admin-user": user = Next(); break;
                    case "--admin-password": password = Next(); break;
                    case "--viewers": viewers = int.Parse(Next(), CultureInfo.InvariantCulture); break;
                    case "--editors": editors = int.Parse(Next(), CultureInfo.InvariantCulture); break;
                    case "--duration": seconds = int.Parse(Next(), CultureInfo.InvariantCulture); break;
                    case "--target-ms": target = double.Parse(Next(), CultureInfo.InvariantCulture); break;
                    case "--no-realtime": realtime = false; break;
                    default: error = "Unknown option " + args[i] + "."; return false;
                }
            }
            catch (Exception e) when (e is ArgumentException or FormatException or OverflowException)
            {
                error = e.Message;
                return false;
            }
        }

        if (url is null || !Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
        {
            error = "--url must be the server's address, such as http://localhost:8080.";
            return false;
        }

        if (password.Length == 0)
        {
            error = "The admin password is missing (--admin-password or MAQUETTISTE_ADMIN_PASSWORD).";
            return false;
        }

        if (viewers < 0 || editors < 1 || seconds < 1 || target <= 0)
        {
            error = "Counts and times must be positive (viewers may be 0).";
            return false;
        }

        options = new Options(uri, user ?? "admin", password, viewers, editors, seconds, target, realtime);
        return true;
    }

    private static HttpClient NewClient(Uri url, CookieContainer cookies)
    {
        var handler = new HttpClientHandler { CookieContainer = cookies, UseCookies = true, AllowAutoRedirect = false };
        return new HttpClient(handler) { BaseAddress = url, Timeout = TimeSpan.FromSeconds(60) };
    }

    private static async Task<Account> SignInAsync(Uri url, string user, string password, CancellationToken ct)
    {
        var cookies = new CookieContainer();
        var http = NewClient(url, cookies);
        for (var attempt = 0; ; attempt++)
        {
            using var r = await http.PostAsJsonAsync(new Uri("/api/session", UriKind.Relative), new { username = user, password }, ct).ConfigureAwait(false);
            if (r.StatusCode == HttpStatusCode.TooManyRequests && attempt < 8)
            {
                await Task.Delay(TimeSpan.FromSeconds(2 + attempt), ct).ConfigureAwait(false);
                continue;
            }

            if (!r.IsSuccessStatusCode)
            {
                var text = await r.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
                throw new InvalidOperationException(string.Create(CultureInfo.InvariantCulture, $"Sign-in of {user} failed: {(int)r.StatusCode} {text}"));
            }

            return new Account("", user, http) { Cookies = cookies };
        }
    }

    private static async Task<Account> CreateAccountAsync(Uri url, Account admin, string name, string role, CancellationToken ct)
    {
        using var r = await admin.Http.PostAsJsonAsync(new Uri("/api/users", UriKind.Relative), new { username = name, displayName = name, role, credential = "password" }, ct).ConfigureAwait(false);
        var text = await r.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        if (!r.IsSuccessStatusCode)
            throw new InvalidOperationException(string.Create(CultureInfo.InvariantCulture, $"Creating {name} failed: {(int)r.StatusCode} {text}"));
        var body = JsonNode.Parse(text)!;
        var id = (string)body["user"]!["id"]!;
        var temporary = (string)body["password"]!;
        var account = await SignInAsync(url, name, temporary, ct).ConfigureAwait(false);
        using var change = await account.Http.PostAsJsonAsync(new Uri("/api/account/password", UriKind.Relative), new { current = temporary, next = Password }, ct).ConfigureAwait(false);
        if (!change.IsSuccessStatusCode)
            throw new InvalidOperationException(string.Create(CultureInfo.InvariantCulture, $"Changing the password of {name} failed: {(int)change.StatusCode}"));
        return new Account(id, name, account.Http) { Cookies = account.Cookies };
    }

    private static async Task<List<Row>> ReadIndexAsync(HttpClient http, CancellationToken ct)
    {
        using var r = await http.GetAsync(new Uri("/api/model/index", UriKind.Relative), ct).ConfigureAwait(false);
        r.EnsureSuccessStatusCode();
        var rows = JsonNode.Parse(await r.Content.ReadAsStringAsync(ct).ConfigureAwait(false))!.AsArray();
        return [.. rows.Select(n => new Row((string)n!["id"]!, (string)n["kind"]!, (string)n["hash"]!))];
    }

    private static async Task TimedAsync(HttpClient http, string path, Series series, CancellationToken ct, EntityTagHeaderValue? ifNoneMatch = null)
    {
        var timer = Stopwatch.StartNew();
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, path);
            if (ifNoneMatch is not null)
                request.Headers.IfNoneMatch.Add(ifNoneMatch);
            using var r = await http.SendAsync(request, HttpCompletionOption.ResponseContentRead, ct).ConfigureAwait(false);
            timer.Stop();
            if (r.IsSuccessStatusCode || r.StatusCode == HttpStatusCode.NotModified)
                series.Ok(timer.Elapsed.TotalMilliseconds);
            else
                series.Fail();
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            series.Fail();
        }
    }

    private static async Task ViewerAsync(Account who, List<Row> index, Series browse, Series reads, int seed, CancellationToken ct)
    {
        var random = new Random(seed);
        try
        {
            await Task.Delay(random.Next(0, 3000), ct).ConfigureAwait(false);
            await TimedAsync(who.Http, "/api/project", browse, ct).ConfigureAwait(false);
            await TimedAsync(who.Http, "/api/model/index", browse, ct).ConfigureAwait(false);
            await TimedAsync(who.Http, "/api/model/index?limit=100", browse, ct).ConfigureAwait(false);
            while (!ct.IsCancellationRequested)
            {
                var row = index[random.Next(index.Count)];
                await TimedAsync(who.Http, "/api/model/elements/" + row.Id, reads, ct).ConfigureAwait(false);
                if (random.Next(20) == 0)
                    await TimedAsync(who.Http, "/api/model/index?limit=100", browse, ct).ConfigureAwait(false);
                await Task.Delay(random.Next(300, 1500), ct).ConfigureAwait(false);
            }
        }
        catch (OperationCanceledException)
        {
            // the run is over
        }
    }

    private static async Task EditorAsync(Account who, List<Row> mine, Series reads, Series saves, int seed, CancellationToken ct)
    {
        var random = new Random(seed);
        try
        {
            await Task.Delay(random.Next(0, 3000), ct).ConfigureAwait(false);
            while (!ct.IsCancellationRequested)
            {
                var row = mine[random.Next(mine.Count)];
                var path = "/api/model/elements/" + row.Id;
                var timer = Stopwatch.StartNew();
                using var get = await who.Http.GetAsync(path, ct).ConfigureAwait(false);
                timer.Stop();
                if (!get.IsSuccessStatusCode || get.Headers.ETag is not { } etag)
                {
                    reads.Fail();
                    await Task.Delay(1000, ct).ConfigureAwait(false);
                    continue;
                }

                reads.Ok(timer.Elapsed.TotalMilliseconds);
                var node = JsonNode.Parse(await get.Content.ReadAsStringAsync(ct).ConfigureAwait(false))!;
                var document = node["json"]!.DeepClone().AsObject();
                // A small change that no rule refuses: a trailing note on the description (or the display name) goes on and off.
                var field = document["description"] is JsonValue d && d.TryGetValue<string>(out _) ? "description" : "displayName";
                if (document[field] is not JsonValue v || !v.TryGetValue<string>(out var textValue))
                {
                    await Task.Delay(100, ct).ConfigureAwait(false);
                    continue;
                }

                document[field] = textValue.EndsWith(" (load test)", StringComparison.Ordinal) ? textValue[..^" (load test)".Length] : textValue + " (load test)";

                using var request = new HttpRequestMessage(HttpMethod.Put, path)
                {
                    Content = new StringContent(document.ToJsonString(), Encoding.UTF8, "application/json"),
                };
                request.Headers.IfMatch.Add(etag);
                timer.Restart();
                try
                {
                    using var put = await who.Http.SendAsync(request, ct).ConfigureAwait(false);
                    timer.Stop();
                    if (put.IsSuccessStatusCode)
                        saves.Ok(timer.Elapsed.TotalMilliseconds);
                    else
                        saves.Fail();
                }
                catch (Exception e) when (e is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
                {
                    saves.Fail();
                }

                await Task.Delay(random.Next(500, 1500), ct).ConfigureAwait(false);
            }
        }
        catch (OperationCanceledException)
        {
            // the run is over
        }
    }

    // One realtime connection, as the editor opens it: the SignalR hub's negotiate, a web socket, the JSON protocol handshake; then it
    // reads until the run ends and counts the messages it was sent. realtime[0] counts connections that opened, realtime[1] messages.
    private static async Task RealtimeAsync(Uri url, Account who, int[] counters, CancellationToken ct)
    {
        try
        {
            using var ask = new HttpRequestMessage(HttpMethod.Post, "/_host/realtime/negotiate?negotiateVersion=1");
            ask.Headers.Add("X-Requested-With", "XMLHttpRequest");
            using var negotiate = await who.Http.SendAsync(ask, ct).ConfigureAwait(false);
            if (!negotiate.IsSuccessStatusCode)
                return;
            var info = JsonNode.Parse(await negotiate.Content.ReadAsStringAsync(ct).ConfigureAwait(false))!;
            var token = (string?)info["connectionToken"] ?? (string?)info["connectionId"];
            if (token is null)
                return;
            using var socket = new ClientWebSocket();
            socket.Options.Cookies = who.Cookies;
            socket.Options.SetRequestHeader("X-Requested-With", "XMLHttpRequest");
            var ws = new UriBuilder(url) { Scheme = url.Scheme == "https" ? "wss" : "ws", Path = "/_host/realtime", Query = "id=" + Uri.EscapeDataString(token) }.Uri;
            await socket.ConnectAsync(ws, ct).ConfigureAwait(false);
            await socket.SendAsync(Encoding.UTF8.GetBytes("{\"protocol\":\"json\",\"version\":1}\u001e"), WebSocketMessageType.Text, true, ct).ConfigureAwait(false);
            Interlocked.Increment(ref counters[0]);
            var buffer = new byte[16 * 1024];
            while (!ct.IsCancellationRequested && socket.State == WebSocketState.Open)
            {
                var got = await socket.ReceiveAsync(buffer, ct).ConfigureAwait(false);
                if (got.MessageType == WebSocketMessageType.Close)
                    break;
                Interlocked.Increment(ref counters[1]);
            }
        }
        catch (Exception e) when (e is OperationCanceledException or HttpRequestException or WebSocketException or JsonException)
        {
            // the run is over, or the server has no realtime endpoint; the report says how many connections opened
        }
    }

    private static double Percentile(double[] sorted, double p)
    {
        if (sorted.Length == 0)
            return 0;
        var rank = (int)Math.Ceiling(p / 100 * sorted.Length) - 1;
        return sorted[Math.Clamp(rank, 0, sorted.Length - 1)];
    }

    private static string Line(string name, Series s)
    {
        var a = s.Sorted();
        return string.Create(CultureInfo.InvariantCulture, $"{name,-22}{a.Length,8}{Percentile(a, 50),9:F0}{Percentile(a, 95),9:F0}{(a.Length == 0 ? 0 : a[^1]),9:F0}{s.Errors,8}\n");
    }

    private static string Report(Options o, int elements, double seconds, Series browse, Series reads, Series saves, int[] realtime, double savesP95, bool met)
    {
        var sb = new StringBuilder();
        sb.Append(CultureInfo.InvariantCulture, $"Load test of {o.Url}: {o.Viewers} viewers, {o.Editors} editors, {seconds:F0} s, model of {elements} elements.\n");
        sb.Append(CultureInfo.InvariantCulture, $"{"",-22}{"count",8}{"p50 ms",9}{"p95 ms",9}{"max ms",9}{"errors",8}\n");
        sb.Append(Line("Page loads (viewers)", browse));
        sb.Append(Line("Element reads", reads));
        sb.Append(Line("Saves (editors)", saves));
        sb.Append(o.Realtime
            ? string.Create(CultureInfo.InvariantCulture, $"Realtime connections opened: {realtime[0]} of {o.Editors}; messages received: {realtime[1]}.\n")
            : "Realtime connections: left out (--no-realtime).\n");
        sb.Append(CultureInfo.InvariantCulture, $"Target: saves p95 within {o.TargetMs:F0} ms, no save errors. Saves p95 {savesP95:F0} ms: {(met ? "MET" : "NOT MET")}.\n");
        return sb.ToString();
    }
}
