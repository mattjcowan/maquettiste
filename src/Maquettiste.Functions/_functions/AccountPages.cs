using System.Net;
using Microsoft.AspNetCore.Http;

namespace Maquettiste.Functions;

/// <summary>
/// The pages a hosted server renders itself before the editor loads, in the sign-in page's style (<see cref="SignInGate.WritePage"/>):
/// sign-in with a user name and password, <c>/signup</c> (a sign-up request), <c>/invite/&lt;token&gt;</c> (a one-time link that sets a
/// password) and <c>/account/password</c>. Each form posts to the API operation of the same job, which answers a form with a redirect:
/// on success to where the person goes next, on failure back to the page with a short code in <c>?error=</c> that the page turns into
/// fixed text (<see cref="WithError"/>), so the address bar never shows an API path and nothing the person typed is echoed.
/// </summary>
public static class AccountPages
{
    /// <summary>The sign-up request page.</summary>
    public const string SignUpPath = "/signup";

    /// <summary>The one-time link pages, <c>/invite/&lt;token&gt;</c>.</summary>
    public const string InvitePath = "/invite";

    /// <summary>The change-password page.</summary>
    public const string PasswordPath = "/account/password";

    /// <summary>The query parameter that carries a failed form post's reason back to its page: a code of <see cref="Messages"/>.</summary>
    public const string ErrorParameter = "error";

    /// <summary>The text each failure code shows on a page; a code outside this list shows nothing.</summary>
    private static readonly Dictionary<string, string> Messages = new(StringComparer.Ordinal)
    {
        ["bad-credentials"] = "The user name or password is not right.",
        ["bad-token"] = "That is not the editor token.",
        ["account-pending"] = "Your account is waiting for an administrator's approval.",
        ["account-blocked"] = "This account cannot sign in.",
        ["too-many-attempts"] = "Too many attempts from this address; wait a minute.",
        ["passwords-differ"] = "The two passwords are not the same.",
        ["weak-password"] = $"A password needs at least {AccountStore.MinPasswordLength} characters.",
        ["wrong-password"] = "The current password is not right.",
        ["invalid-link"] = "This link has expired or was already used.",
        ["invalid-username"] = "A user name has 3 to 64 letters, digits, dots, dashes or underscores.",
        ["invalid-email"] = "That is not an email address.",
        ["username-taken"] = "That user name is taken.",
        ["signed-out"] = "Your session ended. Sign in again.",
        ["bad-request"] = "Check the fields and try again.",
    };

    /// <summary>A local path with a failure code added to its query (<see cref="ErrorParameter"/>); an unknown code becomes <c>bad-request</c>.</summary>
    /// <param name="path">The page's local path, with or without a query.</param>
    /// <param name="code">The problem code.</param>
    /// <returns>The path to redirect to.</returns>
    public static string WithError(string path, string code)
    {
        ArgumentNullException.ThrowIfNull(path);
        var known = Messages.ContainsKey(code) ? code : "bad-request";
        return path + (path.Contains('?', StringComparison.Ordinal) ? "&" : "?") + ErrorParameter + "=" + known;
    }

    /// <summary>The fixed text for the request's <c>?error=</c> code, or <see langword="null"/>.</summary>
    /// <param name="context">The request.</param>
    /// <returns>The message, or <see langword="null"/>.</returns>
    public static string? ErrorOf(HttpContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        return context.Request.Query.TryGetValue(ErrorParameter, out var code) && code.Count == 1 && Messages.TryGetValue(code.ToString(), out var text)
            ? text
            : null;
    }

    /// <summary>The hosted sign-in page: user name and password, and "Request an account" when sign-up requests are on.</summary>
    /// <param name="context">The request.</param>
    /// <param name="status">The status code.</param>
    /// <param name="error">A message, or <see langword="null"/>.</param>
    /// <returns>A task.</returns>
    public static Task SignIn(HttpContext context, int status, string? error)
    {
        ArgumentNullException.ThrowIfNull(context);
        var signUp = AccountEndpoints.ServerSettingsOf(context) is { SignUpRequests: true }
            ? $"<p class=\"links\"><a href=\"{SignUpPath}\">Request an account</a></p>"
            : "";
        return SignInGate.WritePage(context, status, "Sign in to Maquettiste", "/api/session", $$"""
            <h1>Sign in to Maquettiste</h1>
            {{Message(error ?? ErrorOf(context))}}
            <label for="username">User name</label>
            <input id="username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus>
            <label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="current-password" required>
            <input name="returnUrl" type="hidden" value="{{WebUtility.HtmlEncode(SignInGate.ReturnUrlOf(context))}}">
            <button type="submit">Sign in</button>
            {{signUp}}
            """);
    }

    /// <summary>
    /// The sign-up request page, or "Request sent" once it was sent (also for <c>/signup?sent=1</c>, where a sent form redirects); a plain
    /// message when sign-up requests are off (404).
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="status">The status code.</param>
    /// <param name="error">A message, or <see langword="null"/>.</param>
    /// <param name="sent">Whether the request was just recorded.</param>
    /// <returns>A task.</returns>
    public static Task SignUp(HttpContext context, int status, string? error, bool sent = false)
    {
        ArgumentNullException.ThrowIfNull(context);
        sent = sent || context.Request.Query["sent"] == "1";
        if (AccountEndpoints.ServerSettingsOf(context) is not { SignUpRequests: true } && !sent)
            return Notice(context, StatusCodes.Status404NotFound, "Request an account", "Sign-up requests are off on this server. Ask an administrator for an account.");
        if (sent)
            return Notice(context, status, "Request sent", "Request sent. An administrator will approve it.");
        return SignInGate.WritePage(context, status, "Request an account", "/api/signup", $$"""
            <h1>Request an account</h1>
            <p>An administrator approves each request.</p>
            {{Message(error ?? ErrorOf(context))}}
            <label for="displayName">Your name</label>
            <input id="displayName" name="displayName" type="text" autocomplete="name" maxlength="100" required autofocus>
            <label for="username">User name</label>
            <input id="username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="64" pattern="[A-Za-z0-9._\-]{3,64}" required>
            <label for="email">Email</label>
            <input id="email" name="email" type="email" autocomplete="email" required>
            <label for="password">Password (at least {{AccountStore.MinPasswordLength}} characters)</label>
            <input id="password" name="password" type="password" autocomplete="new-password" minlength="{{AccountStore.MinPasswordLength}}" required>
            <label for="confirm">Password again</label>
            <input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="{{AccountStore.MinPasswordLength}}" required>
            <button type="submit">Send the request</button>
            <p class="links"><a href="/">Sign in</a></p>
            """);
    }

    /// <summary>The one-time link page: a new password, twice. An expired or used link gets a plain message (410).</summary>
    /// <param name="context">The request.</param>
    /// <param name="token">The link's token.</param>
    /// <param name="status">The status code.</param>
    /// <param name="error">A message, or <see langword="null"/>.</param>
    /// <returns>A task.</returns>
    public static Task Invite(HttpContext context, string token, int status, string? error)
    {
        ArgumentNullException.ThrowIfNull(context);
        var accounts = EditorAuth.Of(context)?.Accounts;
        if (accounts is not { Available: true } || !accounts.IsLinkValid(token))
            return Notice(context, StatusCodes.Status410Gone, "Link not valid", "This link has expired or was already used. Ask an administrator for a new one.");
        return SignInGate.WritePage(context, status, "Set your password", "/api/invite", $$"""
            <h1>Set your password</h1>
            <p>Choose a password of at least {{AccountStore.MinPasswordLength}} characters. You are signed in once it is set.</p>
            {{Message(error ?? ErrorOf(context))}}
            <input name="token" type="hidden" value="{{WebUtility.HtmlEncode(token)}}">
            <label for="password">New password</label>
            <input id="password" name="password" type="password" autocomplete="new-password" minlength="{{AccountStore.MinPasswordLength}}" required autofocus>
            <label for="confirm">New password again</label>
            <input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="{{AccountStore.MinPasswordLength}}" required>
            <button type="submit">Set the password</button>
            """);
    }

    /// <summary>The change-password page: current, new and again. A forced change says why.</summary>
    /// <param name="context">The request.</param>
    /// <param name="status">The status code.</param>
    /// <param name="error">A message, or <see langword="null"/>.</param>
    /// <param name="forced">Whether the account must change its password before anything else.</param>
    /// <returns>A task.</returns>
    public static Task ChangePassword(HttpContext context, int status, string? error, bool forced)
    {
        ArgumentNullException.ThrowIfNull(context);
        var why = forced
            ? "<p>Your password is a temporary one. Choose your own to continue.</p>"
            : "";
        var back = forced ? "" : "<p class=\"links\"><a href=\"/\">Back to the editor</a></p>";
        return SignInGate.WritePage(context, status, "Change your password", "/api/account/password", $$"""
            <h1>Change your password</h1>
            {{why}}
            {{Message(error ?? ErrorOf(context))}}
            <label for="current">Current password</label>
            <input id="current" name="current" type="password" autocomplete="current-password" required autofocus>
            <label for="next">New password (at least {{AccountStore.MinPasswordLength}} characters)</label>
            <input id="next" name="next" type="password" autocomplete="new-password" minlength="{{AccountStore.MinPasswordLength}}" required>
            <label for="confirm">New password again</label>
            <input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="{{AccountStore.MinPasswordLength}}" required>
            <button type="submit">Change the password</button>
            {{back}}
            """);
    }

    /// <summary>A page with a heading and one sentence, no form.</summary>
    /// <param name="context">The request.</param>
    /// <param name="status">The status code.</param>
    /// <param name="title">The heading.</param>
    /// <param name="text">The sentence.</param>
    /// <returns>A task.</returns>
    public static Task Notice(HttpContext context, int status, string title, string text) =>
        SignInGate.WritePage(context, status, title, null, $"""
            <h1>{WebUtility.HtmlEncode(title)}</h1>
            <p>{WebUtility.HtmlEncode(text)}</p>
            <p class="links"><a href="/">Sign in</a></p>
            """);

    private static string Message(string? error) => error is null ? "" : $"<p class=\"error\" role=\"alert\">{WebUtility.HtmlEncode(error)}</p>";
}
