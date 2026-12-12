// What a previewed bulk change does (bulk-editing-design.md): the rows import's dry run, or a batch's for Fix all. The counts, the
// refused rows and why, the files that change, and the findings the change adds and removes.
import type { Diagnostic } from "@/api/types";
import { countsText } from "@/explorer/rows";
import type { SetsPreview } from "./rows";

/** The files, findings added and findings removed of a dry run. */
export interface DryRun {
  files: readonly { path: string; action: string }[];
  diagnosticsAdded: readonly Diagnostic[];
  diagnosticsRemoved: readonly Diagnostic[];
}

/** "3 files change. Adds 1 problem, removes 4." */
export function dryRunText(run: DryRun): string {
  const files = run.files.length;
  const added = run.diagnosticsAdded.length;
  const removed = run.diagnosticsRemoved.length;
  const parts = [`${files} ${files === 1 ? "file changes" : "files change"}.`];
  if (added || removed) parts.push(`Adds ${added} ${added === 1 ? "problem" : "problems"}, removes ${removed}.`);
  else parts.push("No problem added or removed.");
  return parts.join(" ");
}

/** The dry run's findings: what it adds (in red) and how many it removes. */
export function DryRunView({ run }: { run: DryRun }) {
  return (
    <div className="flex flex-col gap-1" data-testid="dry-run">
      <p className="text-secondary" data-testid="dry-run-text">
        {dryRunText(run)}
      </p>
      {run.diagnosticsAdded.slice(0, 50).map((d, i) => (
        <p key={i} role="alert" className="text-danger">
          {d.message}
        </p>
      ))}
    </div>
  );
}

/** A rows import's dry run: its counts, refused rows, and the batch's files and findings. */
export function SetsPreviewView({ preview }: { preview: SetsPreview }) {
  const { answer } = preview;
  const refused = answer.rows.filter((r) => r.outcome === "refused");
  return (
    <div className="flex flex-col gap-1 text-12" data-testid="bulk-review-summary">
      <p className="font-semibold">{countsText(answer)}</p>
      {refused.slice(0, 50).map((r, i) => (
        <p key={i} role="alert" className="text-danger" data-testid="bulk-review-refused">
          {r.name || r.id || `Row ${r.row}`}: {r.message ?? r.code}
        </p>
      ))}
      {refused.length ? <p className="text-secondary">Nothing is applied while a row is refused.</p> : null}
      {answer.preview ? <DryRunView run={answer.preview} /> : null}
    </div>
  );
}
