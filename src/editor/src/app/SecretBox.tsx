// A secret shown once (a new API key, a one-time link, a temporary password) with a copy button.
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SecretBox({ value, label, testId }: { value: string; label: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-1">
      <code className="min-w-0 flex-1 select-all break-all rounded-control border border-default bg-app px-1.5 py-1 font-mono text-12" data-testid={testId}>
        {value}
      </code>
      <Button
        size="icon"
        variant="secondary"
        label={copied ? `${label} copied` : `Copy ${label}`}
        onClick={() => {
          void navigator.clipboard
            ?.writeText(value)
            .then(() => setCopied(true))
            .catch(() => undefined);
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

/** A UTC timestamp for a table cell: the date and the time to the minute, or a dash. */
export function formatWhen(utc: string | null | undefined): string {
  if (!utc) return "—";
  const date = new Date(utc);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
