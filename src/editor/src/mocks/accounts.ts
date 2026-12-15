// The mock's hosted mode (`?mock=hosted`, with `role-viewer` or `role-editor` to sign in as that role; admin otherwise): the
// session in hosted shape, the person's own password and API keys, the administrator's user list with sign-up requests, and the
// server settings, all in memory. Local mode answers every one of these with 404 `not-hosted`, as the host does.
import { http as rawHttp, HttpResponse, type HttpHandler } from "msw";
import { newId } from "@/lib/ids";
import type { Problem, Role } from "@/api/types";
import type { ApiKeyInfo, ServerSettings, UserCredential, UserInfo } from "@/api/accounts";
import type { MockBackend } from "./backend";

type Json = Record<string, unknown>;
const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2 };
const ME = "01M3P4Q5R6S7T8V9W0X1Y2Z3A4";

const user = (id: string, username: string, displayName: string, role: Role, extra: Partial<UserInfo> = {}): UserInfo => ({
  id,
  username,
  displayName,
  email: `${username}@example.com`,
  role,
  status: "active",
  mustChangePassword: false,
  linkExpiresUtc: null,
  createdUtc: "2026-12-01T09:00:00Z",
  lastSignInUtc: "2026-12-13T16:20:00Z",
  ...extra,
});

export class MockAccounts {
  readonly users: UserInfo[];
  readonly keys: ApiKeyInfo[] = [];
  settings: ServerSettings = { signUpRequests: false, assistantForViewers: true, generationWrites: false };
  password = "correct horse battery";
  readonly meId = ME;

  constructor(
    readonly hosted: boolean,
    role: Role,
  ) {
    this.users = [
      user(ME, role === "admin" ? "admin" : "dana", role === "admin" ? "Administrator" : "Dana Reyes", role),
      user("01M3P4Q5R6S7T8V9W0X1Y2Z3A5", "alex", "Alex Moreau", "editor"),
      user("01M3P4Q5R6S7T8V9W0X1Y2Z3A6", "sam", "Sam Okafor", "viewer", {
        status: "pending",
        createdUtc: "2026-12-13T08:30:00Z",
        lastSignInUtc: null,
      }),
    ];
  }

  get me(): UserInfo {
    return this.users.find((u) => u.id === ME)!;
  }
}

function problem(status: number, code: Problem["code"], title: string): HttpResponse<Problem> {
  return HttpResponse.json({ type: "about:blank", title, status, code } as Problem, { status, headers: { "Content-Type": "application/problem+json" } });
}

export function accountHandlers(backend: MockBackend, baseUrl = ""): HttpHandler[] {
  const acc = backend.accounts;
  const url = (path: string) => `${baseUrl}${path}`;
  const guard = (need: Role | null): HttpResponse<Problem> | null => {
    if (!acc.hosted) return problem(404, "not-hosted", "This is not a hosted server.");
    if (need && RANK[acc.me.role] < RANK[need]) return problem(403, "forbidden", `This needs the ${need} role; you are signed in as ${acc.me.role}.`);
    return null;
  };
  const body = async (request: Request): Promise<Json> => ((await request.json().catch(() => ({}))) ?? {}) as Json;
  const changed = (reason: string) => backend.realtime.publish("session.changed", { reason: reason as never });
  const find = (id: unknown) => acc.users.find((u) => u.id === id);
  const admins = () => acc.users.filter((u) => u.role === "admin" && u.status === "active").length;
  const issue = (u: UserInfo, how: "link" | "password"): UserCredential => {
    if (how === "link") {
      u.linkExpiresUtc = new Date(Date.now() + 7 * 86_400_000).toISOString();
      return { user: u, link: `https://maquettiste.example.com/invite/${newId().toLowerCase()}`, password: null };
    }
    u.mustChangePassword = true;
    return { user: u, link: null, password: `temp-${newId().slice(-10).toLowerCase()}` };
  };

  return [
    rawHttp.post(url("/api/account/password"), async ({ request }) => {
      const denied = guard("viewer");
      if (denied) return denied;
      const b = await body(request);
      if (b.current !== acc.password) return problem(403, "wrong-password", "The current password is not right.");
      if (typeof b.next !== "string" || b.next.length < 12) return problem(422, "weak-password", "Use at least 12 characters.");
      if (b.confirm !== undefined && b.confirm !== b.next) return problem(400, "passwords-differ", "The two passwords differ.");
      acc.password = b.next;
      return HttpResponse.json(sessionOf(backend));
    }),
    rawHttp.get(url("/api/account/keys"), () => guard("viewer") ?? HttpResponse.json(acc.keys)),
    rawHttp.post(url("/api/account/keys"), async ({ request }) => {
      const denied = guard("viewer");
      if (denied) return denied;
      const b = await body(request);
      if (typeof b.name !== "string" || !b.name.trim()) return problem(400, "bad-request", "Name the key.");
      const secret = `mq_${(newId() + newId()).slice(0, 43)}`;
      const key: ApiKeyInfo = { id: newId(), name: b.name.trim(), prefix: secret.slice(0, 8), createdUtc: new Date().toISOString(), lastUsedUtc: null };
      acc.keys.push(key);
      return HttpResponse.json({ key, secret }, { status: 201 });
    }),
    rawHttp.delete(url("/api/account/keys/:id"), ({ params }) => {
      const denied = guard("viewer");
      if (denied) return denied;
      const at = acc.keys.findIndex((k) => k.id === params.id);
      if (at < 0) return problem(404, "not-found", "No such key.");
      acc.keys.splice(at, 1);
      return new HttpResponse(null, { status: 204 });
    }),
    rawHttp.get(url("/api/users"), () => guard("admin") ?? HttpResponse.json(acc.users)),
    rawHttp.post(url("/api/users"), async ({ request }) => {
      const denied = guard("admin");
      if (denied) return denied;
      const b = await body(request);
      const username = String(b.username ?? "").toLowerCase();
      if (!/^[a-z0-9._-]{3,64}$/.test(username))
        return problem(422, "invalid-username", "A username has 3 to 64 characters: letters, digits, dot, dash and underscore.");
      if (acc.users.some((u) => u.username === username)) return problem(409, "username-taken", "That username is taken.");
      const created = user(newId(), username, String(b.displayName ?? username), (b.role as Role) ?? "viewer", {
        email: typeof b.email === "string" && b.email ? b.email : null,
        lastSignInUtc: null,
        createdUtc: new Date().toISOString(),
      });
      acc.users.push(created);
      return HttpResponse.json(issue(created, b.credential === "password" ? "password" : "link"), { status: 201 });
    }),
    rawHttp.patch(url("/api/users/:id"), async ({ params, request }) => {
      const denied = guard("admin");
      if (denied) return denied;
      const target = find(params.id);
      if (!target) return problem(404, "not-found", "No such user.");
      const b = await body(request);
      const losesAdmin = target.role === "admin" && target.status === "active" && (b.role && b.role !== "admin" ? true : b.blocked === true);
      if (losesAdmin && admins() <= 1) return problem(409, "last-admin", "There must be at least one administrator.");
      if (typeof b.role === "string") target.role = b.role as Role;
      if (typeof b.displayName === "string") target.displayName = b.displayName;
      if (b.email !== undefined) target.email = (b.email as string | null) || null;
      if (typeof b.blocked === "boolean") target.status = b.blocked ? "blocked" : "active";
      if (target.id === ME) {
        backend.assist.canApply = target.role !== "viewer";
        changed("role");
      }
      return HttpResponse.json(target);
    }),
    rawHttp.delete(url("/api/users/:id"), ({ params }) => {
      const denied = guard("admin");
      if (denied) return denied;
      const target = find(params.id);
      if (!target) return problem(404, "not-found", "No such user.");
      if (target.role === "admin" && target.status === "active" && admins() <= 1)
        return problem(409, "last-admin", "There must be at least one administrator.");
      acc.users.splice(acc.users.indexOf(target), 1);
      return new HttpResponse(null, { status: 204 });
    }),
    rawHttp.post(url("/api/users/:id/link"), ({ params }) => {
      const denied = guard("admin");
      if (denied) return denied;
      const target = find(params.id);
      if (!target) return problem(404, "not-found", "No such user.");
      return HttpResponse.json(issue(target, "link"));
    }),
    rawHttp.post(url("/api/users/:id/approve"), async ({ params, request }) => {
      const denied = guard("admin");
      if (denied) return denied;
      const target = find(params.id);
      if (!target) return problem(404, "not-found", "No such user.");
      if (target.status !== "pending") return problem(409, "not-pending", "That account is not waiting for approval.");
      const b = await body(request);
      target.status = "active";
      target.role = (b.role as Role) ?? "viewer";
      return HttpResponse.json(target);
    }),
    rawHttp.get(url("/api/server/settings"), () => guard("admin") ?? HttpResponse.json(acc.settings)),
    rawHttp.put(url("/api/server/settings"), async ({ request }) => {
      const denied = guard("admin");
      if (denied) return denied;
      const b = await body(request);
      acc.settings = {
        signUpRequests: b.signUpRequests === true,
        assistantForViewers: b.assistantForViewers !== false,
        generationWrites: b.generationWrites === true,
      };
      backend.assist.canApply = acc.me.role !== "viewer";
      changed("settings");
      return HttpResponse.json(acc.settings);
    }),
  ];
}

/** GET /api/session: local mode as today; hosted mode with the account and the server's settings. */
export function sessionOf(backend: MockBackend) {
  const acc = backend.accounts;
  if (!acc.hosted)
    return {
      user: { name: "local", displayName: "Local developer", role: backend.role, id: null, email: null, mustChangePassword: false },
      via: "local" as const,
      mode: "local" as const,
      server: null,
    };
  const me = acc.me;
  return {
    user: { name: me.username, displayName: me.displayName, role: me.role, id: me.id, email: me.email, mustChangePassword: false },
    via: "cookie" as const,
    mode: "hosted" as const,
    server: acc.settings,
  };
}
