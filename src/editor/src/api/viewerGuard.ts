// A viewer's session, for code that is not a component: the HTTP client refuses the writes a viewer cannot make before
// they leave the page (as it does while a snapshot is shown), so no screen needs its own check. The server refuses them too
// (403); this only saves the round trip and the half-finished edit. Reads that use POST (previews, validate, simulate) go out.
import type { Role } from "./types";

let sessionRole: Role | null = null;

/** Called by the shell whenever the session is read. */
export function setSessionRole(role: Role | null): void {
  sessionRole = role;
}

/** True when the session is a viewer's (an unknown role may edit: the server decides). */
export function isViewer(): boolean {
  return sessionRole === "viewer";
}

type Route = readonly [method: string, segments: readonly string[]];

/** The writes that need the editor role or above (the API's x-maquettiste-role); `*` is one path segment. */
const EDITOR_WRITES: readonly Route[] = [
  ["PUT", ["api", "project", "settings"]],
  ["PUT", ["api", "project", "settings", "packs", "*"]],
  ["POST", ["api", "project", "branding", "icon"]],
  ["POST", ["api", "model", "elements"]],
  ["PUT", ["api", "model", "elements", "*"]],
  ["DELETE", ["api", "model", "elements", "*"]],
  ["POST", ["api", "model", "format"]],
  ["POST", ["api", "model", "batch"]],
  ["POST", ["api", "model", "rows"]],
  ["PUT", ["api", "diagrams", "*"]],
  ["PUT", ["api", "localization", "*", "entries"]],
  ["POST", ["api", "localization", "*", "import"]],
  ["POST", ["api", "seeds", "*", "csv"]],
  ["POST", ["api", "seeds", "csv"]],
  ["POST", ["api", "processes", "*", "scenarios"]],
  ["POST", ["api", "processes", "import"]],
  ["POST", ["api", "processes", "*", "sync-enum"]],
  ["POST", ["api", "processes", "*", "sync-codes"]],
  ["POST", ["api", "generate", "plan"]],
  ["POST", ["api", "generate", "apply"]],
  ["DELETE", ["api", "jobs"]],
  ["DELETE", ["api", "jobs", "*"]],
  ["POST", ["api", "packs"]],
  ["PUT", ["api", "packs", "*"]],
  ["DELETE", ["api", "packs", "*"]],
  ["POST", ["api", "packs", "*", "rename"]],
  ["PUT", ["api", "packs", "*", "file"]],
  ["DELETE", ["api", "packs", "*", "file"]],
  ["POST", ["api", "packs", "*", "file", "move"]],
  ["PUT", ["api", "extensions", "file"]],
  ["DELETE", ["api", "extensions", "file"]],
  ["POST", ["api", "extensions", "file", "move"]],
  ["POST", ["api", "snapshots"]],
  ["POST", ["api", "snapshots", "import"]],
  ["PATCH", ["api", "snapshots", "*"]],
  ["DELETE", ["api", "snapshots", "*"]],
  ["POST", ["api", "snapshots", "*", "restore"]],
];

/** True when the session is a viewer and the request is a write that needs the editor role. */
export function viewerRefused(method: string, pathname: string): boolean {
  if (!isViewer()) return false;
  const verb = method.toUpperCase();
  const segments = pathname.split("/").filter(Boolean);
  return EDITOR_WRITES.some(([m, route]) => m === verb && route.length === segments.length && route.every((s, i) => s === "*" || s === segments[i]));
}
