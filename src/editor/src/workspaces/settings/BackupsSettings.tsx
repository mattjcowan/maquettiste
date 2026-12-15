// Settings › Backups (hosted mode, administrators): the schedule, how many to keep, an optional copy to an S3-compatible bucket
// (the secret key is never shown again, only "set"), Back up now, the last run, and the list with Download and Restore. A
// backup is a snapshot with its packs, marked "Backup" in Snapshots. The settings belong to the server, never to the model.
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/api/queries";
import {
  backupDownloadUrl,
  backupMessage,
  backUpNow,
  getBackupSettings,
  listBackups,
  restoreBackup,
  saveBackupSettings,
  testBucket,
  type BackupInfo,
  type BackupSettings,
  type BucketInput,
} from "@/api/backups";
import { formatWhen } from "@/app/SecretBox";
import { Button, buttonVariants } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { SectionTitle, Spinner } from "@/components/ui/misc";

const WHERE = { server: "Server", bucket: "Bucket", both: "Server and bucket" } as const;

/** A size in bytes as people read it. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function BackupsSettings() {
  const settings = useQuery({ queryKey: keys.backupSettings, queryFn: getBackupSettings });
  if (settings.isPending) return <Spinner label="Loading backups" />;
  if (settings.isError) return <p className="text-12 text-danger">The backup settings could not be read: {backupMessage(settings.error)}</p>;
  return (
    <section className="flex max-w-5xl flex-col gap-3" aria-label="Backups" data-testid="backups-settings">
      <BackupList />
      <SettingsForm key={JSON.stringify(settings.data)} saved={settings.data} />
    </section>
  );
}

function BackupList() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: keys.backups, queryFn: listBackups });
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<BackupInfo | null>(null);
  const [restored, setRestored] = useState<string | null>(null);
  const now = useMutation({
    mutationFn: backUpNow,
    onMutate: () => setError(null),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.backups }),
    onError: (e) => setError(backupMessage(e)),
  });
  const restore = useMutation({
    mutationFn: (id: string) => restoreBackup(id),
    onMutate: () => {
      setError(null);
      setRestored(null);
    },
    onSuccess: (result) => {
      setRestored(`Restored ${result.snapshot?.id ?? "the backup"}. ${result.undo ?? ""}`.trim());
      void qc.invalidateQueries();
    },
    onError: (e) => setError(backupMessage(e)),
  });

  const run = list.data?.lastRun;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <SectionTitle>Backups</SectionTitle>
        <p className="flex-1 text-11 text-secondary" data-testid="backups-last-run">
          {run ? (
            <>
              Last run {formatWhen(run.finishedUtc)} ({run.trigger === "schedule" ? "scheduled" : "by hand"}):{" "}
              {run.ok ? <span className="text-success">worked.</span> : <span className="text-danger">failed. {run.reason}</span>}
            </>
          ) : (
            "No backup has run yet."
          )}
        </p>
        <Button variant="primary" onClick={() => now.mutate()} disabled={now.isPending || list.data?.running} data-testid="backups-now">
          {now.isPending ? "Backing up…" : "Back up now"}
        </Button>
      </div>
      <p className="text-11 text-secondary">
        A backup is a snapshot of the model with its template packs. Backups also show in Snapshots, marked Backup, where they can be opened and compared.
      </p>
      {error ? (
        <p role="alert" className="text-12 text-danger" data-testid="backups-error">
          {error}
        </p>
      ) : null}
      {restored ? (
        <p role="status" className="text-12 text-success" data-testid="backups-restored">
          {restored}
        </p>
      ) : null}
      {list.data?.bucketProblem ? <p className="text-12 text-danger">The bucket could not be listed: {list.data.bucketProblem}</p> : null}
      {list.isPending ? (
        <Spinner label="Loading backups" />
      ) : list.isError ? (
        <p className="text-12 text-danger">The backups could not be read: {backupMessage(list.error)}</p>
      ) : list.data.backups.length === 0 ? (
        <p className="text-12 text-secondary">No backups yet.</p>
      ) : (
        <table className="w-full text-12" data-testid="backups-table">
          <thead className="text-left text-11 text-secondary">
            <tr>
              <th className="font-medium">Date</th>
              <th className="font-medium">Size</th>
              <th className="font-medium">Where</th>
              <th className="font-medium">Name</th>
              <th className="w-40" />
            </tr>
          </thead>
          <tbody>
            {list.data.backups.map((b) => (
              <tr key={b.id} className="border-t border-default" data-testid="backup-row">
                <td className="py-0.5">{formatWhen(b.createdUtc)}</td>
                <td>{formatSize(b.size)}</td>
                <td>{WHERE[b.where]}</td>
                <td className="font-mono text-11 text-secondary">{b.id}</td>
                <td className="text-right">
                  <span className="inline-flex gap-1">
                    <a className={buttonVariants({ size: "sm" })} href={backupDownloadUrl(b.id)} download={`${b.id}.zip`} title={`Download ${b.id}.zip`}>
                      Download
                    </a>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => setRestoring(b)}
                      disabled={restore.isPending}
                      title="Make the model and packs this backup's"
                    >
                      Restore
                    </Button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {restoring ? (
        <Dialog open onOpenChange={(open) => !open && setRestoring(null)}>
          <DialogContent
            title="Restore this backup?"
            description={`The model and its template packs become those of ${restoring.id}, taken ${formatWhen(restoring.createdUtc)}. A safety snapshot of the current model is taken first; restoring it undoes this.`}
          >
            <div className="flex justify-end gap-2">
              <Button onClick={() => setRestoring(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  restore.mutate(restoring.id);
                  setRestoring(null);
                }}
                data-testid="backups-restore-confirm"
              >
                Restore
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** The bucket fields, shared with the first-run screen. */
export interface BucketDraft {
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKey: string;
  secretKey: string;
  pathStyle: boolean;
}

export const emptyBucket: BucketDraft = { endpoint: "", region: "", bucket: "", prefix: "", accessKey: "", secretKey: "", pathStyle: false };

export const bucketInput = (d: BucketDraft): BucketInput => ({ ...d, endpoint: d.endpoint.trim(), bucket: d.bucket.trim(), accessKey: d.accessKey.trim() });

/** The fields of an S3-compatible bucket; `secretSet` shows that a secret is kept and an empty field keeps it. */
export function BucketFields({
  draft,
  onChange,
  secretSet,
  disabled,
  idPrefix,
}: {
  draft: BucketDraft;
  onChange: (next: BucketDraft) => void;
  secretSet: boolean;
  disabled?: boolean;
  idPrefix: string;
}) {
  const field = (name: keyof BucketDraft, label: string, placeholder: string, type = "text") => (
    <Field label={label} htmlFor={`${idPrefix}-${name}`}>
      <Input
        id={`${idPrefix}-${name}`}
        type={type}
        autoComplete="off"
        value={draft[name] as string}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange({ ...draft, [name]: e.target.value })}
      />
    </Field>
  );
  return (
    <div className="grid grid-cols-2 gap-2">
      {field("endpoint", "Address", "https://s3.example.com")}
      {field("region", "Region", "us-east-1")}
      {field("bucket", "Bucket", "company-backups")}
      {field("prefix", "Folder in the bucket (optional)", "maquettiste")}
      {field("accessKey", "Access key", "")}
      <Field
        label="Secret key"
        htmlFor={`${idPrefix}-secretKey`}
        hint={secretSet ? "A secret key is set. Leave this empty to keep it, with the same address, bucket and access key." : undefined}
      >
        <div className="flex items-center gap-1">
          <Input
            id={`${idPrefix}-secretKey`}
            type="password"
            autoComplete="new-password"
            value={draft.secretKey}
            disabled={disabled}
            placeholder={secretSet ? "set" : ""}
            onChange={(e) => onChange({ ...draft, secretKey: e.target.value })}
          />
          {secretSet ? (
            <span className="text-11 text-success" data-testid="backups-secret-set">
              set
            </span>
          ) : null}
        </div>
      </Field>
      <CheckboxField
        id={`${idPrefix}-pathStyle`}
        label="Path-style addresses (address/bucket)"
        checked={draft.pathStyle}
        disabled={disabled}
        onChange={(v) => onChange({ ...draft, pathStyle: v })}
      />
    </div>
  );
}

function SettingsForm({ saved }: { saved: BackupSettings }) {
  const qc = useQueryClient();
  const [schedule, setSchedule] = useState(saved.schedule);
  const [time, setTime] = useState(saved.time);
  const [keep, setKeep] = useState(String(saved.keep));
  const [copy, setCopy] = useState(saved.bucket !== null);
  const [bucket, setBucket] = useState<BucketDraft>(saved.bucket ? { ...saved.bucket, secretKey: "" } : emptyBucket);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const next = await saveBackupSettings({ schedule, time, keep: Number(keep), bucket: copy ? bucketInput(bucket) : null });
      qc.setQueryData(keys.backupSettings, next);
      void qc.invalidateQueries({ queryKey: keys.backups });
    } catch (err) {
      setMessage({ ok: false, text: backupMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await testBucket(bucketInput(bucket));
      setMessage(
        result.ok
          ? { ok: true, text: "The bucket works: a test file was written, listed and deleted." }
          : { ok: false, text: result.reason ?? "The test failed." },
      );
    } catch (err) {
      setMessage({ ok: false, text: backupMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-2 rounded-control border border-default bg-surface p-2" data-testid="backups-form">
      <SectionTitle>Schedule</SectionTitle>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Back up" htmlFor="backups-schedule">
          <Select id="backups-schedule" className="w-28" value={schedule} onChange={(e) => setSchedule(e.target.value as BackupSettings["schedule"])}>
            <option value="off">Off</option>
            <option value="daily">Daily</option>
          </Select>
        </Field>
        <Field label="At" htmlFor="backups-time">
          <Input id="backups-time" type="time" className="w-28" value={time} disabled={schedule === "off"} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <Field label="Keep the last" htmlFor="backups-keep">
          <Input id="backups-keep" type="number" min={1} max={1000} className="w-20" value={keep} onChange={(e) => setKeep(e.target.value)} />
        </Field>
        <p className="pb-1 text-11 text-secondary">
          Times are in the server's time zone, {saved.timeZone}.{saved.nextRunUtc ? ` Next backup: ${formatWhen(saved.nextRunUtc)}.` : ""} Older backups are
          deleted; snapshots taken by hand never are.
        </p>
      </div>

      <SectionTitle>Copy to a bucket</SectionTitle>
      {saved.bucket?.secretUnreadable ? (
        <p role="alert" className="text-12 text-danger" data-testid="backups-secret-unreadable">
          This server can no longer read the saved secret key. Backups are still made on the server, but not copied. Enter the secret key again and save.
        </p>
      ) : null}
      <CheckboxField id="backups-copy" label="Also copy each backup to an S3-compatible bucket" checked={copy} onChange={setCopy} />
      {copy ? (
        <>
          <BucketFields draft={bucket} onChange={setBucket} secretSet={saved.bucket?.secretSet ?? false} idPrefix="backups-bucket" />
          <div>
            <Button onClick={() => void test()} disabled={busy} data-testid="backups-test">
              Test connection
            </Button>
          </div>
        </>
      ) : null}

      {message ? (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-12 text-success" : "text-12 text-danger"} data-testid="backups-message">
          {message.text}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={busy} data-testid="backups-save">
          Save
        </Button>
      </div>
    </form>
  );
}
