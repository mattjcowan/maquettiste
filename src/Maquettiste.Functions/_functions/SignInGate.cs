using Maquettiste.Engine;
using System.Net;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Microsoft.Net.Http.Headers;
using StaticSiteHost.Functions;

namespace Maquettiste.Functions;

/// <summary>
/// The one middleware (phase2-design.md section 3.3): identifies the caller, refuses cross-site forgery, lets the anonymous paths
/// through, answers everyone else with 401 or the sign-in page, and turns an unexpected failure under <c>/api/</c> into a 500 problem.
/// In hosted mode it also renders the account pages (<see cref="AccountPages"/>), keeps an account that must change its password on
/// that page (403 <c>password-change-required</c> for the API), and names the account for the request (<see cref="SaveAuthors"/>).
/// </summary>
public static class SignInGate
{
    private const string PageSecurityPolicy = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'";

    /// <summary>The project icon, read by the sign-in page and the browser tab before anyone signs in.</summary>
    private const string IconPath = "/api/project/branding/icon";

    /// <summary>Runs on every request to the site except <c>/_host/*</c> and <c>/healthz</c>, which the host answers first.</summary>
    /// <param name="context">The request.</param>
    /// <param name="next">The rest of the site: handlers, then files.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="store">The model store, for the sign-in page's branding.</param>
    /// <param name="logger">The functions' logger.</param>
    /// <returns>A task.</returns>
    [Middleware(Order = 0)]
    public static async Task Run(HttpContext context, Func<Task> next, EditorAuth auth, ModelStore store, ILogger logger)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(next);
        ArgumentNullException.ThrowIfNull(auth);
        // On the host, a middleware's RequestServices is not the site's container: the pages this gate writes find the site's
        // services through the request's items instead (EditorAuth.Of, StoreOf).
        context.Items[EditorAuth.ItemKey] = auth;
        context.Items[StoreItemKey] = store;
        var request = context.Request;
        var path = request.Path;
        if (path.StartsWithSegments("/_host", StringComparison.OrdinalIgnoreCase) || path.Equals("/healthz", StringComparison.OrdinalIgnoreCase))
        {
            await next().ConfigureAwait(false);
            return;
        }

        // /mcp (the MCP tools for Claude Desktop) answers like the API: problems, never the sign-in or change-password pages.
        var api = path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase) || path.Equals(McpEndpoints.Path, StringComparison.OrdinalIgnoreCase);
        var method = request.Method;
        var hosted = auth.IsHosted(context);
        if (hosted && !auth.Accounts.Available && !(HttpMethods.IsGet(method) && path.Equals("/api/health", StringComparison.OrdinalIgnoreCase)))
        {
            // The layout is chosen when the functions load; a mode changed since then needs a restart.
            await Write(context, Api.Problem("model-unavailable", "The server was started in local mode; restart it to use hosted mode.",
                StatusCodes.Status503ServiceUnavailable)).ConfigureAwait(false);
            return;
        }

        // 1. Identify.
        var wrongBearer = auth.HasWrongBearer(context);
        var user = wrongBearer ? null : auth.Identify(context);

        // 2. Forgery checks: a foreign Origin, and a POST or PUT under /api/ that is not JSON (the sign-in form excepted).
        if (HttpMethods.IsPost(method) || HttpMethods.IsPut(method) || HttpMethods.IsPatch(method) || HttpMethods.IsDelete(method))
        {
            if (request.Headers.Origin is { Count: > 0 } origin && !SameOrigin(origin.ToString(), request))
            {
                await Write(context, Api.Problem("forbidden-origin", "Requests from another site are refused.", StatusCodes.Status403Forbidden)).ConfigureAwait(false);
                return;
            }

            var signInForm = HttpMethods.IsPost(method) && FormPaths.Contains(path.Value ?? "", StringComparer.OrdinalIgnoreCase) && IsForm(request.ContentType);
            if (api && (HttpMethods.IsPost(method) || HttpMethods.IsPut(method)) && !IsJson(request.ContentType) && !signInForm && !SnapshotEndpoints.IsZipImport(request))
            {
                await Write(context, Api.Problem("unsupported-media-type", "Send the body as application/json.", StatusCodes.Status415UnsupportedMediaType))
                    .ConfigureAwait(false);
                return;
            }
        }

        // 3. Anonymous paths go on without a user; a wrong bearer token is refused everywhere else.
        var anonymous = (HttpMethods.IsGet(method) && path.Equals("/api/health", StringComparison.OrdinalIgnoreCase))
            || ((HttpMethods.IsGet(method) || HttpMethods.IsPost(method)) && path.Equals("/api/session", StringComparison.OrdinalIgnoreCase))
            || ((HttpMethods.IsGet(method) || HttpMethods.IsHead(method)) && path.Equals(IconPath, StringComparison.OrdinalIgnoreCase))
            || (HttpMethods.IsPost(method) && (path.Equals("/api/signup", StringComparison.OrdinalIgnoreCase) || path.Equals("/api/invite", StringComparison.OrdinalIgnoreCase)));
        var page = HttpMethods.IsGet(method) || HttpMethods.IsHead(method);

        // Hosted pages anyone may open: a sign-up request and a one-time link.
        if (hosted && page && !wrongBearer && await AnonymousPageAsync(context, path).ConfigureAwait(false))
            return;
        if (wrongBearer && !anonymous)
        {
            await Write(context, Api.Problem("bad-token", "The editor token is not valid.", StatusCodes.Status401Unauthorized)).ConfigureAwait(false);
            return;
        }

        // 4. Unauthenticated.
        if (user is null && !anonymous)
        {
            if (!api && (HttpMethods.IsGet(method) || HttpMethods.IsHead(method)))
            {
                await WriteSignInPage(context, StatusCodes.Status200OK, null).ConfigureAwait(false);
                return;
            }

            // A form from one of the server's pages (the change-password page after the session expired): back to that page, which
            // shows sign-in with the reason, instead of a JSON answer at an API address.
            if (HttpMethods.IsPost(method) && IsForm(request.ContentType) && FormPaths.Contains(path.Value ?? "", StringComparer.OrdinalIgnoreCase))
            {
                var back = path.Equals("/api/account/password", StringComparison.OrdinalIgnoreCase) ? AccountPages.PasswordPath : "/";
                await Write(context, new SessionEndpoints.SeeOther(AccountPages.WithError(back, "signed-out"))).ConfigureAwait(false);
                return;
            }

            await Write(context, Api.Problem("unauthenticated", "Sign in to use the editor.", StatusCodes.Status401Unauthorized)).ConfigureAwait(false);
            return;
        }

        // 5. Admit.
        if (user is not null)
            context.User = user.ToPrincipal();
        if (hosted && user is not null)
        {
            // An account with a temporary password reaches only the change-password page, its POST, the session and sign-out.
            var passwordPage = page && path.Equals(AccountPages.PasswordPath, StringComparison.OrdinalIgnoreCase);
            if (user.MustChangePassword && !anonymous && !passwordPage && !AllowedBeforePasswordChange(method, path))
            {
                if (api)
                {
                    await Write(context, Api.Problem("password-change-required", "Change your password first.", StatusCodes.Status403Forbidden))
                        .ConfigureAwait(false);
                }
                else
                {
                    await AccountPages.ChangePassword(context, StatusCodes.Status200OK, null, forced: true).ConfigureAwait(false);
                }

                return;
            }

            if (passwordPage)
            {
                await AccountPages.ChangePassword(context, StatusCodes.Status200OK, null, user.MustChangePassword).ConfigureAwait(false);
                return;
            }

            SaveAuthors.Current.Value = user.DisplayName;
        }

        // A model read "as of" a snapshot (?snapshot=<id>) is answered by the reads that take it only; a write is refused.
        if (api && SnapshotEndpoints.Refusal(request) is { } asOf)
        {
            await Write(context, asOf).ConfigureAwait(false);
            return;
        }

        try
        {
            await next().ConfigureAwait(false);
        }
        catch (Exception ex) when (api && !context.Response.HasStarted && !context.RequestAborted.IsCancellationRequested)
        {
            var unavailable = ex is IOException or UnauthorizedAccessException;
            logger.LogError(ex, "maquettiste: {Method} {Path} failed ({TraceId})", method, path.Value, context.TraceIdentifier);
            context.Response.Clear();
            await Write(context, unavailable
                ? Api.Problem("model-unavailable", "The model folder cannot be read.", StatusCodes.Status503ServiceUnavailable, ex.Message, context.TraceIdentifier)
                : Api.Problem("internal", "The editor failed to answer this request.", StatusCodes.Status500InternalServerError, null, context.TraceIdentifier))
                .ConfigureAwait(false);
        }
    }

    /// <summary>
    /// Writes the self-contained sign-in page: in local mode one token field posting to <c>/api/session</c>; in hosted mode the user name
    /// and password page (<see cref="AccountPages.SignIn"/>).
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="status">The status code.</param>
    /// <param name="error">A message to show, or <see langword="null"/>.</param>
    /// <returns>A task.</returns>
    public static async Task WriteSignInPage(HttpContext context, int status, string? error)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (EditorAuth.Of(context) is { } auth && auth.IsHosted(context))
        {
            await AccountPages.SignIn(context, status, error).ConfigureAwait(false);
            return;
        }

        var returnUrl = ReturnUrlOf(context);
        error ??= AccountPages.ErrorOf(context);
        var message = error is null ? "" : $"<p class=\"error\">{WebUtility.HtmlEncode(error)}</p>";
        await WritePage(context, status, "Sign in to Maquettiste", "/api/session", $$"""
            <h1>Sign in to Maquettiste</h1>
            <p>This editor has an editor token set (MAQUETTISTE_EDITOR_TOKEN). Enter it to sign in.</p>
            {{message}}
            <label for="token">Editor token</label>
            <input id="token" name="token" type="password" autocomplete="current-password" required autofocus>
            <input name="returnUrl" type="hidden" value="{{WebUtility.HtmlEncode(returnUrl)}}">
            <button type="submit">Sign in</button>
            """).ConfigureAwait(false);
    }

    /// <summary>
    /// Where a sign-in from this request returns to: the page asked for without a failed sign-in's <c>?error=</c>, or <c>/</c> for an API
    /// request.
    /// </summary>
    /// <param name="context">The request.</param>
    /// <returns>A local path.</returns>
    public static string ReturnUrlOf(HttpContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        var request = context.Request;
        if (request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase))
            return "/";
        if (!request.Query.ContainsKey(AccountPages.ErrorParameter))
            return request.Path + request.QueryString;
        var kept = request.Query.Where(p => !string.Equals(p.Key, AccountPages.ErrorParameter, StringComparison.OrdinalIgnoreCase))
            .SelectMany(p => p.Value.Select(v => KeyValuePair.Create(p.Key, v)));
        return request.Path + QueryString.Create(kept);
    }

    /// <summary>
    /// Writes one of the server's own pages (sign-in and the hosted account pages): the project's icon and colors, a strict content
    /// security policy, no caching, dense, and a form posting to <paramref name="action"/> (or a plain panel when it is <see langword="null"/>).
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="status">The status code.</param>
    /// <param name="title">The page title.</param>
    /// <param name="action">Where the form posts, or <see langword="null"/> for a page without a form.</param>
    /// <param name="body">The HTML inside the form or panel, already encoded.</param>
    /// <returns>A task.</returns>
    public static async Task WritePage(HttpContext context, int status, string title, string? action, string body)
    {
        ArgumentNullException.ThrowIfNull(context);
        var (icon, light, dark) = await BrandingOf(context).ConfigureAwait(false);
        context.Response.StatusCode = status;
        context.Response.ContentType = "text/html; charset=utf-8";
        context.Response.Headers.ContentSecurityPolicy = PageSecurityPolicy;
        context.Response.Headers.CacheControl = "no-store";
        var open = action is null ? "<main class=\"panel\">" : $"<form method=\"post\" action=\"{WebUtility.HtmlEncode(action)}\">";
        var close = action is null ? "</main>" : "</form>";
        var html = $$"""
            <!doctype html>
            <html lang="en">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>{{WebUtility.HtmlEncode(title)}}</title>
            <style>
            :root { color-scheme: light dark; --bg: #f6f7f9; --panel: #ffffff; --text: #1a1d23; --muted: #5b6472; --border: #7d8694; --accent: {{light ?? "#2f6fdb"}}; --on-accent: {{OnAccent(light, "#ffffff")}}; }
            @media (prefers-color-scheme: dark) { :root { --bg: #0f1115; --panel: #171a21; --text: #e6e8ec; --muted: #a1a9b6; --border: #6b7482; --accent: {{dark ?? "#4c8df6"}}; --on-accent: {{OnAccent(dark, "#ffffff")}}; } }
            body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--text); font: 13px/1.5 system-ui, sans-serif; }
            form, .panel { width: min(360px, calc(100vw - 32px)); background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 16px; }
            h1 { font-size: 16px; margin: 0 0 4px; }
            p { color: var(--muted); margin: 0 0 12px; }
            label { display: block; font-weight: 600; margin-bottom: 4px; }
            input + label { margin-top: 8px; }
            input { box-sizing: border-box; width: 100%; height: 28px; padding: 0 8px; border: 1px solid var(--border); border-radius: 6px; background: transparent; color: inherit; font: inherit; }
            button { margin-top: 12px; width: 100%; height: 28px; padding: 0 8px; border: 0; border-radius: 6px; background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; }
            a { color: var(--accent); }
            .links { margin: 12px 0 0; }
            .icon { display: block; width: 28px; height: 28px; margin-bottom: 8px; }
            .error { color: #c0392b; }
            @media (pointer: coarse) { input, button { height: 44px; } }
            </style>
            </head>
            <body>
            {{open}}
            {{icon}}
            {{body}}
            {{close}}
            </body>
            </html>
            """;
        if (!HttpMethods.IsHead(context.Request.Method))
            await context.Response.WriteAsync(html, context.RequestAborted).ConfigureAwait(false);
    }

    /// <summary>The project's icon tag and primary colors for the sign-in page; none when the model cannot be read.</summary>
    private static async Task<(string Icon, string? Light, string? Dark)> BrandingOf(HttpContext context)
    {
        if (((context.Items.TryGetValue(StoreItemKey, out var item) ? item as ModelStore : null) ?? Api.Service<ModelStore>(context)) is not { } store)
            return ("", null, null);
        try
        {
            var snapshot = await store.GetSnapshotAsync(context.RequestAborted).ConfigureAwait(false);
            var colors = snapshot.Settings.Branding.Colors;
            var icon = await store.ReadBrandingIconAsync(context.RequestAborted).ConfigureAwait(false);
            var tag = icon is null ? "" : $"<img class=\"icon\" src=\"{IconPath}?v={icon.Hash[..12]}\" alt=\"\">";
            return (tag, Color(colors.Light), Color(colors.Dark));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            return ("", null, null);
        }
    }

    /// <summary>A branding color that passes MQ8001, lowercased; anything else is dropped so it cannot reach the style sheet.</summary>
    private static string? Color(string? value) =>
        value is { Length: 4 or 7 } && value[0] == '#' && value.AsSpan(1).ContainsAnyExcept("0123456789abcdefABCDEF") is false ? value.ToLowerInvariant() : null;

    /// <summary>The text color on the accent: dark on a light accent, else the default.</summary>
    private static string OnAccent(string? accent, string fallback)
    {
        if (accent is null)
            return fallback;
        var hex = accent.Length == 4 ? string.Concat(accent[1], accent[1], accent[2], accent[2], accent[3], accent[3]) : accent[1..];
        double Channel(int i)
        {
            var c = Convert.ToInt32(hex.Substring(i, 2), 16) / 255.0;
            return c <= 0.04045 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
        }

        var luminance = 0.2126 * Channel(0) + 0.7152 * Channel(2) + 0.0722 * Channel(4);
        return (1.05 / (luminance + 0.05)) >= ((luminance + 0.05) / 0.0556) ? "#ffffff" : "#0f1115";
    }

    /// <summary>The request item holding the model store, for the pages the gate writes (see <see cref="Run"/>).</summary>
    private const string StoreItemKey = "mq:store";

    /// <summary>The API paths that also take the server pages' form posts.</summary>
    private static readonly string[] FormPaths = ["/api/session", "/api/signup", "/api/invite", "/api/account/password"];

    /// <summary>Hosted mode: answers <c>/signup</c> and <c>/invite/&lt;token&gt;</c>, which need no sign-in.</summary>
    private static async Task<bool> AnonymousPageAsync(HttpContext context, PathString path)
    {
        if (path.Equals(AccountPages.SignUpPath, StringComparison.OrdinalIgnoreCase))
        {
            await AccountPages.SignUp(context, StatusCodes.Status200OK, null).ConfigureAwait(false);
            return true;
        }

        if (path.StartsWithSegments(AccountPages.InvitePath, StringComparison.OrdinalIgnoreCase, out var rest) && rest.Value is { Length: > 1 } token
            && token.IndexOf('/', 1) < 0)
        {
            await AccountPages.Invite(context, token[1..], StatusCodes.Status200OK, null).ConfigureAwait(false);
            return true;
        }

        return false;
    }

    /// <summary>What an account that must change its password may still call: the session, sign-out and the password change.</summary>
    private static bool AllowedBeforePasswordChange(string method, PathString path) =>
        (path.Equals("/api/session", StringComparison.OrdinalIgnoreCase) && (HttpMethods.IsGet(method) || HttpMethods.IsDelete(method)))
        || (HttpMethods.IsPost(method) && path.Equals("/api/account/password", StringComparison.OrdinalIgnoreCase));

    /// <summary>Whether an <c>Origin</c> header names this request's own origin, <c>&lt;scheme&gt;://&lt;Host&gt;</c>.</summary>
    /// <param name="origin">The header value.</param>
    /// <param name="request">The request.</param>
    /// <returns><see langword="true"/> when it is the site itself.</returns>
    public static bool SameOrigin(string origin, HttpRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        return string.Equals(origin.Trim().TrimEnd('/'), request.Scheme + "://" + request.Host.Value, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Whether a content type is <c>application/json</c> (parameters such as <c>charset</c> allowed).</summary>
    /// <param name="contentType">The header value.</param>
    /// <returns><see langword="true"/> for JSON.</returns>
    public static bool IsJson(string? contentType) =>
        MediaTypeHeaderValue.TryParse(contentType, out var media) && string.Equals(media.MediaType.Value, "application/json", StringComparison.OrdinalIgnoreCase);

    /// <summary>Whether a content type is <c>application/x-www-form-urlencoded</c>.</summary>
    /// <param name="contentType">The header value.</param>
    /// <returns><see langword="true"/> for a form post.</returns>
    public static bool IsForm(string? contentType) =>
        MediaTypeHeaderValue.TryParse(contentType, out var media)
        && string.Equals(media.MediaType.Value, "application/x-www-form-urlencoded", StringComparison.OrdinalIgnoreCase);

    private static Task Write(HttpContext context, IResult result) => result.ExecuteAsync(context);
}
