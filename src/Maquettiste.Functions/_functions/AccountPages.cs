using System.Net;
using Microsoft.AspNetCore.Http;

namespace Maquettiste.Functions;

/// <summary>
/// The pages a hosted server renders itself before the editor loads, in the sign-in page's style (<see cref="SignInGate.WritePage"/>):
/// sign-in with a user name and password, <c>/signup</c> (a sign-up request), <c>/invite/&lt;token&gt;</c> (a one-time link that sets a
/// password) and <c>/account/password</c>. Each form posts to the API operation of the same job, which answers a form with a redirect or
/// this page again with its message.
/// </summary>
public static class AccountPages
{
    /// <summary>The sign-up request page.</summary>
    public const string SignUpPath = "/signup";

    /// <summary>The one-time link pages, <c>/invite/&lt;token&gt;</c>.</summary>
    public const string InvitePath = "/invite";

    /// <summary>The change-password page.</summary>
    public const string PasswordPath = "/account/password";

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
            {{Message(error)}}
            <label for="username">User name</label>
            <input id="username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus>
            <label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="current-password" required>
            <input name="returnUrl" type="hidden" value="{{WebUtility.HtmlEncode(SignInGate.ReturnUrlOf(context))}}">
            <button type="submit">Sign in</button>
            {{signUp}}
            """);
    }

    /// <summary>The sign-up request page, or "Request sent" once it was sent; a plain message when sign-up requests are off (404).</summary>
    /// <param name="context">The request.</param>
    /// <param name="status">The status code.</param>
    /// <param name="error">A message, or <see langword="null"/>.</param>
    /// <param name="sent">Whether the request was just recorded.</param>
    /// <returns>A task.</returns>
    public static Task SignUp(HttpContext context, int status, string? error, bool sent = false)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (AccountEndpoints.ServerSettingsOf(context) is not { SignUpRequests: true } && !sent)
            return Notice(context, StatusCodes.Status404NotFound, "Request an account", "Sign-up requests are off on this server. Ask an administrator for an account.");
        if (sent)
            return Notice(context, status, "Request sent", "Request sent. An administrator will approve it.");
        return SignInGate.WritePage(context, status, "Request an account", "/api/signup", $$"""
            <h1>Request an account</h1>
            <p>An administrator approves each request.</p>
            {{Message(error)}}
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
            {{Message(error)}}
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
            {{Message(error)}}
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
