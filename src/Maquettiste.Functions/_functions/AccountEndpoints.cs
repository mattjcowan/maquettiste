using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using StaticSiteHost.Functions;

namespace Maquettiste.Functions;

/// <summary>
/// Hosted mode's accounts (docs/api/openapi.yaml, tags <c>accounts</c> and <c>server</c>): sign-up requests, one-time links, the caller's
/// password and API keys, the users admins manage and the server settings. Every operation answers 404 <c>not-hosted</c> in local mode.
/// The sign-up, link and password operations also take the server pages' forms, which they answer with a redirect: on failure back to
/// the page with the reason's code (<see cref="AccountPages.WithError"/>).
/// An admin's change to an account, and a settings save, publish <c>session.changed</c> so open editors read their session again.
/// </summary>
public static class AccountEndpoints
{
    /// <summary>The server settings when the request is to a hosted server, else <see langword="null"/>.</summary>
    /// <param name="context">The request.</param>
    /// <returns>The settings, or <see langword="null"/> in local mode.</returns>
    public static ServerSettings? ServerSettingsOf(HttpContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        return EditorAuth.Of(context) is { } auth && auth.IsHosted(context) && auth.Accounts.Available
            ? auth.Accounts.Settings()
            : null;
    }

    // ---------------------------------------------------------------- anonymous: sign-up requests and one-time links

    /// <summary>Records a sign-up request (a pending viewer). 404 <c>sign-up-off</c> unless the server allows them; counts toward the throttle.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>202, 303 for a form, or a problem.</returns>
    [HttpPost("/api/signup")]
    public static Task<IResult> SignUp(HttpContext context, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        if (!auth.IsHosted(context))
            return Api.NotHosted();
        var form = SignInGate.IsForm(context.Request.ContentType);
        if (!auth.Accounts.Settings().SignUpRequests)
            return form ? new SessionEndpoints.SeeOther(AccountPages.SignUpPath) : Api.Problem("sign-up-off", "Sign-up requests are off on this server.", 404);
        var address = EditorAuth.AddressOf(context);
        if (auth.IsThrottled(address))
            return form ? Back(AccountPages.SignUpPath, "too-many-attempts") : TooMany();
        var (fields, error) = await ReadFieldsAsync(context, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        auth.RecordFailure(address);
        var problem = Differ(fields!, "password")
            ?? auth.Accounts.RequestAccount(Field(fields!, "displayName"), Field(fields!, "username"), Field(fields!, "email"), Field(fields!, "password"));
        if (problem is not null)
            return form ? Back(AccountPages.SignUpPath, problem.Code) : problem.ToResult();
        return form ? new SessionEndpoints.SeeOther(AccountPages.SignUpPath + "?sent=1") : Results.StatusCode(StatusCodes.Status202Accepted);
    });

    /// <summary>Sets a password with a one-time link and signs in. 410 <c>invalid-link</c> for an expired, used or replaced link.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the session, 303 for a form, or a problem.</returns>
    [HttpPost("/api/invite")]
    public static Task<IResult> AcceptInvite(HttpContext context, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        if (!auth.IsHosted(context))
            return Api.NotHosted();
        var address = EditorAuth.AddressOf(context);
        var form = SignInGate.IsForm(context.Request.ContentType);
        if (auth.IsThrottled(address))
        {
            if (!form)
                return TooMany();
            var (sent, _) = await ReadFieldsAsync(context, ct).ConfigureAwait(false);
            return Back(InvitePage(sent is null ? null : Field(sent, "token")), "too-many-attempts");
        }

        var (fields, error) = await ReadFieldsAsync(context, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        var token = Field(fields!, "token") ?? "";
        var problem = Differ(fields!, "password");
        AccountRecord? account = null;
        if (problem is null)
            (account, problem) = auth.Accounts.AcceptInvite(token, Field(fields!, "password"));
        if (problem is not null)
        {
            if (problem.Code == "invalid-link")
                auth.RecordFailure(address);
            return form ? Back(InvitePage(token), problem.Code) : problem.ToResult();
        }

        auth.IssueCookie(context, account!);
        return form ? new SessionEndpoints.SeeOther("/") : Api.Json(SessionEndpoints.Info(EditorUser.Of(account!, "cookie"), context, auth));
    });

    // ---------------------------------------------------------------- the caller's own account

    /// <summary>
    /// Changes the caller's password (the current one is always asked). Ends the account's other sessions and issues the caller's cookie
    /// again; five wrong current passwords a minute from one address answer 429.
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="realtime">The site's realtime side.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the session, 303 for a form, or a problem.</returns>
    [HttpPost("/api/account/password")]
    public static Task<IResult> ChangePassword(HttpContext context, EditorAuth auth, IRealtime realtime, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Caller(context, auth, "viewer", out var user) is { } refused)
            return refused;
        var address = EditorAuth.AddressOf(context);
        var form = SignInGate.IsForm(context.Request.ContentType);
        if (auth.IsThrottled(address))
            return form ? Back(AccountPages.PasswordPath, "too-many-attempts") : TooMany();
        var (fields, error) = await ReadFieldsAsync(context, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        var problem = Differ(fields!, "next");
        AccountRecord? account = null;
        if (problem is null)
            (account, problem) = auth.Accounts.ChangePassword(user.Id!, Field(fields!, "current"), Field(fields!, "next"));
        if (problem is not null)
        {
            if (problem.Code == "wrong-password")
                auth.RecordFailure(address);
            return form ? Back(AccountPages.PasswordPath, problem.Code) : problem.ToResult();
        }

        auth.IssueCookie(context, account!);
        await PublishAsync(realtime, account!.Username, "password", ct).ConfigureAwait(false);
        return form ? new SessionEndpoints.SeeOther("/") : Api.Json(SessionEndpoints.Info(EditorUser.Of(account, user.Via), context, auth));
    });

    /// <summary>The caller's API keys, newest first.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>200 with the keys.</returns>
    [HttpGet("/api/account/keys")]
    public static IResult ListKeys(HttpContext context, EditorAuth auth) => Api.Guard(context, () =>
        Caller(context, auth, "viewer", out var user) ?? Api.Json(auth.Accounts.Keys(user.Id!)));

    /// <summary>
    /// Makes an API key for the caller; the answer holds the key itself, shown this once. Only a signed-in session makes keys: a caller
    /// using an API key gets 403 <c>key-cannot-make-keys</c>, so a leaked key cannot make itself copies that outlive it.
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>201 with the key and its secret.</returns>
    [HttpPost("/api/account/keys")]
    public static Task<IResult> CreateKey(HttpContext context, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Caller(context, auth, "viewer", out var user) is { } refused)
            return refused;
        if (user.Via == "key")
            return Api.Problem("key-cannot-make-keys", "API keys are made from a signed-in session, not with another API key.", StatusCodes.Status403Forbidden);
        var (body, error) = await Api.ReadJsonAsync<KeyCreateBody>(context.Request, null, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        var (created, problem) = auth.Accounts.CreateKey(user.Id!, body!.Name);
        return problem?.ToResult() ?? Api.Json(created, StatusCodes.Status201Created);
    });

    /// <summary>Deletes one of the caller's API keys.</summary>
    /// <param name="id">The key.</param>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>204 or 404.</returns>
    [HttpDelete("/api/account/keys/{id}")]
    public static IResult DeleteKey(string id, HttpContext context, EditorAuth auth) => Api.Guard(context, () =>
    {
        if (Caller(context, auth, "viewer", out var user) is { } refused)
            return refused;
        return auth.Accounts.DeleteKey(user.Id!, id) ? Results.NoContent() : Api.NotFound("key of yours", id);
    });

    // ---------------------------------------------------------------- users (admin)

    /// <summary>Every account, by user name, without secrets.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>200 with the accounts.</returns>
    [HttpGet("/api/users")]
    public static IResult ListUsers(HttpContext context, EditorAuth auth) => Api.Guard(context, () =>
        Caller(context, auth, "admin", out _) ?? Api.Json(auth.Accounts.List()));

    /// <summary>Adds an active account with a one-time link or a temporary password, shown once.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>201 with the account and its credential.</returns>
    [HttpPost("/api/users")]
    public static Task<IResult> CreateUser(HttpContext context, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Caller(context, auth, "admin", out _) is { } refused)
            return refused;
        var (body, error) = await Api.ReadJsonAsync<UserCreateBody>(context.Request, null, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        var (created, problem) = auth.Accounts.Create(body!.Username, body.DisplayName, body.Email, body.Role, body.Credential, Origin(context));
        return problem?.ToResult() ?? Api.Json(created, StatusCodes.Status201Created);
    });

    /// <summary>Changes an account's role, name or email, or blocks or unblocks it; never the last active admin.</summary>
    /// <param name="id">The account.</param>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="realtime">The site's realtime side.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the account, or a problem.</returns>
    [HttpPatch("/api/users/{id}")]
    public static Task<IResult> UpdateUser(string id, HttpContext context, EditorAuth auth, IRealtime realtime, CancellationToken ct) =>
        Api.GuardAsync(context, async () =>
        {
            if (Caller(context, auth, "admin", out _) is { } refused)
                return refused;
            var (body, error) = await Api.ReadJsonAsync<JsonObject>(context.Request, null, ct).ConfigureAwait(false);
            if (error is not null)
                return error;
            string? role, displayName, email;
            bool? blocked;
            try
            {
                role = body!["role"]?.GetValue<string>();
                displayName = body["displayName"]?.GetValue<string>();
                email = body["email"]?.GetValue<string>();
                blocked = body["blocked"]?.GetValue<bool>();
            }
            catch (Exception ex) when (ex is InvalidOperationException or FormatException)
            {
                return Api.BadRequest("role, displayName and email are strings and blocked is a boolean.");
            }

            var (user, reason, problem) = auth.Accounts.Update(id, role, displayName, body.ContainsKey("email"), email, blocked);
            if (problem is not null)
                return problem.ToResult();
            if (reason is not null)
                await PublishAsync(realtime, user!.Username, reason, ct).ConfigureAwait(false);
            if (reason == "blocked")
                await DisconnectAsync(realtime, user!.Username, ct).ConfigureAwait(false);
            return Api.Json(user);
        });

    /// <summary>Deletes an account or rejects a sign-up request; its sessions end and its keys go.</summary>
    /// <param name="id">The account.</param>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="realtime">The site's realtime side.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>204, or a problem.</returns>
    [HttpDelete("/api/users/{id}")]
    public static Task<IResult> DeleteUser(string id, HttpContext context, EditorAuth auth, IRealtime realtime, CancellationToken ct) =>
        Api.GuardAsync(context, async () =>
        {
            if (Caller(context, auth, "admin", out _) is { } refused)
                return refused;
            var (username, problem) = auth.Accounts.Delete(id);
            if (problem is not null)
                return problem.ToResult();
            await PublishAsync(realtime, username!, "deleted", ct).ConfigureAwait(false);
            await DisconnectAsync(realtime, username!, ct).ConfigureAwait(false);
            return Results.NoContent();
        });

    /// <summary>Gives an account a new one-time link (also the password reset): its password is cleared and its sessions end.</summary>
    /// <param name="id">The account.</param>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="realtime">The site's realtime side.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the account and its link, or a problem.</returns>
    [HttpPost("/api/users/{id}/link")]
    public static Task<IResult> NewLink(string id, HttpContext context, EditorAuth auth, IRealtime realtime, CancellationToken ct) =>
        Api.GuardAsync(context, async () =>
        {
            if (Caller(context, auth, "admin", out _) is { } refused)
                return refused;
            var (link, problem) = auth.Accounts.NewLink(id, Origin(context));
            if (problem is not null)
                return problem.ToResult();
            await PublishAsync(realtime, link!.User.Username, "password", ct).ConfigureAwait(false);
            await DisconnectAsync(realtime, link.User.Username, ct).ConfigureAwait(false);
            return Api.Json(link);
        });

    /// <summary>Approves a sign-up request with a role.</summary>
    /// <param name="id">The account.</param>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the account, or a problem.</returns>
    [HttpPost("/api/users/{id}/approve")]
    public static Task<IResult> Approve(string id, HttpContext context, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Caller(context, auth, "admin", out _) is { } refused)
            return refused;
        var (body, error) = await Api.ReadJsonAsync<UserApproveBody>(context.Request, null, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        var (user, problem) = auth.Accounts.Approve(id, body!.Role);
        return problem?.ToResult() ?? Api.Json(user);
    });

    // ---------------------------------------------------------------- server settings (admin)

    /// <summary>The server's own settings.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>200 with the settings.</returns>
    [HttpGet("/api/server/settings")]
    public static IResult GetSettings(HttpContext context, EditorAuth auth) => Api.Guard(context, () =>
        Caller(context, auth, "admin", out _) ?? Api.Json(auth.Accounts.Settings()));

    /// <summary>Saves the server's own settings (every member); every connection gets <c>session.changed</c>.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="realtime">The site's realtime side.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the settings.</returns>
    [HttpPut("/api/server/settings")]
    public static Task<IResult> SaveSettings(HttpContext context, EditorAuth auth, IRealtime realtime, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(realtime);
        if (Caller(context, auth, "admin", out _) is { } refused)
            return refused;
        var (body, error) = await Api.ReadJsonAsync<JsonObject>(context.Request, null, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        bool Flag(string name) => body![name] is JsonValue value && value.TryGetValue<bool>(out var flag) ? flag : throw new FormatException(name);
        ServerSettings settings;
        try
        {
            settings = new ServerSettings(Flag("signUpRequests"), Flag("assistantForViewers"), Flag("generationWrites"));
        }
        catch (FormatException)
        {
            return Api.BadRequest("signUpRequests, assistantForViewers and generationWrites are required booleans.");
        }

        auth.Accounts.SaveSettings(settings);
        await realtime.PublishAsync("session.changed", JsonSerializer.SerializeToElement(new SessionChangedEvent("settings"), Api.JsonOptions), ct)
            .ConfigureAwait(false);
        return Api.Json(settings);
    });

    // ---------------------------------------------------------------- helpers

    /// <summary>404 in local mode, else the caller with at least <paramref name="role"/> (403 below it).</summary>
    private static IResult? Caller(HttpContext context, EditorAuth auth, string role, out EditorUser user)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        user = EditorUser.From(context.User)!;
        if (!auth.IsHosted(context) || !auth.Accounts.Available)
            return Api.NotHosted();
        if (user?.Id is null)
            return Api.Problem("unauthenticated", "Sign in to use the editor.", StatusCodes.Status401Unauthorized);
        return Api.Require(context, role);
    }

    private static Task PublishAsync(IRealtime realtime, string username, string reason, CancellationToken ct) =>
        realtime.PublishToUserAsync(username, "session.changed", JsonSerializer.SerializeToElement(new SessionChangedEvent(reason), Api.JsonOptions), ct);

    /// <summary>
    /// Closes a user's open realtime connections after <c>session.changed</c> told them why: their session has ended, and the connect and
    /// join hooks refuse them until they sign in again.
    /// </summary>
    private static async Task DisconnectAsync(IRealtime realtime, string username, CancellationToken ct)
    {
        foreach (var connection in realtime.Connections.ToList())
        {
            if (string.Equals(connection.User, username, StringComparison.Ordinal))
                await realtime.DisconnectAsync(connection.Id, ct).ConfigureAwait(false);
        }
    }

    private static string Origin(HttpContext context) => context.Request.Scheme + "://" + context.Request.Host.Value;

    private static IResult TooMany() =>
        Api.Problem("too-many-attempts", "Too many attempts from this address; wait a minute.", StatusCodes.Status429TooManyRequests);

    /// <summary>A failed form post: 303 back to its page with the reason's code (<see cref="AccountPages.WithError"/>).</summary>
    private static IResult Back(string page, string code) => new SessionEndpoints.SeeOther(AccountPages.WithError(page, code));

    /// <summary>The one-time link page of a token, escaped so a token from a form cannot change the path.</summary>
    private static string InvitePage(string? token) => AccountPages.InvitePath + "/" + Uri.EscapeDataString(token ?? "");

    /// <summary>The string fields of a JSON object body or a form post.</summary>
    private static async Task<(Dictionary<string, string?>? Fields, IResult? Error)> ReadFieldsAsync(HttpContext context, CancellationToken ct)
    {
        var fields = new Dictionary<string, string?>(StringComparer.Ordinal);
        if (SignInGate.IsForm(context.Request.ContentType))
        {
            foreach (var (name, value) in await context.Request.ReadFormAsync(ct).ConfigureAwait(false))
                fields[name] = value.ToString();
            return (fields, null);
        }

        var (body, error) = await Api.ReadJsonAsync<JsonObject>(context.Request, null, ct).ConfigureAwait(false);
        if (error is not null)
            return (null, error);
        foreach (var (name, value) in body!)
        {
            if (value is JsonValue text && text.TryGetValue<string>(out var s))
                fields[name] = s;
        }

        return (fields, null);
    }

    private static string? Field(Dictionary<string, string?> fields, string name) => fields.TryGetValue(name, out var value) ? value : null;

    /// <summary>400 <c>passwords-differ</c> when a form's <c>confirm</c> is not the password it repeats.</summary>
    private static AccountProblem? Differ(Dictionary<string, string?> fields, string password) =>
        fields.TryGetValue("confirm", out var confirm) && !string.Equals(confirm, Field(fields, password), StringComparison.Ordinal)
            ? new AccountProblem("passwords-differ", "The two passwords are not the same.", StatusCodes.Status400BadRequest)
            : null;
}

/// <summary>An account as admins see it: never a password, hash or link.</summary>
/// <param name="Id">The account id (a ULID).</param>
/// <param name="Username">The user name, lower case.</param>
/// <param name="DisplayName">The name shown.</param>
/// <param name="Email">The email, when it has one.</param>
/// <param name="Role"><c>viewer</c>, <c>editor</c> or <c>admin</c>.</param>
/// <param name="Status"><c>active</c>, <c>pending</c> or <c>blocked</c>.</param>
/// <param name="MustChangePassword">Whether it signed in with a temporary password it must change.</param>
/// <param name="LinkExpiresUtc">When an unused one-time link expires, or <see langword="null"/>.</param>
/// <param name="CreatedUtc">When it was made.</param>
/// <param name="LastSignInUtc">Its last sign-in, or <see langword="null"/>.</param>
public sealed record UserInfo(string Id, string Username, string DisplayName, string? Email, string Role, string Status, bool MustChangePassword,
    DateTimeOffset? LinkExpiresUtc, DateTimeOffset CreatedUtc, DateTimeOffset? LastSignInUtc);

/// <summary>An account with what the admin gives the person, shown once.</summary>
/// <param name="User">The account.</param>
/// <param name="Link">The one-time link, or <see langword="null"/>.</param>
/// <param name="Password">The temporary password, or <see langword="null"/>.</param>
public sealed record UserCredential(UserInfo User, string? Link, string? Password);

/// <summary>A personal API key without its secret.</summary>
/// <param name="Id">The key id.</param>
/// <param name="Name">What it is for.</param>
/// <param name="Prefix">The first 8 characters of the key.</param>
/// <param name="CreatedUtc">When it was made.</param>
/// <param name="LastUsedUtc">When it was last used (at most once a minute), or <see langword="null"/>.</param>
public sealed record ApiKeyInfo(string Id, string Name, string Prefix, DateTimeOffset CreatedUtc, DateTimeOffset? LastUsedUtc);

/// <summary>A new key with its secret, shown once.</summary>
/// <param name="Key">The key.</param>
/// <param name="Secret">The key itself.</param>
public sealed record ApiKeyCreated(ApiKeyInfo Key, string Secret);

/// <summary>The <c>session.changed</c> payload (hosted mode).</summary>
/// <param name="Reason"><c>role</c>, <c>profile</c>, <c>blocked</c>, <c>deleted</c>, <c>password</c> or <c>settings</c>.</param>
public sealed record SessionChangedEvent(string Reason);

/// <summary>The body of <c>POST /api/account/keys</c>.</summary>
/// <param name="Name">What the key is for.</param>
public sealed record KeyCreateBody(string? Name);

/// <summary>The body of <c>POST /api/users</c>.</summary>
/// <param name="Username">The user name.</param>
/// <param name="DisplayName">The name shown.</param>
/// <param name="Email">The email, or <see langword="null"/>.</param>
/// <param name="Role">The role.</param>
/// <param name="Credential"><c>link</c> or <c>password</c>.</param>
public sealed record UserCreateBody(string? Username, string? DisplayName, string? Email, string? Role, string? Credential);

/// <summary>The body of <c>POST /api/users/{id}/approve</c>.</summary>
/// <param name="Role">The role.</param>
public sealed record UserApproveBody(string? Role);
