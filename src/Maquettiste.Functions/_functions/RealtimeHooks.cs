using Microsoft.AspNetCore.Http;
using StaticSiteHost.Functions;

namespace Maquettiste.Functions;

/// <summary>
/// The realtime and AI hooks (phase2-design.md section 3.4). Hooks run without middleware, so each identifies the caller itself
/// through <see cref="EditorAuth.Identify"/>, the same rules as the sign-in gate (an account that must change its password is refused,
/// as the gate refuses it everything but that change); they register nothing on the request.
/// </summary>
public static class RealtimeHooks
{
    /// <summary>The group every editor window joins.</summary>
    public const string EditorsGroup = "editors";

    /// <summary>Admits the same callers as the sign-in gate to the hub and names the connection's user.</summary>
    /// <param name="context">The connecting request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>The user name, or <see langword="null"/> to refuse.</returns>
    [RealtimeConnect]
    public static string? Connect(HttpContext context, EditorAuth auth)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        if (context.Request.Headers.Origin is { Count: > 0 } origin && !SignInGate.SameOrigin(origin.ToString(), context.Request))
            return null;
        return Admitted(context, auth)?.Name;
    }

    /// <summary>Admits a signed-in connection to <c>editors</c> and to <c>job:{id}</c> for a job id (a ULID); refuses every other group.</summary>
    /// <param name="context">The joining connection's request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="group">The group asked for.</param>
    /// <returns><see langword="true"/> to let it join.</returns>
    [RealtimeJoin]
    public static bool Join(HttpContext context, EditorAuth auth, string group)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        if (!IsEditorGroup(group))
            return false;
        return Admitted(context, auth) is not null;
    }

    /// <summary>
    /// Admits signed-in callers to <c>/_host/ai/chat</c> in local mode. The editor does not chat there: its assistant runs in the functions
    /// (<c>POST /api/assist/chat</c>, which checks the caller itself because function calls bypass this hook). A hosted server refuses
    /// everyone, so the server's AI budget is spent only through the assistant and its checks.
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns><see langword="true"/> to let the caller chat.</returns>
    [AiAccess]
    public static bool Ai(HttpContext context, EditorAuth auth)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        if (auth.IsHosted(context))
            return false;
        return Admitted(context, auth) is not null;
    }

    /// <summary>The caller when it may use the hub: signed in and not held to a password change.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>The user, or <see langword="null"/> to refuse.</returns>
    private static EditorUser? Admitted(HttpContext context, EditorAuth auth) =>
        auth.Identify(context) is { MustChangePassword: false } user ? user : null;

    /// <summary>Whether a group is one the editor uses: <c>editors</c>, or <c>job:</c> and a ULID.</summary>
    /// <param name="group">The group.</param>
    /// <returns><see langword="true"/> for an editor group.</returns>
    public static bool IsEditorGroup(string? group) =>
        group == EditorsGroup || (group is { Length: 30 } && group.StartsWith("job:", StringComparison.Ordinal) && Api.IsUlid(group[4..]));
}
