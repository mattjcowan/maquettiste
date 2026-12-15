using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Xml.Linq;

namespace Maquettiste.Functions;

/// <summary>Where a bucket is and how to sign in to it: the S3 protocol, which most object stores speak.</summary>
/// <param name="Endpoint">The store's address, <c>https://…</c> (or <c>http://</c> on a private network).</param>
/// <param name="Region">The region the requests are signed for (<c>us-east-1</c> when the store does not care).</param>
/// <param name="Bucket">The bucket's name.</param>
/// <param name="Prefix">The folder inside the bucket, empty or ending in <c>/</c>.</param>
/// <param name="AccessKey">The access key id.</param>
/// <param name="SecretKey">The secret key.</param>
/// <param name="PathStyle">Address the bucket as <c>endpoint/bucket/key</c> rather than <c>bucket.endpoint/key</c>.</param>
public sealed record BucketTarget(string Endpoint, string Region, string Bucket, string Prefix, string AccessKey, string SecretKey, bool PathStyle);

/// <summary>An object a bucket listing returned.</summary>
/// <param name="Key">The key.</param>
/// <param name="Size">The size in bytes.</param>
public sealed record BucketObject(string Key, long Size);

/// <summary>A bucket request that failed, with a sentence for people.</summary>
/// <param name="message">What went wrong.</param>
public sealed class BucketException(string message) : Exception(message);

/// <summary>
/// A small client for the S3 protocol on <see cref="HttpClient"/>, signed with AWS Signature Version 4: put, get, list (version 2) and
/// delete an object, and a connection test (put, list and delete a small object). It holds no state beyond its target; every failure is
/// a <see cref="BucketException"/> whose message says why in plain words. The client should have no timeout of its own: an object's
/// body may take as long as it takes, and every other call is given <see cref="CallTimeout"/>. An object is sent in one request, so a
/// backup can be at most 5 GB, the S3 limit for one PUT.
/// </summary>
/// <param name="http">The HTTP client (not disposed here).</param>
/// <param name="target">The bucket.</param>
/// <param name="time">The clock the signatures are dated by.</param>
public sealed class BucketClient(HttpClient http, BucketTarget target, TimeProvider time)
{
    /// <summary>The SHA-256 of no bytes, the payload hash of a request without a body.</summary>
    public const string EmptyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    /// <summary>How long a call without an object body (list, delete, the connection test's small object) may take.</summary>
    public static readonly TimeSpan CallTimeout = TimeSpan.FromMinutes(2);

    /// <summary>Uploads a file as an object.</summary>
    /// <param name="key">The object key.</param>
    /// <param name="file">The file.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>A task.</returns>
    public async Task PutFileAsync(string key, string file, CancellationToken ct)
    {
        string hash;
        await using (var read = File.OpenRead(file))
            hash = Convert.ToHexStringLower(await SHA256.HashDataAsync(read, ct).ConfigureAwait(false));
        await using var body = File.OpenRead(file);
        var content = new StreamContent(body);
        content.Headers.ContentLength = body.Length;
        content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/zip");
        using var response = await SendAsync(HttpMethod.Put, key, [], content, hash, null, ct).ConfigureAwait(false);
    }

    /// <summary>Uploads a few bytes as an object.</summary>
    /// <param name="key">The object key.</param>
    /// <param name="bytes">The bytes.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>A task.</returns>
    public async Task PutBytesAsync(string key, byte[] bytes, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Put, key, [], new ByteArrayContent(bytes), Convert.ToHexStringLower(SHA256.HashData(bytes)),
            CallTimeout, ct).ConfigureAwait(false);
    }

    /// <summary>Downloads an object into a file (created or replaced).</summary>
    /// <param name="key">The object key.</param>
    /// <param name="file">The file.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>A task.</returns>
    public async Task GetFileAsync(string key, string file, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Get, key, [], null, EmptyHash, null, ct).ConfigureAwait(false);
        await using var write = new FileStream(file, FileMode.Create, FileAccess.Write, FileShare.None, 256 * 1024, useAsync: true);
        try
        {
            await response.Content.CopyToAsync(write, ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException)
        {
            throw new BucketException("The download from the bucket broke off: " + ex.Message);
        }
    }

    /// <summary>Every object whose key starts with <paramref name="prefix"/>, in pages of up to 1,000.</summary>
    /// <param name="prefix">The prefix.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The objects.</returns>
    public async Task<IReadOnlyList<BucketObject>> ListAsync(string prefix, CancellationToken ct)
    {
        var found = new List<BucketObject>();
        string? next = null;
        do
        {
            var query = new List<KeyValuePair<string, string>> { new("list-type", "2"), new("prefix", prefix) };
            if (next is not null)
                query.Add(new("continuation-token", next));
            using var response = await SendAsync(HttpMethod.Get, "", query, null, EmptyHash, CallTimeout, ct).ConfigureAwait(false);
            XDocument xml;
            try
            {
                xml = XDocument.Parse(await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false));
            }
            catch (System.Xml.XmlException ex)
            {
                throw new BucketException("The bucket's listing is not valid XML: " + ex.Message);
            }

            foreach (var item in xml.Root!.Elements().Where(e => e.Name.LocalName == "Contents"))
            {
                var key = Child(item, "Key");
                if (key is not null)
                    found.Add(new BucketObject(key, long.TryParse(Child(item, "Size"), NumberStyles.None, CultureInfo.InvariantCulture, out var size) ? size : 0));
            }

            next = string.Equals(Child(xml.Root, "IsTruncated"), "true", StringComparison.OrdinalIgnoreCase) ? Child(xml.Root, "NextContinuationToken") : null;
        }
        while (next is not null);
        return found;
    }

    /// <summary>Deletes an object (a missing one is not an error).</summary>
    /// <param name="key">The object key.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>A task.</returns>
    public async Task DeleteAsync(string key, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Delete, key, [], null, EmptyHash, CallTimeout, ct).ConfigureAwait(false);
    }

    /// <summary>Proves the bucket takes backups: puts a small object under the prefix, lists the prefix, then deletes the object.</summary>
    /// <param name="ct">Cancellation.</param>
    /// <returns>A task.</returns>
    public async Task TestAsync(CancellationToken ct)
    {
        var key = target.Prefix + ".maquettiste-connection-test";
        await PutBytesAsync(key, Encoding.UTF8.GetBytes("Maquettiste checked that it can write here.\n"), ct).ConfigureAwait(false);
        await ListAsync(target.Prefix, ct).ConfigureAwait(false);
        await DeleteAsync(key, ct).ConfigureAwait(false);
    }

    /// <summary>
    /// The <c>Authorization</c> header of a request signed with AWS Signature Version 4 for the <c>s3</c> service: the canonical request
    /// (method, URI-encoded path, sorted and encoded query, sorted lowercase headers, signed header names, payload hash), the string to
    /// sign, and the HMAC-SHA256 chain of date, region, service and <c>aws4_request</c>.
    /// </summary>
    /// <param name="method">The HTTP method.</param>
    /// <param name="path">The path, not yet encoded, starting with <c>/</c>.</param>
    /// <param name="query">The query parameters, not yet encoded.</param>
    /// <param name="headers">The headers to sign (<c>host</c>, <c>x-amz-date</c> and <c>x-amz-content-sha256</c> at least).</param>
    /// <param name="payloadHash">The hex SHA-256 of the body.</param>
    /// <param name="when">The request's time.</param>
    /// <param name="region">The region.</param>
    /// <param name="accessKey">The access key id.</param>
    /// <param name="secretKey">The secret key.</param>
    /// <returns>The header's value.</returns>
    public static string Authorization(string method, string path, IEnumerable<KeyValuePair<string, string>> query, IEnumerable<KeyValuePair<string, string>> headers,
        string payloadHash, DateTimeOffset when, string region, string accessKey, string secretKey)
    {
        ArgumentNullException.ThrowIfNull(method);
        ArgumentNullException.ThrowIfNull(path);
        var date = when.UtcDateTime.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        var stamp = when.UtcDateTime.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var sortedHeaders = headers.Select(h => (Name: h.Key.ToLowerInvariant(), Value: h.Value.Trim()))
            .OrderBy(h => h.Name, StringComparer.Ordinal).ToList();
        var signed = string.Join(';', sortedHeaders.Select(h => h.Name));
        var canonical = new StringBuilder()
            .Append(method).Append('\n')
            .Append(string.Join('/', path.Split('/').Select(s => Encode(s)))).Append('\n')
            .Append(string.Join('&', query.Select(q => (Key: Encode(q.Key), Value: Encode(q.Value)))
                .OrderBy(q => q.Key, StringComparer.Ordinal).ThenBy(q => q.Value, StringComparer.Ordinal).Select(q => q.Key + "=" + q.Value))).Append('\n')
            .Append(string.Concat(sortedHeaders.Select(h => h.Name + ":" + h.Value + "\n"))).Append('\n')
            .Append(signed).Append('\n')
            .Append(payloadHash)
            .ToString();
        var scope = $"{date}/{region}/s3/aws4_request";
        var toSign = $"AWS4-HMAC-SHA256\n{stamp}\n{scope}\n{Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)))}";
        var key = Hmac(Hmac(Hmac(Hmac(Encoding.UTF8.GetBytes("AWS4" + secretKey), date), region), "s3"), "aws4_request");
        var signature = Convert.ToHexStringLower(Hmac(key, toSign));
        return $"AWS4-HMAC-SHA256 Credential={accessKey}/{scope},SignedHeaders={signed},Signature={signature}";
    }

    private async Task<HttpResponseMessage> SendAsync(HttpMethod method, string key, IReadOnlyList<KeyValuePair<string, string>> query, HttpContent? content,
        string payloadHash, TimeSpan? limit, CancellationToken ct)
    {
        if (key.Split('/').Any(s => s is "." or ".."))
            throw new BucketException("An object name in the bucket cannot have . or .. parts.");
        Uri endpoint;
        try
        {
            endpoint = new Uri(target.Endpoint.TrimEnd('/') + "/");
        }
        catch (UriFormatException)
        {
            throw new BucketException("The bucket address is not a web address.");
        }

        var basePath = endpoint.AbsolutePath.TrimEnd('/');
        var path = target.PathStyle
            ? (key.Length == 0 ? $"{basePath}/{target.Bucket}" : $"{basePath}/{target.Bucket}/{key}")
            : $"{basePath}/{key}";
        var host = target.PathStyle ? endpoint.Authority : target.Bucket + "." + endpoint.Authority;
        var url = new StringBuilder().Append(endpoint.Scheme).Append("://").Append(host)
            .Append(string.Join('/', path.Split('/').Select(s => Encode(s))));
        if (query.Count > 0)
            url.Append('?').Append(string.Join('&', query.Select(q => Encode(q.Key) + "=" + Encode(q.Value))));

        var now = time.GetUtcNow();
        var stamp = now.UtcDateTime.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var headers = new List<KeyValuePair<string, string>> { new("host", host), new("x-amz-content-sha256", payloadHash), new("x-amz-date", stamp) };
        using var request = new HttpRequestMessage(method, url.ToString()) { Content = content };
        request.Headers.TryAddWithoutValidation("x-amz-content-sha256", payloadHash);
        request.Headers.TryAddWithoutValidation("x-amz-date", stamp);
        request.Headers.TryAddWithoutValidation("Authorization",
            Authorization(method.Method, path, query, headers, payloadHash, now, target.Region, target.AccessKey, target.SecretKey));

        HttpResponseMessage response;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        if (limit is { } within)
            timeout.CancelAfter(within);
        try
        {
            response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token).ConfigureAwait(false);
        }
        catch (HttpRequestException ex)
        {
            throw new BucketException("The bucket could not be reached: " + ex.Message);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new BucketException("The bucket did not answer in time.");
        }

        if (response.IsSuccessStatusCode)
            return response;
        using (response)
        {
            var text = await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            string? code = null, message = null;
            try
            {
                var root = XDocument.Parse(text).Root;
                code = root is null ? null : Child(root, "Code");
                message = root is null ? null : Child(root, "Message");
            }
            catch (System.Xml.XmlException)
            {
            }

            throw new BucketException(Plain(response.StatusCode, code, message));
        }
    }

    private static string Plain(HttpStatusCode status, string? code, string? message)
    {
        var why = code switch
        {
            "NoSuchBucket" => "The bucket does not exist.",
            "NoSuchKey" => "The backup is not in the bucket.",
            "InvalidAccessKeyId" => "The access key is not known to the store.",
            "SignatureDoesNotMatch" => "The secret key does not match the access key.",
            "AccessDenied" => "The keys are not allowed to do this in the bucket.",
            "AuthorizationHeaderMalformed" => "The store expects another region.",
            "PermanentRedirect" => "The bucket is in another region or needs the other address style.",
            _ => null,
        };
        var number = ((int)status).ToString(CultureInfo.InvariantCulture);
        return why is not null
            ? $"{why} (HTTP {number}{(code is null ? "" : ", " + code)})"
            : $"The bucket answered HTTP {number}{(code is null ? "" : " " + code)}{(message is { Length: > 0 } ? ": " + message : ".")}";
    }

    private static string? Child(XElement element, string name) => element.Elements().FirstOrDefault(e => e.Name.LocalName == name)?.Value;

    private static byte[] Hmac(byte[] key, string data) => HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(data));

    /// <summary>URI-encodes as Signature Version 4 asks: every byte but <c>A-Z a-z 0-9 - _ . ~</c> as <c>%XX</c>, uppercase.</summary>
    private static string Encode(string value)
    {
        var builder = new StringBuilder(value.Length);
        foreach (var b in Encoding.UTF8.GetBytes(value))
        {
            if (b is >= (byte)'A' and <= (byte)'Z' or >= (byte)'a' and <= (byte)'z' or >= (byte)'0' and <= (byte)'9' or (byte)'-' or (byte)'_' or (byte)'.' or (byte)'~')
                builder.Append((char)b);
            else
                builder.Append('%').Append(b.ToString("X2", CultureInfo.InvariantCulture));
        }

        return builder.ToString();
    }
}
