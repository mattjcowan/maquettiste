// Hosted mode's Settings › Backups (tag `backups`, administrators): the list and last run, Back up now, the settings (the bucket's
// secret key is never sent back, only `secretSet`), the bucket's connection test and listing, download and restore.
import { api, ApiProblem } from "./client";
import type { components } from "./types";

type S = components["schemas"];
export type BackupInfo = S["BackupInfo"];
export type BackupRun = S["BackupRun"];
export type BackupList = S["BackupList"];
export type BackupRunResult = S["BackupRunResult"];
export type BackupSettings = S["BackupSettings"];
export type BackupSettingsInput = S["BackupSettingsInput"];
export type BucketInput = S["BucketInput"];
export type BucketView = S["BucketView"];
export type BucketTestResult = S["BucketTestResult"];
export type SnapshotRestoreResult = S["SnapshotRestoreResult"];

function must<T>(data: T | undefined, response: Response): T {
  if (data === undefined) throw new ApiProblem(response.status, null, `Empty answer (HTTP ${response.status})`);
  return data;
}

export async function listBackups(): Promise<BackupList> {
  const { data, response } = await api().GET("/api/backups");
  return must(data, response);
}

export async function backUpNow(): Promise<BackupRunResult> {
  const { data, response } = await api().POST("/api/backups", { body: {} });
  return must(data, response);
}

export async function getBackupSettings(): Promise<BackupSettings> {
  const { data, response } = await api().GET("/api/backups/settings");
  return must(data, response);
}

export async function saveBackupSettings(body: BackupSettingsInput): Promise<BackupSettings> {
  const { data, response } = await api().PUT("/api/backups/settings", { body });
  return must(data, response);
}

export async function testBucket(bucket: BucketInput | null): Promise<BucketTestResult> {
  const { data, response } = await api().POST("/api/backups/test", { body: { bucket } });
  return must(data, response);
}

export async function listBucketBackups(bucket: BucketInput | null): Promise<BackupInfo[]> {
  const { data, response } = await api().POST("/api/backups/bucket", { body: { bucket } });
  return must(data, response).backups;
}

export async function restoreBackup(id: string, bucket: BucketInput | null = null): Promise<SnapshotRestoreResult> {
  const { data, response } = await api().POST("/api/backups/{id}/restore", { params: { path: { id } }, body: { bucket } });
  return must(data as SnapshotRestoreResult | undefined, response);
}

/** The download address of a backup (a plain link: the browser saves the zip). */
export const backupDownloadUrl = (id: string) => `/api/backups/${encodeURIComponent(id)}/download`;

/** A backup problem as one plain sentence: the server's reason when it gave one. */
export function backupMessage(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "backup-running") return "A backup is running now. Try again when it ends.";
    if (error.code === "run-locked") return "A generation run is writing files right now. Try again when it ends.";
    return error.problem?.detail ? `${error.message} ${error.problem.detail}` : error.message;
  }
  return error instanceof Error ? error.message : "Something went wrong.";
}
