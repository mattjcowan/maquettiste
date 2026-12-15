// The mock's Settings › Backups (hosted mode, administrators): the settings with a bucket whose secret is never sent back, Back
// up now (a snapshot with packs whose origin is `backup`, so it also shows in Snapshots), keep the last N, a bucket that holds
// copies in memory, the connection test (the secret "wrong" fails it), download and restore. Local mode answers 404 `not-hosted`.
import { http as rawHttp, HttpResponse, type HttpHandler } from "msw";
import type { Problem, Role } from "@/api/types";
import type { BackupInfo, BackupRun, BackupSettings, BucketInput } from "@/api/backups";
import type { MockBackend } from "./backend";

type Json = Record<string, unknown>;
const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2 };

interface State {
  settings: BackupSettings;
  secret: string | null;
  lastRun: BackupRun | null;
  /** The bucket's copies: id → size. */
  bucket: Map<string, number>;
}

const states = new WeakMap<MockBackend, State>();

function stateOf(backend: MockBackend): State {
  let s = states.get(backend);
  if (!s) {
    s = {
      settings: { schedule: "off", time: "03:00", keep: 30, timeZone: "Etc/UTC (UTC+00:00)", nextRunUtc: null, bucket: null },
      secret: null,
      lastRun: null,
      bucket: new Map(),
    };
    states.set(backend, s);
  }
  return s;
}

function problem(status: number, code: Problem["code"], title: string, detail?: string): HttpResponse<Problem> {
  return HttpResponse.json({ type: "about:blank", title, status, code, ...(detail ? { detail } : {}) } as Problem, {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });
}

/** The next daily time after now, as the server says it. */
function nextRun(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h, m));
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().replace(".000Z", "+00:00");
}

export function backupHandlers(backend: MockBackend, baseUrl = ""): HttpHandler[] {
  const url = (path: string) => `${baseUrl}${path}`;
  const guard = (): HttpResponse<Problem> | null => {
    if (!backend.accounts.hosted) return problem(404, "not-hosted", "This server runs in local mode, which has no accounts.");
    if (RANK[backend.role] < RANK.admin) return problem(403, "forbidden", `This needs the admin role; you are signed in as ${backend.role}.`);
    return null;
  };
  const body = async (request: Request): Promise<Json> => ((await request.json().catch(() => ({}))) ?? {}) as Json;
  /** The bucket a request names (an empty secret is the saved one's), or the saved one; else why not. */
  const bucketOf = (given: BucketInput | null | undefined): { ok: true } | { ok: false; status: number; code: Problem["code"]; reason: string } => {
    const s = stateOf(backend);
    if (!given)
      return s.settings.bucket ? { ok: true } : { ok: false, status: 409, code: "no-bucket", reason: "This server has no bucket in its backup settings." };
    if (!/^https?:\/\//.test(given.endpoint ?? ""))
      return { ok: false, status: 400, code: "bad-request", reason: "The bucket address is a web address such as https://s3.example.com." };
    const secret = given.secretKey || s.secret;
    if (!secret) return { ok: false, status: 400, code: "bad-request", reason: "The secret key is required." };
    if (secret === "wrong")
      return { ok: false, status: 502, code: "bucket-failed", reason: "The secret key does not match the access key. (HTTP 403, SignatureDoesNotMatch)" };
    return { ok: true };
  };
  const backups = (): BackupInfo[] => {
    const s = stateOf(backend);
    const rows = new Map<string, BackupInfo>();
    for (const b of backend.library?.all() ?? [])
      if (b.origin === "backup") rows.set(b.id, { id: b.id, createdUtc: b.createdUtc.replace("Z", "+00:00"), size: b.size, where: "server" });
    if (s.settings.bucket)
      for (const [id, size] of s.bucket) {
        const here = rows.get(id);
        const stamp = /(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(id);
        const created = stamp ? `${stamp[1]}-${stamp[2]}-${stamp[3]}T${stamp[4]}:${stamp[5]}:${stamp[6]}+00:00` : new Date().toISOString();
        rows.set(id, here ? { ...here, where: "both" } : { id, createdUtc: created, size, where: "bucket" });
      }
    return [...rows.values()].sort((a, b) => (a.createdUtc < b.createdUtc ? 1 : a.createdUtc > b.createdUtc ? -1 : a.id < b.id ? 1 : -1));
  };

  return [
    rawHttp.get(url("/api/backups"), () => {
      const denied = guard();
      if (denied) return denied;
      const s = stateOf(backend);
      return HttpResponse.json({ backups: backups(), lastRun: s.lastRun, running: false, bucketProblem: null });
    }),
    rawHttp.post(url("/api/backups"), () => {
      const denied = guard();
      if (denied) return denied;
      const s = stateOf(backend);
      const started = new Date().toISOString();
      const made = backend.library!.takeBackup("Taken on this server with Back up now.");
      const copied = s.settings.bucket !== null && s.secret !== "wrong";
      if (copied) s.bucket.set(made.id, made.size);
      const reason =
        s.settings.bucket && !copied
          ? "The backup was made on the server, but the copy to the bucket failed: The secret key does not match the access key."
          : null;
      // Keep the last N, backups only.
      const mine = (backend.library?.all() ?? []).filter((b) => b.origin === "backup").sort((a, b) => (a.createdUtc < b.createdUtc ? 1 : a.id < b.id ? 1 : -1));
      for (const old of mine.slice(s.settings.keep)) backend.library!.remove(old.id);
      for (const old of [...s.bucket.keys()].sort().reverse().slice(s.settings.keep)) s.bucket.delete(old);
      const run: BackupRun = { startedUtc: started, finishedUtc: new Date().toISOString(), trigger: "manual", ok: reason === null, backupId: made.id, reason };
      s.lastRun = run;
      const backup: BackupInfo = { id: made.id, createdUtc: made.createdUtc.replace("Z", "+00:00"), size: made.size, where: copied ? "both" : "server" };
      return HttpResponse.json({ run, backup }, { status: 201 });
    }),
    rawHttp.get(url("/api/backups/settings"), () => guard() ?? HttpResponse.json(stateOf(backend).settings)),
    rawHttp.put(url("/api/backups/settings"), async ({ request }) => {
      const denied = guard();
      if (denied) return denied;
      const s = stateOf(backend);
      const b = await body(request);
      const schedule = b.schedule === "daily" ? "daily" : "off";
      const time = typeof b.time === "string" && /^\d{2}:\d{2}$/.test(b.time) ? b.time : "03:00";
      const keep = typeof b.keep === "number" ? b.keep : 30;
      if (keep < 1 || keep > 1000) return problem(400, "bad-request", "The request is not valid.", "keep is from 1 to 1000.");
      const given = b.bucket as BucketInput | null | undefined;
      if (given) {
        const checked = bucketOf(given);
        if (!checked.ok && checked.code === "bad-request") return problem(400, "bad-request", "The request is not valid.", checked.reason);
        s.secret = given.secretKey || s.secret;
      } else s.secret = null;
      s.settings = {
        ...s.settings,
        schedule,
        time,
        keep,
        nextRunUtc: schedule === "daily" ? nextRun(time) : null,
        bucket: given
          ? {
              endpoint: String(given.endpoint ?? "").replace(/\/+$/, ""),
              region: given.region || "us-east-1",
              bucket: String(given.bucket ?? ""),
              prefix: given.prefix ? `${given.prefix.replace(/^\/+|\/+$/g, "")}/` : "",
              accessKey: String(given.accessKey ?? ""),
              secretSet: true,
              pathStyle: given.pathStyle === true,
              secretUnreadable: false,
            }
          : null,
      };
      return HttpResponse.json(s.settings);
    }),
    rawHttp.post(url("/api/backups/test"), async ({ request }) => {
      const denied = guard();
      if (denied) return denied;
      const checked = bucketOf((await body(request)).bucket as BucketInput | null);
      return HttpResponse.json(checked.ok ? { ok: true, reason: null } : { ok: false, reason: checked.reason });
    }),
    rawHttp.post(url("/api/backups/bucket"), async ({ request }) => {
      const denied = guard();
      if (denied) return denied;
      const checked = bucketOf((await body(request)).bucket as BucketInput | null);
      if (!checked.ok)
        return problem(checked.status, checked.code, checked.code === "bucket-failed" ? "The bucket could not be used." : checked.reason, checked.reason);
      return HttpResponse.json({
        backups: backups()
          .filter((b) => b.where !== "server")
          .map((b) => ({ ...b, where: "bucket" as const })),
      });
    }),
    rawHttp.get(url("/api/backups/:id/download"), ({ params }) => {
      const denied = guard();
      if (denied) return denied;
      const bytes = backend.library?.archive(String(params.id));
      if (!bytes) return problem(404, "not-found", `No backup has the id ${String(params.id)}.`);
      return new HttpResponse(bytes, {
        headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${String(params.id)}.zip"` },
      });
    }),
    rawHttp.post(url("/api/backups/:id/restore"), async ({ params, request }) => {
      const denied = guard();
      if (denied) return denied;
      const id = String(params.id);
      if (backend.runLocked) return problem(409, "run-locked", "A generation run is writing; restore the backup when it ends.");
      const given = (await body(request)).bucket as BucketInput | null | undefined;
      const restored = backend.library?.restore(id);
      if (restored) return HttpResponse.json(restored);
      if (given || stateOf(backend).settings.bucket) {
        const checked = bucketOf(given);
        if (!checked.ok) return problem(checked.status, checked.code, checked.reason, checked.reason);
      }
      return problem(404, "not-found", `No backup has the id ${id}.`);
    }),
  ];
}
