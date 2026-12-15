using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Maquettiste.Engine;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using StaticSiteHost.Functions;

namespace Maquettiste.Functions;

/// <summary>The settings of a hosted server, kept with its accounts and never in the model.</summary>
/// <param name="SignUpRequests">People may ask for an account at <c>/signup</c>; off by default.</param>
/// <param name="AssistantForViewers">Viewers may use the assistant (read-only for them); on by default.</param>
/// <param name="GenerationWrites">Generation may write files on the server; off by default.</param>
public sealed record ServerSettings(bool SignUpRequests, bool AssistantForViewers, bool GenerationWrites)
{
    /// <summary>The settings of a new server.</summary>
    public static readonly ServerSettings Default = new(false, true, false);
}

/// <summary>Why an account operation was refused: a contract problem code, a sentence and the status.</summary>
/// <param name="Code">The problem code.</param>
/// <param name="Title">A sentence for people.</param>
/// <param name="Status">The status code.</param>
public sealed record AccountProblem(string Code, string Title, int Status)
{
    /// <summary>The answer for the problem.</summary>
    /// <returns>The problem document.</returns>
    public IResult ToResult() => Api.Problem(Code, Title, Status);
}

/// <summary>A stored account (accounts.json). Read and changed only under the store's lock; callers get copies.</summary>
public sealed class AccountRecord
{
    /// <summary>The id (a ULID).</summary>
    public string Id { get; set; } = "";

    /// <summary>The user name, lower case.</summary>
    public string Username { get; set; } = "";

    /// <summary>The name shown.</summary>
    public string DisplayName { get; set; } = "";

    /// <summary>The email, or <see langword="null"/>.</summary>
    public string? Email { get; set; }

    /// <summary>The role.</summary>
    public string Role { get; set; } = "viewer";

    /// <summary>The status.</summary>
    public string Status { get; set; } = "active";

    /// <summary><c>pbkdf2-sha256$&lt;iterations&gt;$&lt;salt&gt;$&lt;hash&gt;</c> (base64), or <see langword="null"/> while a link waits.</summary>
    public string? PasswordHash { get; set; }

    /// <summary>Whether the password is a temporary one.</summary>
    public bool MustChangePassword { get; set; }

    /// <summary>Changes when the password changes or the account is blocked, which ends its sessions.</summary>
    public string SecurityStamp { get; set; } = "";

    /// <summary>The SHA-256 (hex) of the unused one-time link's token, or <see langword="null"/>.</summary>
    public string? InviteHash { get; set; }

    /// <summary>When the link expires.</summary>
    public DateTimeOffset? InviteExpiresUtc { get; set; }

    /// <summary>When it was made.</summary>
    public DateTimeOffset CreatedUtc { get; set; }

    /// <summary>Its last sign-in.</summary>
    public DateTimeOffset? LastSignInUtc { get; set; }

    /// <summary>A copy.</summary>
    /// <returns>The copy.</returns>
    public AccountRecord Copy() => (AccountRecord)MemberwiseClone();

    /// <summary>What admins see.</summary>
    /// <returns>The account without secrets.</returns>
    public UserInfo ToInfo() => new(Id, Username, DisplayName, Email, Role, Status, MustChangePassword, InviteHash is null ? null : InviteExpiresUtc,
        CreatedUtc, LastSignInUtc);
}

/// <summary>A stored API key (accounts.json).</summary>
public sealed class ApiKeyRecord
{
    /// <summary>The id.</summary>
    public string Id { get; set; } = "";

    /// <summary>The owner's account id.</summary>
    public string UserId { get; set; } = "";

    /// <summary>What it is for.</summary>
    public string Name { get; set; } = "";

    /// <summary>The first 8 characters of the key.</summary>
    public string Prefix { get; set; } = "";

    /// <summary>The SHA-256 (hex) of the key.</summary>
    public string Hash { get; set; } = "";

    /// <summary>When it was made.</summary>
    public DateTimeOffset CreatedUtc { get; set; }

    /// <summary>When it was last used.</summary>
    public DateTimeOffset? LastUsedUtc { get; set; }

    /// <summary>What its owner sees.</summary>
    /// <returns>The key without its hash.</returns>
    public ApiKeyInfo ToInfo() => new(Id, Name, Prefix, CreatedUtc, LastUsedUtc);

    /// <summary>A copy.</summary>
    /// <returns>The copy.</returns>
    public ApiKeyRecord Copy() => (ApiKeyRecord)MemberwiseClone();
}

/// <summary>The file <c>&lt;data&gt;/server/accounts.json</c>.</summary>
public sealed class AccountsDocument
{
    /// <summary>The file format version.</summary>
    public int Version { get; set; } = 1;

    /// <summary>The accounts.</summary>
    public List<AccountRecord> Users { get; set; } = [];

    /// <summary>The API keys.</summary>
    public List<ApiKeyRecord> Keys { get; set; } = [];

    /// <summary>The server settings.</summary>
    public ServerSettings Settings { get; set; } = ServerSettings.Default;

    /// <summary>A copy whose accounts and keys can change without touching this one.</summary>
    /// <returns>The copy.</returns>
    public AccountsDocument Copy() => new() { Version = Version, Users = [.. Users.Select(u => u.Copy())], Keys = [.. Keys.Select(k => k.Copy())], Settings = Settings };
}

/// <summary>
/// The accounts of a hosted server (named accounts, API keys, server settings) in one JSON file, <c>&lt;data&gt;/server/accounts.json</c>:
/// read once into memory, written whole (a temporary file, then a move) under a lock on every change. Never part of the model, a
/// snapshot, an export or a pull. Passwords are PBKDF2-SHA256 (600,000 iterations, 16-byte salt); one-time link tokens and API keys are
/// kept as SHA-256 hashes. Local mode has no accounts: <see cref="Available"/> is false and nothing here is called.
/// </summary>
public sealed class AccountStore
{
    /// <summary>The PBKDF2 iterations of a new password hash.</summary>
    public const int DefaultIterations = 600_000;

    /// <summary>The shortest password accepted.</summary>
    public const int MinPasswordLength = 12;

    /// <summary>How long a one-time link lasts.</summary>
    public static readonly TimeSpan LinkLifetime = TimeSpan.FromDays(7);

    /// <summary>The roles, each including the one before.</summary>
    public static readonly string[] Roles = ["viewer", "editor", "admin"];

    private const string HashScheme = "pbkdf2-sha256";
    private static readonly JsonSerializerOptions FileOptions = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly string? _directory;
    private readonly TimeProvider _time;
    private readonly ILogger _logger;
    private readonly UlidIdGenerator _ids;
    private readonly Lock _gate = new();
    private AccountsDocument? _document;

    /// <summary>Creates the store; reads nothing until first used.</summary>
    /// <param name="settings">The editor settings (<see cref="EditorSettings.ServerRoot"/>).</param>
    /// <param name="variables">The site's variables (<c>MAQUETTISTE_ADMIN_PASSWORD</c>).</param>
    /// <param name="time">The clock.</param>
    /// <param name="loggers">The loggers.</param>
    public AccountStore(EditorSettings settings, ISiteVariables variables, TimeProvider time, ILoggerFactory loggers)
    {
        ArgumentNullException.ThrowIfNull(settings);
        ArgumentNullException.ThrowIfNull(loggers);
        _directory = settings.ServerRoot;
        Variables = variables ?? throw new ArgumentNullException(nameof(variables));
        _time = time ?? throw new ArgumentNullException(nameof(time));
        _logger = loggers.CreateLogger("Maquettiste.Functions.Accounts");
        _ids = new UlidIdGenerator(time);
    }

    /// <summary>The file the generated first admin password is written to until it is changed.</summary>
    public const string BootstrapPasswordFile = "bootstrap-password.txt";

    /// <summary>Whether the server loaded in hosted mode and so keeps accounts.</summary>
    public bool Available => _directory is not null;

    /// <summary>The folder of the server's state, or <see langword="null"/> in local mode.</summary>
    public string? Directory => _directory;

    /// <summary>The PBKDF2 iterations of new hashes (tests lower it; a stored hash names its own).</summary>
    public int HashIterations { get; set; } = DefaultIterations;

    private ISiteVariables Variables { get; }

    /// <summary>Loads the accounts at a hosted start so the first admin exists (and its generated password is logged) before anyone signs in.</summary>
    /// <param name="stoppingToken">Stops the service.</param>
    /// <param name="accounts">The accounts.</param>
    /// <param name="settings">The editor settings.</param>
    /// <returns>A task.</returns>
    [BackgroundService]
    public static Task Bootstrap(CancellationToken stoppingToken, AccountStore accounts, EditorSettings settings)
    {
        ArgumentNullException.ThrowIfNull(accounts);
        ArgumentNullException.ThrowIfNull(settings);
        if (!accounts.Available || stoppingToken.IsCancellationRequested)
            return Task.CompletedTask;
        System.IO.Directory.CreateDirectory(settings.Engine.ModelRoot!);
        System.IO.Directory.CreateDirectory(settings.Engine.RepoRoot);
        accounts.Settings();
        return Task.CompletedTask;
    }

    // ---------------------------------------------------------------- reads

    /// <summary>The server settings.</summary>
    /// <returns>The settings.</returns>
    public ServerSettings Settings()
    {
        lock (_gate)
            return Document().Settings;
    }

    /// <summary>An account by id, a copy.</summary>
    /// <param name="id">The id.</param>
    /// <returns>The account, or <see langword="null"/>.</returns>
    public AccountRecord? Find(string id)
    {
        lock (_gate)
            return Document().Users.Find(u => u.Id == id)?.Copy();
    }

    /// <summary>Every account, by user name.</summary>
    /// <returns>The accounts.</returns>
    public IReadOnlyList<UserInfo> List()
    {
        lock (_gate)
            return [.. Document().Users.OrderBy(u => u.Username, StringComparer.Ordinal).Select(u => u.ToInfo())];
    }

    /// <summary>The account a presented API key belongs to, when the key exists and its owner is active; updates its last use at most once a minute.</summary>
    /// <param name="secret">The presented key.</param>
    /// <returns>The owner, a copy, or <see langword="null"/>.</returns>
    public AccountRecord? FindByKey(string secret)
    {
        if (!secret.StartsWith("mq_", StringComparison.Ordinal))
            return null;
        var hash = Sha256(secret);
        lock (_gate)
        {
            var document = Document();
            string? keyId = null;
            foreach (var candidate in document.Keys)
            {
                if (FixedEquals(candidate.Hash, hash))
                    keyId = candidate.Id;
            }

            if (document.Keys.Find(k => k.Id == keyId) is not { } key || document.Users.Find(u => u.Id == key.UserId) is not { Status: "active" } owner)
                return null;
            var now = _time.GetUtcNow();
            if (key.LastUsedUtc is not { } used || now - used >= TimeSpan.FromMinutes(1))
            {
                var draft = document.Copy();
                draft.Keys.Find(k => k.Id == keyId)!.LastUsedUtc = now;
                Commit(draft);
            }

            return owner.Copy();
        }
    }

    // ---------------------------------------------------------------- sign-in and passwords

    /// <summary>Checks a user name and password. A pending or blocked account is reported only after the right password.</summary>
    /// <param name="username">The user name, any case.</param>
    /// <param name="password">The password.</param>
    /// <returns>The account (a copy, its last sign-in updated) or the problem.</returns>
    public (AccountRecord? Account, AccountProblem? Problem) SignIn(string? username, string? password)
    {
        var bad = new AccountProblem("bad-credentials", "The user name or password is not right.", StatusCodes.Status401Unauthorized);
        if (string.IsNullOrEmpty(username) || string.IsNullOrEmpty(password))
            return (null, bad);
        string? hash;
        string id;
        lock (_gate)
        {
            var found = Document().Users.Find(u => u.Username == username.Trim().ToLowerInvariant());
            hash = found?.PasswordHash;
            id = found?.Id ?? "";
        }

        // A missing account, or one without a password (waiting on a one-time link), still costs one hash, so the answer time does not
        // say which user names exist; it never signs in, whatever the password.
        var matches = VerifyPassword(password, hash ?? DummyHash);
        if (hash is null || !matches)
            return (null, bad);
        lock (_gate)
        {
            var draft = Document().Copy();
            if (draft.Users.Find(u => u.Id == id) is not { } account || account.PasswordHash is null || account.PasswordHash != hash)
                return (null, bad);
            if (account.Status == "pending")
                return (null, new AccountProblem("account-pending", "Your account is waiting for an administrator's approval.", StatusCodes.Status403Forbidden));
            if (account.Status != "active")
                return (null, new AccountProblem("account-blocked", "This account cannot sign in.", StatusCodes.Status403Forbidden));
            account.LastSignInUtc = _time.GetUtcNow();
            Commit(draft);
            return (account.Copy(), null);
        }
    }

    /// <summary>Changes an account's own password; needs the current one. Clears the forced change and changes the security stamp.</summary>
    /// <param name="id">The account.</param>
    /// <param name="current">The current password.</param>
    /// <param name="next">The new password.</param>
    /// <returns>The account (a copy) or the problem.</returns>
    public (AccountRecord? Account, AccountProblem? Problem) ChangePassword(string id, string? current, string? next)
    {
        if (PasswordProblem(next) is { } weak)
            return (null, weak);
        var hash = Find(id)?.PasswordHash;
        if (hash is null || string.IsNullOrEmpty(current) || !VerifyPassword(current, hash))
            return (null, new AccountProblem("wrong-password", "The current password is not right.", StatusCodes.Status403Forbidden));
        var nextHash = HashPassword(next!);
        lock (_gate)
        {
            var draft = Document().Copy();
            if (draft.Users.Find(u => u.Id == id) is not { } account || account.PasswordHash != hash)
                return (null, new AccountProblem("wrong-password", "The current password is not right.", StatusCodes.Status403Forbidden));
            account.PasswordHash = nextHash;
            account.MustChangePassword = false;
            account.SecurityStamp = NewStamp();
            Commit(draft);
            DeleteBootstrapFile(account);
            return (account.Copy(), null);
        }
    }

    /// <summary>Sets a password with a one-time link: uses the link up, clears the forced change, changes the stamp.</summary>
    /// <param name="token">The link's token.</param>
    /// <param name="password">The new password.</param>
    /// <returns>The account (a copy) or the problem.</returns>
    public (AccountRecord? Account, AccountProblem? Problem) AcceptInvite(string? token, string? password)
    {
        var invalid = new AccountProblem("invalid-link", "This link has expired or was already used.", StatusCodes.Status410Gone);
        if (string.IsNullOrEmpty(token))
            return (null, invalid);
        if (PasswordProblem(password) is { } weak)
            return (null, weak);
        var tokenHash = Sha256(token);
        var hash = HashPassword(password!);
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            var draft = Document().Copy();
            AccountRecord? account = null;
            foreach (var user in draft.Users)
            {
                if (user.InviteHash is { } invite && FixedEquals(invite, tokenHash))
                    account = user;
            }

            // Only an active account's link works: a pending or blocked one sets no password and starts no session.
            if (account is null || account.InviteExpiresUtc is not { } expires || expires <= now || account.Status != "active")
                return (null, invalid);
            account.PasswordHash = hash;
            account.InviteHash = null;
            account.InviteExpiresUtc = null;
            account.MustChangePassword = false;
            account.SecurityStamp = NewStamp();
            account.LastSignInUtc = now;
            Commit(draft);
            return (account.Copy(), null);
        }
    }

    /// <summary>Whether a one-time link token is one that still works (for the page that asks for the password).</summary>
    /// <param name="token">The token.</param>
    /// <returns><see langword="true"/> when it can still be used.</returns>
    public bool IsLinkValid(string token)
    {
        var tokenHash = Sha256(token);
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            return Document().Users.Exists(u => u.InviteHash is { } invite && FixedEquals(invite, tokenHash) && u.InviteExpiresUtc > now && u.Status == "active");
        }
    }

    // ---------------------------------------------------------------- accounts admins manage

    /// <summary>Records a sign-up request: a pending viewer with the password it chose.</summary>
    /// <param name="displayName">The name shown.</param>
    /// <param name="username">The user name.</param>
    /// <param name="email">The email (required).</param>
    /// <param name="password">The password.</param>
    /// <returns>The problem, or <see langword="null"/> when recorded.</returns>
    public AccountProblem? RequestAccount(string? displayName, string? username, string? email, string? password)
    {
        if (string.IsNullOrWhiteSpace(email))
            return InvalidEmail();
        if (Fields(username, displayName, email) is { } problem)
            return problem;
        if (PasswordProblem(password) is { } weak)
            return weak;
        var hash = HashPassword(password!);
        lock (_gate)
        {
            if (Taken(username!))
                return UsernameTaken();
            var draft = Document().Copy();
            draft.Users.Add(NewAccount(username!, displayName!, email, "viewer", "pending", hash));
            Commit(draft);
            return null;
        }
    }

    /// <summary>Adds an active account with a one-time link or a temporary password.</summary>
    /// <param name="username">The user name.</param>
    /// <param name="displayName">The name shown.</param>
    /// <param name="email">The email, or <see langword="null"/>.</param>
    /// <param name="role">The role.</param>
    /// <param name="credential"><c>link</c> or <c>password</c>.</param>
    /// <param name="linkBase">The site's origin, for the link.</param>
    /// <returns>The account with its credential, or the problem.</returns>
    public (UserCredential? Created, AccountProblem? Problem) Create(string? username, string? displayName, string? email, string? role, string? credential,
        string linkBase)
    {
        if (Fields(username, displayName, email) is { } problem)
            return (null, problem);
        if (!IsRole(role))
            return (null, BadRequest("role must be viewer, editor or admin."));
        if (credential is not ("link" or "password"))
            return (null, BadRequest("credential must be link or password."));
        string? password = credential == "password" ? RandomNumberGenerator.GetString("abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789", 20) : null;
        var hash = password is null ? null : HashPassword(password);
        lock (_gate)
        {
            if (Taken(username!))
                return (null, UsernameTaken());
            var account = NewAccount(username!, displayName!, email, role!, "active", hash);
            account.MustChangePassword = password is not null;
            var link = password is null ? NewLink(account, linkBase) : null;
            var draft = Document().Copy();
            draft.Users.Add(account);
            Commit(draft);
            return (new UserCredential(account.ToInfo(), link, password), null);
        }
    }

    /// <summary>Changes an account's role, name or email, or blocks or unblocks it. Never leaves the server without an active admin.</summary>
    /// <param name="id">The account.</param>
    /// <param name="role">The new role, or <see langword="null"/>.</param>
    /// <param name="displayName">The new name, or <see langword="null"/>.</param>
    /// <param name="email">Whether <paramref name="newEmail"/> is set.</param>
    /// <param name="newEmail">The new email (<see langword="null"/> clears it).</param>
    /// <param name="blocked">Block or unblock, or <see langword="null"/>.</param>
    /// <returns>The account and what changed (<c>role</c>, <c>profile</c>, <c>blocked</c>), or the problem.</returns>
    public (UserInfo? User, string? Reason, AccountProblem? Problem) Update(string id, string? role, string? displayName, bool email, string? newEmail, bool? blocked)
    {
        if (role is not null && !IsRole(role))
            return (null, null, BadRequest("role must be viewer, editor or admin."));
        if (displayName is not null && displayName.Trim() is not { Length: >= 1 and <= 100 })
            return (null, null, BadRequest("displayName must be 1 to 100 characters."));
        if (email && newEmail is not null && !IsEmail(newEmail))
            return (null, null, InvalidEmail());
        lock (_gate)
        {
            var draft = Document().Copy();
            if (draft.Users.Find(u => u.Id == id) is not { } account)
                return (null, null, NotFound(id));
            string? reason = null;
            if (displayName is not null || email)
            {
                account.DisplayName = displayName?.Trim() ?? account.DisplayName;
                account.Email = email ? newEmail?.Trim() : account.Email;
                reason = "profile";
            }

            if (role is not null && role != account.Role)
            {
                account.Role = role;
                reason = "role";
            }

            if (blocked == true && account.Status != "blocked")
            {
                account.Status = "blocked";
                account.SecurityStamp = NewStamp();
                reason = "blocked";
            }
            else if (blocked == false && account.Status == "blocked")
            {
                account.Status = "active";
                reason ??= "profile";
            }

            if (TakesLastAdmin(draft))
                return (null, null, LastAdmin());
            Commit(draft);
            return (account.ToInfo(), reason, null);
        }
    }

    /// <summary>Deletes an account (or rejects a sign-up request) and its API keys. Never the last active admin.</summary>
    /// <param name="id">The account.</param>
    /// <returns>The deleted account's user name, or the problem.</returns>
    public (string? Username, AccountProblem? Problem) Delete(string id)
    {
        lock (_gate)
        {
            var draft = Document().Copy();
            if (draft.Users.Find(u => u.Id == id) is not { } account)
                return (null, NotFound(id));
            draft.Users.Remove(account);
            draft.Keys.RemoveAll(k => k.UserId == id);
            if (TakesLastAdmin(draft))
                return (null, LastAdmin());
            Commit(draft);
            return (account.Username, null);
        }
    }

    /// <summary>Gives an account a new one-time link: clears its password, replaces an earlier link and ends its sessions.</summary>
    /// <param name="id">The account.</param>
    /// <param name="linkBase">The site's origin, for the link.</param>
    /// <returns>The account with its link, or the problem.</returns>
    public (UserCredential? Link, AccountProblem? Problem) NewLink(string id, string linkBase)
    {
        lock (_gate)
        {
            var draft = Document().Copy();
            if (draft.Users.Find(u => u.Id == id) is not { } account)
                return (null, NotFound(id));
            if (account.Status == "pending")
                return (null, new AccountProblem("account-pending", "Approve the account first.", StatusCodes.Status409Conflict));
            account.PasswordHash = null;
            account.MustChangePassword = false;
            account.SecurityStamp = NewStamp();
            var link = NewLink(account, linkBase);
            if (TakesLastAdmin(draft))
                return (null, LastAdmin());
            Commit(draft);
            return (new UserCredential(account.ToInfo(), link, null), null);
        }
    }

    /// <summary>Approves a sign-up request with a role.</summary>
    /// <param name="id">The account.</param>
    /// <param name="role">The role.</param>
    /// <returns>The account, or the problem.</returns>
    public (UserInfo? User, AccountProblem? Problem) Approve(string id, string? role)
    {
        if (!IsRole(role))
            return (null, BadRequest("role must be viewer, editor or admin."));
        lock (_gate)
        {
            var draft = Document().Copy();
            if (draft.Users.Find(u => u.Id == id) is not { } account)
                return (null, NotFound(id));
            if (account.Status != "pending")
                return (null, new AccountProblem("not-pending", "This account is not waiting for approval.", StatusCodes.Status409Conflict));
            account.Status = "active";
            account.Role = role!;
            Commit(draft);
            return (account.ToInfo(), null);
        }
    }

    // ---------------------------------------------------------------- API keys and settings

    /// <summary>An account's API keys, newest first.</summary>
    /// <param name="userId">The owner.</param>
    /// <returns>The keys.</returns>
    public IReadOnlyList<ApiKeyInfo> Keys(string userId)
    {
        lock (_gate)
        {
            return [.. Document().Keys.Where(k => k.UserId == userId).OrderByDescending(k => k.CreatedUtc).ThenByDescending(k => k.Id, StringComparer.Ordinal)
                .Select(k => k.ToInfo())];
        }
    }

    /// <summary>Makes an API key: <c>mq_</c> and 32 random bytes in base64url, shown once.</summary>
    /// <param name="userId">The owner.</param>
    /// <param name="name">What it is for, 1 to 64 characters.</param>
    /// <returns>The key with its secret, or the problem.</returns>
    public (ApiKeyCreated? Created, AccountProblem? Problem) CreateKey(string userId, string? name)
    {
        if (name?.Trim() is not { Length: >= 1 and <= 64 } trimmed)
            return (null, BadRequest("name must be 1 to 64 characters."));
        var secret = "mq_" + Base64Url(RandomNumberGenerator.GetBytes(32));
        lock (_gate)
        {
            var key = new ApiKeyRecord
            {
                Id = _ids.NewId(),
                UserId = userId,
                Name = trimmed,
                Prefix = secret[..8],
                Hash = Sha256(secret),
                CreatedUtc = _time.GetUtcNow(),
            };
            var draft = Document().Copy();
            draft.Keys.Add(key);
            Commit(draft);
            return (new ApiKeyCreated(key.ToInfo(), secret), null);
        }
    }

    /// <summary>Deletes one of an account's own keys.</summary>
    /// <param name="userId">The owner.</param>
    /// <param name="id">The key.</param>
    /// <returns><see langword="true"/> when it was there.</returns>
    public bool DeleteKey(string userId, string id)
    {
        lock (_gate)
        {
            var draft = Document().Copy();
            if (draft.Keys.RemoveAll(k => k.Id == id && k.UserId == userId) == 0)
                return false;
            Commit(draft);
            return true;
        }
    }

    /// <summary>Saves the server settings.</summary>
    /// <param name="settings">The settings.</param>
    public void SaveSettings(ServerSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);
        lock (_gate)
        {
            var draft = Document().Copy();
            draft.Settings = settings;
            Commit(draft);
        }
    }

    // ---------------------------------------------------------------- hashing

    /// <summary>Hashes a password: <c>pbkdf2-sha256$&lt;iterations&gt;$&lt;salt&gt;$&lt;hash&gt;</c>, 16-byte salt, 32-byte hash, base64.</summary>
    /// <param name="password">The password.</param>
    /// <returns>The versioned hash string.</returns>
    public string HashPassword(string password)
    {
        ArgumentNullException.ThrowIfNull(password);
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(Encoding.UTF8.GetBytes(password), salt, HashIterations, HashAlgorithmName.SHA256, 32);
        return string.Join('$', HashScheme, HashIterations.ToString(System.Globalization.CultureInfo.InvariantCulture), Convert.ToBase64String(salt),
            Convert.ToBase64String(hash));
    }

    /// <summary>Whether a password matches a stored hash (compared in fixed time).</summary>
    /// <param name="password">The password.</param>
    /// <param name="stored">The stored hash string.</param>
    /// <returns><see langword="true"/> when it matches.</returns>
    public static bool VerifyPassword(string password, string stored)
    {
        ArgumentNullException.ThrowIfNull(password);
        var parts = (stored ?? "").Split('$');
        if (parts.Length != 4 || parts[0] != HashScheme || !int.TryParse(parts[1], System.Globalization.NumberStyles.None,
                System.Globalization.CultureInfo.InvariantCulture, out var iterations) || iterations < 1)
            return false;
        try
        {
            var salt = Convert.FromBase64String(parts[2]);
            var expected = Convert.FromBase64String(parts[3]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(Encoding.UTF8.GetBytes(password), salt, iterations, HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch (FormatException)
        {
            return false;
        }
    }

    /// <summary>The SHA-256 of a secret as lowercase hex.</summary>
    /// <param name="secret">The secret.</param>
    /// <returns>The hash.</returns>
    public static string Sha256(string secret) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));

    /// <summary>The problem with a new password, or <see langword="null"/> when it is long enough.</summary>
    /// <param name="password">The password.</param>
    /// <returns>The problem.</returns>
    public static AccountProblem? PasswordProblem(string? password) => password is { Length: >= MinPasswordLength }
        ? null
        : new AccountProblem("weak-password", $"A password needs at least {MinPasswordLength} characters.", StatusCodes.Status422UnprocessableEntity);

    // ---------------------------------------------------------------- internals

    private string DummyHash => _dummy ??= HashPassword("not a password of anyone");

    private string? _dummy;

    private AccountsDocument Document()
    {
        if (_document is not null)
            return _document;
        if (_directory is null)
            throw new InvalidOperationException("Local mode has no accounts.");
        var path = Path.Combine(_directory, "accounts.json");
        var document = File.Exists(path)
            ? JsonSerializer.Deserialize<AccountsDocument>(File.ReadAllBytes(path), FileOptions) ?? new AccountsDocument()
            : new AccountsDocument();
        if (document.Users.Count == 0)
            AddFirstAdmin(document);
        else
            _document = document;
        return _document!;
    }

    private void AddFirstAdmin(AccountsDocument document)
    {
        var given = Variables.Get(EditorSettings.AdminPasswordVariable);
        var password = given.Length > 0 ? given : Base64Url(RandomNumberGenerator.GetBytes(18));
        var admin = NewAccount("admin", "Administrator", null, "admin", "active", HashPassword(password));
        document.Users.Add(admin);
        if (given.Length == 0)
        {
            admin.MustChangePassword = true;
            System.IO.Directory.CreateDirectory(_directory!);
            var file = Path.Combine(_directory!, BootstrapPasswordFile);
            WriteOwnerOnly(file, Encoding.UTF8.GetBytes(password + "\n"));
            Commit(document);
            _logger.LogWarning("maquettiste: made the first account, user name 'admin', with the password {Password} (also in {File}). Sign in and " +
                "change it now; set MAQUETTISTE_ADMIN_PASSWORD to choose it instead.", password, file);
            return;
        }

        Commit(document);
    }

    private void DeleteBootstrapFile(AccountRecord account)
    {
        if (account.Username != "admin" || _directory is null)
            return;
        var file = Path.Combine(_directory, BootstrapPasswordFile);
        if (File.Exists(file))
            File.Delete(file);
    }

    /// <summary>
    /// Writes a changed copy of the accounts (a temporary file, then a move) and only then makes it the one in memory, so a failed write
    /// leaves memory as the file still says. Called under the lock.
    /// </summary>
    private void Commit(AccountsDocument draft)
    {
        System.IO.Directory.CreateDirectory(_directory!);
        var path = Path.Combine(_directory!, "accounts.json");
        var temp = path + ".tmp";
        WriteOwnerOnly(temp, JsonSerializer.SerializeToUtf8Bytes(draft, FileOptions));
        File.Move(temp, path, overwrite: true);
        _document = draft;
    }

    /// <summary>Writes a new file that only its owner can read and write from the moment it exists (Linux and macOS).</summary>
    private static void WriteOwnerOnly(string path, byte[] bytes)
    {
        File.Delete(path);
        var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write, Share = FileShare.None };
        if (!OperatingSystem.IsWindows())
            options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        using var stream = new FileStream(path, options);
        stream.Write(bytes);
        stream.Flush(flushToDisk: true);
    }

    private AccountRecord NewAccount(string username, string displayName, string? email, string role, string status, string? hash) => new()
    {
        Id = _ids.NewId(),
        Username = username.Trim().ToLowerInvariant(),
        DisplayName = displayName.Trim(),
        Email = string.IsNullOrWhiteSpace(email) ? null : email.Trim(),
        Role = role,
        Status = status,
        PasswordHash = hash,
        SecurityStamp = NewStamp(),
        CreatedUtc = _time.GetUtcNow(),
    };

    private string NewLink(AccountRecord account, string linkBase)
    {
        var token = Base64Url(RandomNumberGenerator.GetBytes(32));
        account.InviteHash = Sha256(token);
        account.InviteExpiresUtc = _time.GetUtcNow() + LinkLifetime;
        return linkBase.TrimEnd('/') + "/invite/" + token;
    }

    private bool Taken(string username) => Document().Users.Exists(u => u.Username == username.Trim().ToLowerInvariant());

    /// <summary>The admins who can act: active and with a password (an admin waiting on a one-time link cannot sign in yet).</summary>
    private static int UsableAdmins(AccountsDocument document) => document.Users.Count(u => u is { Role: "admin", Status: "active", PasswordHash: not null });

    /// <summary>Whether a changed copy leaves no usable admin when the accounts in memory still have one.</summary>
    private bool TakesLastAdmin(AccountsDocument draft) => UsableAdmins(draft) == 0 && UsableAdmins(_document!) > 0;

    private static AccountProblem? Fields(string? username, string? displayName, string? email)
    {
        if (username?.Trim().ToLowerInvariant() is not { Length: >= 3 and <= 64 } name || name.AsSpan().ContainsAnyExcept("abcdefghijklmnopqrstuvwxyz0123456789._-"))
        {
            return new AccountProblem("invalid-username", "A user name has 3 to 64 letters, digits, dots, dashes or underscores.",
                StatusCodes.Status422UnprocessableEntity);
        }

        if (displayName?.Trim() is not { Length: >= 1 and <= 100 })
            return BadRequest("displayName must be 1 to 100 characters.");
        return string.IsNullOrWhiteSpace(email) || IsEmail(email) ? null : InvalidEmail();
    }

    private static bool IsEmail(string email)
    {
        var value = email.Trim();
        var at = value.IndexOf('@', StringComparison.Ordinal);
        return value.Length <= 254 && at > 0 && at == value.LastIndexOf('@') && at < value.Length - 1 && !value.Any(char.IsWhiteSpace);
    }

    private static bool IsRole(string? role) => role is not null && Array.IndexOf(Roles, role) >= 0;

    private static bool FixedEquals(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(a), Encoding.ASCII.GetBytes(b));

    private static string NewStamp() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16));

    private static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static AccountProblem BadRequest(string title) => new("bad-request", title, StatusCodes.Status400BadRequest);

    private static AccountProblem InvalidEmail() => new("invalid-email", "That is not an email address.", StatusCodes.Status422UnprocessableEntity);

    private static AccountProblem UsernameTaken() => new("username-taken", "That user name is taken.", StatusCodes.Status409Conflict);

    private static AccountProblem LastAdmin() => new("last-admin", "The server needs at least one active admin.", StatusCodes.Status409Conflict);

    private static AccountProblem NotFound(string id) => new("not-found", $"No account has the id {id}.", StatusCodes.Status404NotFound);
}

/// <summary>
/// Who saved what through this server, in memory only (hosted mode): the gate names the signed-in account for the request's flow
/// (<see cref="Current"/>), <see cref="EditorEvents"/> reads it for <c>model.changed</c>'s <c>by</c> and records it per element, and a
/// save conflict names the last saver (<c>savedBy</c>).
/// </summary>
public sealed class SaveAuthors
{
    private readonly ConcurrentDictionary<string, string> _last = new(StringComparer.Ordinal);

    /// <summary>The display name of the hosted account whose request runs in this flow, or <see langword="null"/>.</summary>
    public static AsyncLocal<string?> Current { get; } = new();

    /// <summary>Records the saver of the elements of a change.</summary>
    /// <param name="ids">The changed and deleted element ids.</param>
    /// <param name="name">The display name.</param>
    public void Record(IEnumerable<string> ids, string name)
    {
        ArgumentNullException.ThrowIfNull(ids);
        foreach (var id in ids)
            _last[id] = name;
    }

    /// <summary>Forgets the saver of elements changed some other way (on disk, by the CLI).</summary>
    /// <param name="ids">The element ids.</param>
    public void Forget(IEnumerable<string> ids)
    {
        ArgumentNullException.ThrowIfNull(ids);
        foreach (var id in ids)
            _last.TryRemove(id, out _);
    }

    /// <summary>The display name of the last account that saved an element through this server, when known.</summary>
    /// <param name="id">The element id.</param>
    /// <returns>The name, or <see langword="null"/>.</returns>
    public string? SavedBy(string? id) => id is not null && _last.TryGetValue(id, out var name) ? name : null;
}
