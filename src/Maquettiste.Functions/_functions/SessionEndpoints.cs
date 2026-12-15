using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Maquettiste.Functions;

/// <summary>Who the caller is.</summary>
/// <param name="User">The user.</param>
/// <param name="Via"><c>local</c>, <c>token</c>, <c>cookie</c> or <c>key</c>.</param>
/// <param name="Mode"><c>local</c> or <c>hosted</c>.</param>
/// <param name="Server">Hosted mode: the server settings the editor needs; <see langword="null"/> in local mode.</param>
public sealed record SessionInfo(SessionUser User, string Via, string Mode, ServerSettings? Server);

/// <summary>A signed-in user.</summary>
/// <param name="Name">The user name.</param>
/// <param name="DisplayName">The name shown.</param>
/// <param name="Role">The role.</param>
/// <param name="Id">The account id in hosted mode, else <see langword="null"/>.</param>
/// <param name="Email">The account's email in hosted mode, else <see langword="null"/>.</param>
/// <param name="MustChangePassword">Hosted mode: the account must change its password before anything else.</param>
public sealed record SessionUser(string Name, string DisplayName, string Role, string? Id, string? Email, bool MustChangePassword);

/// <summary>The sign-in body (JSON, or the sign-in page's form).</summary>
/// <param name="Token">Local mode: the editor token.</param>
/// <param name="Username">Hosted mode: the user name, any case.</param>
/// <param name="Password">Hosted mode: the password.</param>
/// <param name="ReturnUrl">Form posts only: a local path to redirect to.</param>
public sealed record SignInRequest(string? Token, string? Username, string? Password, string? ReturnUrl);

/// <summary>
/// <c>GET</c>, <c>POST</c> and <c>DELETE /api/session</c>: who the caller is, and sign-in: with the editor token once one is set in local
/// mode (PD11), with a user name and password in hosted mode.
/// </summary>
public static class SessionEndpoints
{
    /// <summary>Who the caller is.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>200 with <see cref="SessionInfo"/>, or 401.</returns>
    [HttpGet("/api/session")]
    public static IResult Get(HttpContext context, EditorAuth auth) => Api.Guard(context, () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        return EditorUser.From(context.User) is { } user
            ? Api.Json(Info(user, context, auth))
            : Api.Problem("unauthenticated", "Sign in to use the editor.", StatusCodes.Status401Unauthorized);
    });

    /// <summary>
    /// Signs in and sets the <c>mq_session</c> cookie. Local mode: with the editor token, the cookie bound to the token's fingerprint; on an
    /// open editor (no token set) it sets no cookie and answers the local developer's session (200), or 303 for the form. Hosted mode: with
    /// a user name and password (401 <c>bad-credentials</c>; 403 <c>account-pending</c> or <c>account-blocked</c> after the right
    /// password), the cookie carrying the account id and security stamp. A JSON body answers 200 with the session; the sign-in page's form
    /// answers 303 to its <c>returnUrl</c> (a local path) or <c>/</c> (<c>/account/password</c> when the password must change), or the
    /// page again with the message. Five failures a minute from one address answer 429.
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200, 303, 401 or 429.</returns>
    [HttpPost("/api/session")]
    public static Task<IResult> SignIn(HttpContext context, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        var address = EditorAuth.AddressOf(context);
        if (auth.IsThrottled(address))
            return Api.Problem("too-many-attempts", "Too many failed sign-ins; wait a minute.", StatusCodes.Status429TooManyRequests);

        var form = SignInGate.IsForm(context.Request.ContentType);
        SignInRequest? body;
        if (form)
        {
            var fields = await context.Request.ReadFormAsync(ct).ConfigureAwait(false);
            body = new SignInRequest(fields["token"].ToString(), fields["username"].ToString(), fields["password"].ToString(), fields["returnUrl"].ToString());
        }
        else
        {
            var (json, error) = await Api.ReadBodyAsync(context.Request, ct).ConfigureAwait(false);
            if (error is not null)
                return error;
            try
            {
                body = JsonSerializer.Deserialize<SignInRequest>(json, Api.JsonOptions);
            }
            catch (JsonException)
            {
                body = null;
            }
        }

        // An open editor (no token) has nothing to sign in to: the caller is already the local developer, whatever it sent.
        if (!auth.IsHosted(context) && EditorAuth.IsOpen(auth.VariablesFor(context)) && auth.Identify(context) is { } local)
            return form ? new SeeOther(LocalPath(body?.ReturnUrl)) : Api.Json(Info(local, context, auth));

        if (auth.IsHosted(context))
        {
            var (account, problem) = auth.Accounts.SignIn(body?.Username, body?.Password);
            if (problem is not null)
            {
                if (problem.Code == "bad-credentials")
                    auth.RecordFailure(address);
                return form ? new PageResult(c => AccountPages.SignIn(c, problem.Status, problem.Title)) : problem.ToResult();
            }

            auth.IssueCookie(context, account!);
            var signedIn = EditorUser.Of(account!, "cookie");
            if (form)
                return new SeeOther(account!.MustChangePassword ? AccountPages.PasswordPath : LocalPath(body?.ReturnUrl));
            return Api.Json(Info(signedIn, context, auth));
        }

        if (!auth.CheckToken(context, body?.Token))
        {
            auth.RecordFailure(address);
            if (form)
                return new SignInPage("That is not the editor token.");
            return Api.Problem("bad-token", "The editor token is not valid.", StatusCodes.Status401Unauthorized);
        }

        var user = new EditorUser("token", "Token holder", "admin", "cookie");
        auth.IssueCookie(context, user);
        if (form)
            return new SeeOther(LocalPath(body!.ReturnUrl));
        return Api.Json(Info(user, context, auth));
    });

    /// <summary>Clears the session cookie. On an open editor (no token set) the caller stays the local developer, who needs no cookie.</summary>
    /// <param name="context">The request.</param>
    /// <returns>204.</returns>
    [HttpDelete("/api/session")]
    public static IResult SignOut(HttpContext context) => Api.Guard(context, () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        EditorAuth.ClearCookie(context);
        return Results.NoContent();
    });

    /// <summary>A redirect target that stays on this site: a path starting with one <c>/</c>, else <c>/</c>.</summary>
    /// <param name="returnUrl">The requested target.</param>
    /// <returns>The target.</returns>
    public static string LocalPath(string? returnUrl) =>
        returnUrl is { Length: > 0 } url && url[0] == '/' && (url.Length == 1 || (url[1] != '/' && url[1] != '\\')) ? url : "/";

    /// <summary>The session of a user: who, how, the mode, and in hosted mode the server settings.</summary>
    /// <param name="user">The user.</param>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>The session.</returns>
    public static SessionInfo Info(EditorUser user, HttpContext context, EditorAuth auth)
    {
        ArgumentNullException.ThrowIfNull(user);
        ArgumentNullException.ThrowIfNull(auth);
        var hosted = auth.IsHosted(context) && auth.Accounts.Available;
        return new SessionInfo(new SessionUser(user.Name, user.DisplayName, user.Role, user.Id, user.Email, user.MustChangePassword), user.Via,
            hosted ? "hosted" : EditorSettings.ModeOf(auth.VariablesFor(context)), hosted ? auth.Accounts.Settings() : null);
    }

    /// <summary>303 See Other to a local path, after a form post.</summary>
    public sealed class SeeOther(string location) : IResult
    {
        /// <inheritdoc/>
        public Task ExecuteAsync(HttpContext httpContext)
        {
            httpContext.Response.StatusCode = StatusCodes.Status303SeeOther;
            httpContext.Response.Headers.Location = location;
            return Task.CompletedTask;
        }
    }

    /// <summary>A server-rendered page as the answer of a form post.</summary>
    public sealed class PageResult(Func<HttpContext, Task> write) : IResult
    {
        /// <inheritdoc/>
        public Task ExecuteAsync(HttpContext httpContext) => write(httpContext);
    }

    /// <summary>The sign-in page again, with a message, after a failed form sign-in (401).</summary>
    private sealed class SignInPage(string error) : IResult
    {
        public Task ExecuteAsync(HttpContext httpContext) => SignInGate.WriteSignInPage(httpContext, StatusCodes.Status401Unauthorized, error);
    }
}
