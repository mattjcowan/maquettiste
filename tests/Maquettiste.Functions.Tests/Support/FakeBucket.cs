using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Security;
using System.Text;

namespace Maquettiste.Functions.Tests.Support;

/// <summary>
/// An S3-compatible store in memory, addressed path-style (<c>http://bucket.test/&lt;bucket&gt;/&lt;key&gt;</c>): PUT, GET and DELETE an
/// object and list objects (version 2). Each request's Signature Version 4 is checked against the store's own keys, so a wrong secret is
/// refused as a real store refuses it (403 <c>SignatureDoesNotMatch</c>).
/// </summary>
internal sealed class FakeBucket : HttpMessageHandler, IHttpClientFactory
{
    public const string Endpoint = "http://bucket.test";
    public const string Name = "backups";
    public const string AccessKey = "TESTACCESSKEY";
    public const string SecretKey = "test-secret-key-0123456789";

    /// <summary>The objects by key.</summary>
    public ConcurrentDictionary<string, byte[]> Objects { get; } = new(StringComparer.Ordinal);

    /// <summary>Every request seen: method and path with query.</summary>
    public ConcurrentQueue<string> Requests { get; } = new();

    public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri!;
        Requests.Enqueue(request.Method + " " + uri.PathAndQuery);
        var path = Uri.UnescapeDataString(uri.AbsolutePath);
        var query = uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.Split('=', 2)).Select(p => new KeyValuePair<string, string>(Uri.UnescapeDataString(p[0]), Uri.UnescapeDataString(p.Length > 1 ? p[1] : "")))
            .ToList();
        var hash = request.Headers.GetValues("x-amz-content-sha256").Single();
        var stamp = request.Headers.GetValues("x-amz-date").Single();
        var when = DateTimeOffset.ParseExact(stamp, "yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal);
        var expected = BucketClient.Authorization(request.Method.Method, path, query,
            [new("host", uri.Authority), new("x-amz-content-sha256", hash), new("x-amz-date", stamp)], hash, when, "us-east-1", AccessKey, SecretKey);
        if (!request.Headers.TryGetValues("Authorization", out var given) || given.Single() != expected)
            return Error(HttpStatusCode.Forbidden, "SignatureDoesNotMatch", "The request signature we calculated does not match the signature you provided.");

        var prefix = "/" + Name;
        if (!path.StartsWith(prefix, StringComparison.Ordinal))
            return Error(HttpStatusCode.NotFound, "NoSuchBucket", "The specified bucket does not exist.");
        var key = path.Length > prefix.Length ? path[(prefix.Length + 1)..] : "";
        if (request.Method == HttpMethod.Get && key.Length == 0)
        {
            var start = query.FirstOrDefault(q => q.Key == "prefix").Value ?? "";
            var xml = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?><ListBucketResult xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\">");
            foreach (var (k, v) in Objects.Where(o => o.Key.StartsWith(start, StringComparison.Ordinal)).OrderBy(o => o.Key, StringComparer.Ordinal))
                xml.Append(CultureInfo.InvariantCulture, $"<Contents><Key>{SecurityElement.Escape(k)}</Key><Size>{v.Length}</Size></Contents>");
            xml.Append("<IsTruncated>false</IsTruncated></ListBucketResult>");
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(xml.ToString(), Encoding.UTF8, "application/xml") };
        }

        if (request.Method == HttpMethod.Put)
        {
            Objects[key] = await request.Content!.ReadAsByteArrayAsync(cancellationToken);
            return new HttpResponseMessage(HttpStatusCode.OK);
        }

        if (request.Method == HttpMethod.Get)
        {
            return Objects.TryGetValue(key, out var bytes)
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) }
                : Error(HttpStatusCode.NotFound, "NoSuchKey", "The specified key does not exist.");
        }

        if (request.Method == HttpMethod.Delete)
        {
            Objects.TryRemove(key, out _);
            return new HttpResponseMessage(HttpStatusCode.NoContent);
        }

        return Error(HttpStatusCode.MethodNotAllowed, "MethodNotAllowed", "Not here.");
    }

    private static HttpResponseMessage Error(HttpStatusCode status, string code, string message) => new(status)
    {
        Content = new StringContent($"<?xml version=\"1.0\" encoding=\"UTF-8\"?><Error><Code>{code}</Code><Message>{message}</Message></Error>", Encoding.UTF8,
            "application/xml"),
    };
}
