// The account menu's "Use with Claude Desktop" (hosted mode): the server's MCP address, a key, and the two ways to connect.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ReadOnlyProvider } from "@/components/ui/readOnly";
import { accountMessage, createApiKey } from "@/api/accounts";
import { keys } from "@/api/queries";
import { SecretBox } from "./SecretBox";

/** The server's MCP address, from where the editor was opened. */
export function mcpAddress(origin: string = window.location.origin): string {
  return `${origin.replace(/\/+$/, "")}/mcp`;
}

/** The entry for Claude Desktop's config file: the command line passes everything through to the server; the key sits in env. */
export function bridgeConfig(address: string, key: string | null): string {
  const entry = {
    mcpServers: {
      maquettiste: {
        command: "maquettiste",
        args: ["mcp", "--url", address],
        env: { MAQUETTISTE_MCP_KEY: key ?? "<paste your API key>" },
      },
    },
  };
  return JSON.stringify(entry, null, 2);
}

export function ClaudeDesktopDialog({ role, onClose }: { role: string; onClose: () => void }) {
  const qc = useQueryClient();
  const address = mcpAddress();
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => createApiKey("Claude Desktop"),
    onSuccess: (result) => {
      setKey(result.secret);
      void qc.invalidateQueries({ queryKey: keys.apiKeys });
    },
    onError: (e) => setError(accountMessage(e)),
  });
  const config = bridgeConfig(address, key);
  const can = role === "viewer" ? "read the model, validate it and explain it" : "read and change the model and its packs";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <ReadOnlyProvider value={false}>
        <DialogContent
          title="Use with Claude Desktop"
          description={`Claude gets this server's model tools and acts as you: as a ${role}, it can ${can}.`}
          className="w-[min(94vw,680px)]"
        >
          <div className="flex flex-col gap-3 text-12" data-testid="claude-desktop-dialog">
            <section className="flex flex-col gap-1">
              <h3 className="font-medium">1. The server's address</h3>
              <SecretBox value={address} label="the address" testId="mcp-address" />
            </section>
            <section className="flex flex-col gap-1">
              <h3 className="font-medium">2. An API key</h3>
              {key ? (
                <>
                  <SecretBox value={key} label="the key" testId="mcp-key" />
                  <p className="font-medium">Copy it now. It is not shown again. You can revoke it under API keys.</p>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <Button onClick={() => create.mutate()} disabled={create.isPending} data-testid="mcp-make-key">
                    Make a key
                  </Button>
                  <span className="text-secondary">Or use a key you already have.</span>
                </div>
              )}
              {error ? (
                <p role="alert" className="text-danger">
                  {error}
                </p>
              ) : null}
            </section>
            <section className="flex flex-col gap-1">
              <h3 className="font-medium">3. Connect, one of two ways</h3>
              <p>
                <span className="font-medium">The server is on the internet.</span> In Claude Desktop, open Settings › Connectors › Add custom connector. Paste
                the address, choose API key, and paste the key.
              </p>
              <p>
                <span className="font-medium">The server is only on your company network.</span> Claude&apos;s connectors connect from Anthropic&apos;s cloud,
                so they cannot reach it. Your computer can: add this to Claude Desktop&apos;s config file (Settings › Developer › Edit Config) and restart
                Claude Desktop. It needs the maquettiste command line (<code className="font-mono">dotnet tool install -g Maquettiste.Cli</code>), which passes
                everything through to the server.
              </p>
              <div className="flex items-start gap-1">
                <pre
                  className="min-w-0 flex-1 overflow-x-auto rounded-control border border-default bg-app px-1.5 py-1 font-mono text-12"
                  data-testid="mcp-config"
                >
                  {config}
                </pre>
                <CopyButton value={config} />
              </div>
            </section>
            <div className="flex justify-end">
              <Button onClick={onClose}>Close</Button>
            </div>
          </div>
        </DialogContent>
      </ReadOnlyProvider>
    </Dialog>
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      data-testid="mcp-config-copy"
      onClick={() => {
        void navigator.clipboard
          ?.writeText(value)
          .then(() => setCopied(true))
          .catch(() => undefined);
      }}
    >
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}
