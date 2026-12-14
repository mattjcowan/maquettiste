// Export rows… and Import rows… on the Domain model explorer's root and domains (rows-design.md section 6).
import { useRef, useState } from "react";
import { useServices } from "@/app/context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { fieldWords, KIND_LABELS } from "@/model/labels";
import type { ElementKind } from "@/api/types";
import {
  applyRows,
  countsText,
  exportRowsFile,
  listsOf,
  MAX_IMPORT_BYTES,
  previewRows,
  requestBytes,
  sizeText,
  type PickedFile,
  type RowsPreview,
} from "./rows";

const kindLabel = (kind: string) => KIND_LABELS[kind as ElementKind] ?? kind;

/** The kind the dialogs start on: Entity when there are entities, else the first. */
export const firstKind = (kinds: readonly string[]): string => (kinds.includes("entity") ? "entity" : (kinds[0] ?? ""));

function KindAndList({
  idBase,
  kinds,
  kind,
  list,
  onKind,
  onList,
}: {
  idBase: string;
  kinds: readonly string[];
  kind: string;
  list: string;
  onKind(kind: string): void;
  onList(list: string): void;
}) {
  return (
    <div className="flex gap-2">
      <Field label="Kind" htmlFor={`${idBase}-kind`} className="flex-1">
        <Select
          id={`${idBase}-kind`}
          value={kind}
          onChange={(e) => {
            onKind(e.target.value);
            onList("");
          }}
        >
          {kinds.map((k) => (
            <option key={k} value={k}>
              {kindLabel(k)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="List" htmlFor={`${idBase}-list`} className="flex-1">
        <Select id={`${idBase}-list`} value={list} onChange={(e) => onList(e.target.value)}>
          <option value="">The elements themselves</option>
          {listsOf(kind).map((l) => (
            <option key={l} value={l}>
              {fieldWords(l)}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}

/** Export rows…: one kind, or one of its lists, as a CSV file; from a domain's menu only that domain's elements. */
export function ExportRowsDialog({ kinds, domain, onClose }: { kinds: readonly string[]; domain: { id: string; name: string } | null; onClose(): void }) {
  const { store } = useServices();
  const [kind, setKind] = useState(firstKind(kinds));
  const [list, setList] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Export rows"
        description={`One row for each element, or for each item of a list, saved as a CSV file${domain ? ` (only ${domain.name} and the domains under it)` : ""}. Edit it anywhere, then use Import rows.`}
      >
        <div className="flex flex-col gap-2" data-testid="export-rows-dialog">
          {kinds.length ? (
            <KindAndList idBase="export-rows" kinds={kinds} kind={kind} list={list} onKind={setKind} onList={setList} />
          ) : (
            <p className="text-secondary">There are no elements to export here.</p>
          )}
          {error ? (
            <p role="alert" className="text-12 text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              data-testid="export-rows-download"
              disabled={!kind || busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await exportRowsFile(kind, list, domain?.id ?? null);
                  store.getState().notify(`Exported ${kind}${list ? ` ${list}` : ""} rows.`);
                  onClose();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Download
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Import rows…: paste or choose a CSV file, preview what it changes, then apply it all as one change that undo reverses. */
export function ImportRowsDialog({ kinds, onClose }: { kinds: readonly string[]; onClose(): void }) {
  const services = useServices();
  const [kind, setKind] = useState(firstKind(kinds));
  const [list, setList] = useState("");
  const [pasted, setPasted] = useState("");
  // A picked file's text is kept, never rendered: a large file in a text box would freeze the page.
  const [file, setFile] = useState<PickedFile | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const content = file ? file.text : pasted;
  const tooLarge = file ? file.bytes > MAX_IMPORT_BYTES : false;
  const [preview, setPreview] = useState<RowsPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const answer = preview?.answer;
  const canApply = !!answer && answer.outcome === "saved" && answer.refused === 0 && answer.added + answer.changed > 0;
  const stale = () => setPreview(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        wide
        title="Import rows"
        description="Pick what the rows are, add the file, and preview. Rows are compared with the model; nothing is deleted. Applying is one change you can undo."
      >
        <div className="flex flex-col gap-2" data-testid="import-rows-dialog">
          <KindAndList
            idBase="import-rows"
            kinds={kinds}
            kind={kind}
            list={list}
            onKind={(k) => {
              setKind(k);
              stale();
            }}
            onList={(l) => {
              setList(l);
              stale();
            }}
          />
          <Field label="CSV file" htmlFor="import-rows-file">
            <Input
              id="import-rows-file"
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              onChange={async (e) => {
                const picked = e.target.files?.[0];
                stale();
                if (!picked) {
                  setFile(null);
                  return;
                }
                const text = await picked.text();
                setFile({ name: picked.name, size: picked.size, text, bytes: requestBytes(text) });
              }}
            />
          </Field>
          {file ? (
            <div className="flex items-center gap-2">
              <p className={tooLarge ? "flex-1 text-12 text-danger" : "flex-1 text-12 text-secondary"} data-testid="import-rows-file-info">
                {file.name}, {sizeText(file.size)}.{" "}
                {tooLarge
                  ? "The editor takes files up to 4 MB. Use the command line or the MCP tool for this file, or export and import one domain at a time."
                  : "The file is used, not the text below."}
              </p>
              <Button
                size="sm"
                onClick={() => {
                  setFile(null);
                  if (fileInput.current) fileInput.current.value = "";
                  stale();
                }}
              >
                Remove file
              </Button>
            </div>
          ) : null}
          <Field label="Or paste the CSV text" htmlFor="import-rows-text">
            <Textarea
              id="import-rows-text"
              rows={5}
              className="font-mono text-12"
              value={pasted}
              disabled={!!file}
              placeholder={"@id,@hash,description\n01J92...,99c25f...,Someone we invoice."}
              onChange={(e) => {
                setPasted(e.target.value);
                stale();
              }}
            />
          </Field>
          {answer ? <PreviewView preview={preview!} /> : null}
          {error ? (
            <p role="alert" className="text-12 text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button
              data-testid="import-rows-preview"
              disabled={!kind || !content.trim() || tooLarge || busy}
              onClick={() => run(async () => setPreview(await previewRows(kind, list, content)))}
            >
              Preview
            </Button>
            <Button
              variant="primary"
              data-testid="import-rows-apply"
              disabled={!canApply || busy}
              onClick={() =>
                run(async () => {
                  const result = await applyRows(services, kind, list, content, preview!);
                  if (!result.ok) {
                    setError(result.reason);
                    return;
                  }
                  services.store.getState().notify(`Imported rows: ${result.summary}.`);
                  onClose();
                })
              }
            >
              Apply
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PreviewView({ preview }: { preview: RowsPreview }) {
  const { answer } = preview;
  const shown = answer.rows.slice(0, 200);
  const added = answer.preview?.diagnosticsAdded ?? [];
  return (
    <div className="flex max-h-72 flex-col gap-1 overflow-auto rounded-control border border-default p-2 text-12" data-testid="import-rows-summary">
      <p className="font-semibold">{countsText(answer)}</p>
      {shown.length ? (
        <table className="w-full text-left">
          <thead>
            <tr className="text-secondary">
              <th className="pr-2 font-medium">Row</th>
              <th className="pr-2 font-medium">What</th>
              <th className="pr-2 font-medium">Name</th>
              <th className="font-medium">Columns or reason</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.row} className={r.outcome === "refused" ? "text-danger" : undefined} data-testid={`import-rows-row-${r.outcome}`}>
                <td className="pr-2 align-top">{r.row}</td>
                <td className="pr-2 align-top">{r.outcome === "refused" ? "Refused" : r.outcome === "added" ? "Added" : "Changed"}</td>
                <td className="pr-2 align-top">{r.name || r.id || ""}</td>
                <td className="align-top font-mono text-11">{r.outcome === "refused" ? (r.message ?? r.code) : r.paths.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {answer.rows.length > shown.length ? <p className="text-secondary">and {answer.rows.length - shown.length} more rows</p> : null}
      {added.map((d, i) => (
        <p key={i} role="alert" className="text-danger">
          {d.message}
        </p>
      ))}
      {answer.refused ? <p className="text-secondary">Nothing is applied while a row is refused. Fix the file and preview again.</p> : null}
    </div>
  );
}
