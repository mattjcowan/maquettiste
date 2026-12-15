// The first-run screen of a hosted server with no model yet (ProjectInfo.empty): an administrator uploads a model zip (made with
// `maquettiste snapshot export --current --packs`), which is imported and restored with its packs, restores a backup from an
// S3-compatible bucket (the saved backup settings' bucket, or one typed here when the server lost its disk), or starts an empty
// model with a name. Everyone else reads one line. Local mode never shows it: the server says `empty` in hosted mode only.
import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { backupMessage, getBackupSettings, listBucketBackups, restoreBackup, type BackupInfo } from "@/api/backups";
import { BucketFields, bucketInput, emptyBucket, formatSize, type BucketDraft } from "@/workspaces/settings/BackupsSettings";
import { formatWhen } from "@/app/SecretBox";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/misc";
import { keys, useProject, useSession } from "@/api/queries";
import { ApiProblem } from "@/api/client";
import * as endpoints from "@/api/endpoints";

const EXPORT_LINE = "maquettiste snapshot export --current --packs --out model.zip";

/** Shows the first-run screen instead of the editor while a hosted server has no model. */
export function FirstRunGate({ children }: { children: ReactNode }) {
  const project = useProject();
  const session = useSession();
  if (project.data?.empty !== true) return children;
  if (session.isPending)
    return (
      <div className="flex h-dvh items-center justify-center bg-app">
        <Spinner />
      </div>
    );
  if (session.data?.mode !== "hosted") return children;
  return session.data.user.role === "admin" ? <FirstRun /> : <NoModelYet />;
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh items-start justify-center overflow-auto bg-app p-6 text-13 text-primary" data-testid="first-run">
      <div className="flex w-full max-w-[560px] flex-col gap-3">{children}</div>
    </div>
  );
}

function NoModelYet() {
  return (
    <Frame>
      <p data-testid="first-run-waiting">This server has no model yet. An administrator sets it up.</p>
    </Frame>
  );
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

function FirstRun() {
  const qc = useQueryClient();
  const [picked, setPicked] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = step !== null;

  const fail = (message: string) => {
    setError(message);
    setStep(null);
  };

  /** Reads everything again; the gate opens the editor once the project has a model. Still empty (or unreadable): say so and let them retry. */
  const openEditor = async (stillEmpty: string) => {
    setStep("Opening the editor…");
    try {
      await qc.invalidateQueries();
      const project = await qc.fetchQuery({ queryKey: keys.project, queryFn: endpoints.getProject, staleTime: 0 });
      if (project.empty === true) fail(stillEmpty);
      else setStep(null);
    } catch {
      fail(stillEmpty);
    }
  };

  const upload = async (e: FormEvent) => {
    e.preventDefault();
    if (!picked || busy) return;
    setError(null);
    setStep(`Uploading ${picked.name}…`);
    try {
      const imported = await endpoints.importSnapshot(picked);
      if (!imported.snapshot) {
        const first = imported.diagnostics[0];
        const where = first?.filePath ? ` (${first.filePath})` : "";
        return fail(`The file was not accepted: ${first?.message ?? "it is not a model zip"}${where}.`);
      }
      setStep(`Loading the model (${imported.snapshot.elements.toLocaleString()} elements)…`);
      const restored = await endpoints.restoreSnapshot(imported.snapshot.id, true);
      if (restored.outcome !== "restored") {
        return fail(`The model could not be loaded: ${restored.diagnostics[0]?.message ?? restored.outcome}. The upload is kept in Snapshots.`);
      }
      await openEditor("The upload held no model. Check that the zip came from maquettiste snapshot export --current.");
    } catch (err) {
      const problem = err instanceof ApiProblem ? err : null;
      fail(
        problem?.status === 413
          ? "The file is larger than the server accepts."
          : problem?.code === "run-locked"
            ? "A generation run is writing files right now. Try again when it ends."
            : `The upload failed: ${messageOf(err)}`,
      );
    }
  };

  const restoreFromBucket = async (backup: BackupInfo, bucket: BucketDraft) => {
    if (busy) return;
    setError(null);
    setStep(`Restoring ${backup.id} from the bucket…`);
    try {
      const restored = await restoreBackup(backup.id, bucketInput(bucket));
      if (restored.outcome !== "restored") return fail(`The backup could not be restored: ${restored.diagnostics[0]?.message ?? restored.outcome}.`);
      await openEditor("The backup held no model. Pick another one.");
    } catch (err) {
      fail(`The backup could not be restored: ${backupMessage(err)}`);
    }
  };

  const startEmpty = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setError(null);
    setStep("Starting an empty model…");
    try {
      const current = await endpoints.getSettings();
      const saved = await endpoints.saveSettings({ ...current.json, name: trimmed }, current.hash);
      if (saved.outcome !== "saved") return fail(`The model could not be started: ${saved.diagnostics[0]?.message ?? saved.outcome}.`);
      await openEditor("The model was not started: the server still has no model. Try again.");
    } catch (err) {
      fail(`The model could not be started: ${messageOf(err)}`);
    }
  };

  return (
    <Frame>
      <h1 className="text-16 font-semibold">Set up this server's model</h1>
      <p className="text-secondary">The server has no model yet. Upload one from a repository, or start from nothing.</p>

      <form onSubmit={upload} className="flex flex-col gap-2 rounded-[8px] border border-default bg-surface p-3" data-testid="first-run-upload">
        <h2 className="text-13 font-semibold">Upload a model zip</h2>
        <p className="text-12 text-secondary">
          In the repository that holds <span className="font-mono">.maquettiste/</span>, run{" "}
          <code className="select-all font-mono text-primary">{EXPORT_LINE}</code>. The zip brings the model, its settings, translations, extensions and
          template packs.
        </p>
        <Field label="Model zip" htmlFor="first-run-file">
          <Input id="first-run-file" type="file" accept=".zip,application/zip" disabled={busy} onChange={(e) => setPicked(e.target.files?.[0] ?? null)} />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={!picked || busy} data-testid="first-run-upload-submit">
            Upload and open
          </Button>
        </div>
      </form>

      <BucketRestore busy={busy} onRestore={(b, bucket) => void restoreFromBucket(b, bucket)} />

      <form onSubmit={startEmpty} className="flex flex-col gap-2 rounded-[8px] border border-default bg-surface p-3" data-testid="first-run-empty">
        <h2 className="text-13 font-semibold">Start with an empty model</h2>
        <Field label="Project name" htmlFor="first-run-name">
          <Input id="first-run-name" value={name} disabled={busy} onChange={(e) => setName(e.target.value)} placeholder="Billing" />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" disabled={!name.trim() || busy} data-testid="first-run-empty-submit">
            Start empty
          </Button>
        </div>
      </form>

      {step ? (
        <p className="flex items-center gap-2 text-secondary" role="status" data-testid="first-run-progress">
          <Spinner label={step} />
          {step}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger" data-testid="first-run-error">
          {error}
        </p>
      ) : null}
    </Frame>
  );
}

/** Restore from a bucket backup: the saved bucket's fields (its secret kept on the server), or a bucket typed here. */
function BucketRestore({ busy, onRestore }: { busy: boolean; onRestore: (backup: BackupInfo, bucket: BucketDraft) => void }) {
  const saved = useQuery({ queryKey: keys.backupSettings, queryFn: getBackupSettings, retry: false });
  const savedBucket = saved.data?.bucket ?? null;
  const [draft, setDraft] = useState<BucketDraft | null>(null);
  const [found, setFound] = useState<BackupInfo[] | null>(null);
  const [listing, setListing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bucket = draft ?? (savedBucket ? { ...savedBucket, secretKey: "" } : emptyBucket);

  const list = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFound(null);
    setListing(true);
    try {
      setFound(await listBucketBackups(bucketInput(bucket)));
    } catch (err) {
      setError(backupMessage(err));
    } finally {
      setListing(false);
    }
  };

  return (
    <form onSubmit={list} className="flex flex-col gap-2 rounded-[8px] border border-default bg-surface p-3" data-testid="first-run-bucket">
      <h2 className="text-13 font-semibold">Restore from a bucket backup</h2>
      <p className="text-12 text-secondary">
        {savedBucket
          ? "This server's backup settings name a bucket. List its backups and restore one, with its template packs."
          : "If this server's backups were copied to an S3-compatible bucket, enter it here, list its backups and restore one."}
      </p>
      <BucketFields draft={bucket} onChange={setDraft} secretSet={savedBucket?.secretSet ?? false} disabled={busy || listing} idPrefix="first-run-bucket" />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy || listing} data-testid="first-run-bucket-list">
          {listing ? "Listing…" : "List backups"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-12 text-danger">
          {error}
        </p>
      ) : null}
      {found && found.length === 0 ? <p className="text-12 text-secondary">The bucket holds no backups.</p> : null}
      {found && found.length > 0 ? (
        <table className="w-full text-12" data-testid="first-run-bucket-backups">
          <tbody>
            {found.map((b) => (
              <tr key={b.id} className="border-t border-default">
                <td className="py-0.5">{formatWhen(b.createdUtc)}</td>
                <td>{formatSize(b.size)}</td>
                <td className="text-right">
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => onRestore(b, bucket)}>
                    Restore
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </form>
  );
}
