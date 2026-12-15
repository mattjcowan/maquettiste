// The editor's HTTP client: openapi-fetch over the generated `paths` (phase2-design.md 4.3).
//
// - Every POST, PUT, PATCH and DELETE carries `Content-Type: application/json`: the sign-in gate
//   refuses a POST or PUT under /api/ with any other type (415), which is part of the forgery
//   defence of the credential-less local mode. Bodies are always JSON (an empty POST sends `{}`).
// - `application/problem+json` answers become a thrown ApiProblem, typed by its stable `code`.
// - Any other non-JSON answer from /api/ is an error (the host's SPA fallback answers an unknown
//   /api/ path with index.html), except `text/x-diff` from getPlanDiff.
// - Engine outcome records (SaveResult, BatchResult, SettingsSaveResult) are data at any status.
import createClient, { type Client, type Middleware } from "openapi-fetch";
import type { paths, Problem, ProblemCode } from "./types";
import { scopedUrl, snapshotScope } from "./snapshotScope";
import { viewerRefused } from "./viewerGuard";

export class ApiProblem extends Error {
  readonly status: number;
  readonly code: ProblemCode | "unknown";
  readonly problem: Problem | null;
  constructor(status: number, problem: Problem | null, fallback?: string) {
    super(problem?.title ?? fallback ?? `HTTP ${status}`);
    this.name = "ApiProblem";
    this.status = status;
    this.code = problem?.code ?? "unknown";
    this.problem = problem;
  }
}

/** An answer that is not the JSON (or diff) the contract promises, such as the SPA's index.html. */
export class ApiUnexpectedResponse extends Error {
  readonly status: number;
  readonly contentType: string;
  constructor(url: string, status: number, contentType: string) {
    super(`Unexpected ${contentType || "untyped"} answer (HTTP ${status}) from ${new URL(url, "http://x").pathname}`);
    this.name = "ApiUnexpectedResponse";
    this.status = status;
    this.contentType = contentType;
  }
}

const JSON_TYPE = /^application\/(?:[\w.+-]+\+)?json\b/i;

export function isProblemResponse(contentType: string | null): boolean {
  return !!contentType && /^application\/problem\+json\b/i.test(contentType);
}

/** Listeners told about every ApiProblem the client throws (the shell shows 401 as "signed out"). */
type ProblemListener = (problem: ApiProblem) => void;
const problemListeners = new Set<ProblemListener>();
export function onApiProblem(listener: ProblemListener): () => void {
  problemListeners.add(listener);
  return () => problemListeners.delete(listener);
}

// Hosted mode: once a session read in this page said "hosted", a 401 means the session ended (account blocked or deleted,
// password changed, cookie expired). The page then navigates to where it is, and the server answers with its sign-in page.
// Only after a successful session read, and only once per page, so a page that cannot read its session never loops.
// Never while something would be lost: unsaved drafts (the leave check sync.ts registers) or anything a beforeunload
// listener warns about (template buffers, table changes); the "signed out" banner shows then, as it does in local mode.
// A 403 (a role that cannot do something) never leaves the page.
let hostedSession = false;
let leavingForSignIn = false;
const assignLocation = (url: string) => window.location.assign(url);
let navigateTo: (url: string) => void = assignLocation;
const alwaysLeave = () => true;
let mayLeave: () => boolean = alwaysLeave;

/** Records the mode a session read answered (endpoints.getSession). */
export function noteSessionMode(mode: string): void {
  hostedSession = mode === "hosted";
}

/** Whether this page signed in to a hosted server. */
export function isHostedSession(): boolean {
  return hostedSession;
}

/** Whether the page is on its way to the sign-in page (no banner is needed then). */
export function isLeavingForSignIn(): boolean {
  return leavingForSignIn;
}

/** Registers what must hold before the page may leave for sign-in (no unsaved drafts); returns the unregister. */
export function setSignInLeaveCheck(check: () => boolean): () => void {
  mayLeave = check;
  return () => {
    if (mayLeave === check) mayLeave = alwaysLeave;
  };
}

/** Whether a beforeunload listener would warn: asked with a synthetic event, so no prompt is ever shown. */
function pageWouldWarn(): boolean {
  const probe = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(probe);
  return probe.defaultPrevented;
}

/**
 * Hosted mode: goes to the sign-in page with a full navigation, once, unless that would lose unsaved work. Does nothing in
 * local mode. Returns whether the page is leaving.
 */
export function goToSignIn(): boolean {
  if (!hostedSession) return false;
  if (leavingForSignIn) return true;
  if (!mayLeave() || pageWouldWarn()) return false;
  leavingForSignIn = true;
  navigateTo(window.location.pathname + window.location.search);
  return true;
}

/** Tests: replaces the navigation (the real one without an argument) and forgets the mode, the leave check and a departure. */
export function resetSignInNavigation(navigate: (url: string) => void = assignLocation): void {
  navigateTo = navigate;
  hostedSession = false;
  leavingForSignIn = false;
  mayLeave = alwaysLeave;
}

/** The refusal the sign-in gate would answer for a request that a snapshot cannot serve, raised before it leaves the page. */
export function snapshotRefusal(kind: "unsupported" | "read-only" | string, id: string): ApiProblem {
  const readOnly = kind === "read-only";
  const problem: Problem = {
    type: "about:blank",
    status: readOnly ? 409 : 400,
    code: readOnly ? "snapshot-read-only" : "snapshot-unsupported",
    title: readOnly
      ? `Snapshot ${id} is read-only; go back to the working model to edit, or restore the snapshot.`
      : `This view is not available for a snapshot; it answers for the working model only.`,
  };
  return new ApiProblem(problem.status, problem);
}

/** The refusal a viewer's write meets before it leaves the page. */
function viewerRefusal(): ApiProblem {
  const problem: Problem = {
    type: "about:blank",
    status: 403,
    code: "forbidden",
    title: "You have viewing rights only; an administrator can give you editing rights.",
  };
  return new ApiProblem(403, problem);
}

const contract: Middleware = {
  async onRequest({ request }) {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
      request.headers.set("Content-Type", "application/json");
    }
    request.headers.set("Accept", "application/json, application/problem+json, text/x-diff, text/csv");
    // A viewer's writes are refused here too; the server says the same (403).
    if (viewerRefused(request.method, new URL(request.url, "http://x").pathname)) throw viewerRefusal();
    // As of a snapshot: its reads carry ?snapshot=, the rest is refused here (snapshotScope.ts).
    const id = snapshotScope();
    if (!id) return request;
    const scoped = scopedUrl(request.method, request.url, id);
    if (scoped.refused) throw snapshotRefusal(scoped.refused, id);
    if (scoped.url === request.url) return request;
    const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.text();
    return new Request(scoped.url, { method: request.method, headers: request.headers, body, signal: request.signal });
  },
  async onResponse({ request, response }) {
    const contentType = response.headers.get("Content-Type") ?? "";
    if (isProblemResponse(contentType)) {
      let body: Problem | null = null;
      try {
        body = (await response.clone().json()) as Problem;
      } catch {
        body = null;
      }
      const problem = new ApiProblem(response.status, body);
      if (problem.status === 401) goToSignIn();
      for (const listener of problemListeners) listener(problem);
      throw problem;
    }
    const path = new URL(request.url, "http://x").pathname;
    if (!path.startsWith("/api/")) return response;
    if (response.status === 204 || response.status === 304) return response;
    if (/\/api\/generate\/plan\/[^/]+\/diff$/.test(path) && /^text\/x-diff\b/i.test(contentType) && response.ok) {
      return response;
    }
    // A seed's CSV export (reference-types-seeds-localization.md 2.3) is text/csv.
    if (/\/api\/seeds\/[^/]+\/csv$/.test(path) && request.method === "GET" && /^text\/csv\b/i.test(contentType) && response.ok) {
      return response;
    }
    // The rows of one kind or list (rows-design.md section 6) are text/csv by default.
    if (path === "/api/model/rows" && request.method === "GET" && /^text\/csv\b/i.test(contentType) && response.ok) {
      return response;
    }
    if (!JSON_TYPE.test(contentType)) {
      throw new ApiUnexpectedResponse(request.url, response.status, contentType);
    }
    return response;
  },
};

export type ApiClient = Client<paths>;

/** Creates a client; the SPA uses the same-origin default, tests pass an absolute base URL. */
export function createApiClient(baseUrl = ""): ApiClient {
  const client = createClient<paths>({ baseUrl });
  client.use(contract);
  return client;
}

let current: ApiClient = createApiClient("");

/** The client the app uses. */
export function api(): ApiClient {
  return current;
}

/** Replaces the app's client (tests running in Node need an absolute base URL). */
export function setApiClient(client: ApiClient): void {
  current = client;
}

/** The strong ETag's hash, without quotes or a weak prefix. */
export function etagHash(response: Response): string | null {
  const raw = response.headers.get("ETag");
  if (!raw) return null;
  return raw.replace(/^W\//, "").replace(/"/g, "");
}
