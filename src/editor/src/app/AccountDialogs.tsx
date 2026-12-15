// The account menu's two dialogs (hosted mode): change the password, and the person's own API keys.
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/misc";
import { ReadOnlyProvider } from "@/components/ui/readOnly";
import { accountMessage, changePassword, createApiKey, listApiKeys, revokeApiKey } from "@/api/accounts";
import { keys } from "@/api/queries";
import { useServices } from "./context";
import { formatWhen, SecretBox } from "./SecretBox";

export const MIN_PASSWORD = 12;

/** Dialogs stay usable for a viewer: their fields are the person's own, not the model's. */
function Own({ children }: { children: React.ReactNode }) {
  return <ReadOnlyProvider value={false}>{children}</ReadOnlyProvider>;
}

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const { store } = useServices();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => changePassword(current, next, confirm),
    onSuccess: () => {
      store.getState().notify("Password changed.");
      onClose();
    },
    onError: (e) => setError(accountMessage(e)),
  });
  const mismatch = confirm.length > 0 && confirm !== next;
  const short = next.length > 0 && next.length < MIN_PASSWORD;
  const ready = current.length > 0 && next.length >= MIN_PASSWORD && next === confirm && !save.isPending;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setError(null);
    save.mutate();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <Own>
        <DialogContent title="Change password" description={`At least ${MIN_PASSWORD} characters.`}>
          <form onSubmit={submit} className="flex flex-col gap-2" data-testid="password-dialog">
            <Field label="Current password" htmlFor="pw-current">
              <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </Field>
            <Field label="New password" htmlFor="pw-next" hint={short ? `Use at least ${MIN_PASSWORD} characters.` : undefined}>
              <Input id="pw-next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-invalid={short} />
            </Field>
            <Field label="Confirm the new password" htmlFor="pw-confirm" hint={mismatch ? "The two passwords differ." : undefined}>
              <Input
                id="pw-confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                aria-invalid={mismatch}
              />
            </Field>
            {error ? (
              <p role="alert" className="text-12 text-danger" data-testid="password-error">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button onClick={onClose}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={!ready} data-testid="password-save">
                Change password
              </Button>
            </div>
          </form>
        </DialogContent>
      </Own>
    </Dialog>
  );
}

export function ApiKeysDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: keys.apiKeys, queryFn: listApiKeys });
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => createApiKey(name.trim()),
    onSuccess: (result) => {
      setCreated(result.secret);
      setNaming(false);
      setName("");
      void qc.invalidateQueries({ queryKey: keys.apiKeys });
    },
    onError: (e) => setError(accountMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeApiKey(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.apiKeys }),
    onError: (e) => setError(accountMessage(e)),
  });
  const items = list.data ?? [];
  const [revoking, setRevoking] = useState<{ id: string; name: string } | null>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <Own>
        <DialogContent title="API keys" description="Personal keys for tools that act as you." className="w-[min(94vw,640px)]">
          <div className="flex flex-col gap-2" data-testid="keys-dialog">
            {created ? (
              <div className="flex flex-col gap-1 rounded-control border border-default bg-surface p-2" data-testid="key-created">
                <SecretBox value={created} label="the key" testId="key-secret" />
                <p className="text-12 font-medium">Copy it now. It is not shown again.</p>
              </div>
            ) : null}
            {list.isPending ? (
              <Spinner label="Loading keys" />
            ) : items.length === 0 ? (
              <p className="text-12 text-secondary">No keys yet.</p>
            ) : (
              <table className="w-full text-12" data-testid="keys-table">
                <thead className="text-left text-11 text-secondary">
                  <tr>
                    <th className="font-medium">Name</th>
                    <th className="font-medium">Starts with</th>
                    <th className="font-medium">Created</th>
                    <th className="font-medium">Last used</th>
                    <th className="w-16" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((k) => (
                    <tr key={k.id} className="border-t border-default">
                      <td className="py-0.5">{k.name}</td>
                      <td className="font-mono">{k.prefix}</td>
                      <td>{formatWhen(k.createdUtc)}</td>
                      <td>{formatWhen(k.lastUsedUtc)}</td>
                      <td className="text-right">
                        <Button size="sm" variant="danger" onClick={() => setRevoking(k)} disabled={revoke.isPending}>
                          Revoke
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {naming ? (
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!name.trim()) return;
                  setError(null);
                  create.mutate();
                }}
              >
                <Field label="Key name" htmlFor="key-name" className="flex-1">
                  <Input id="key-name" autoFocus value={name} placeholder="Claude Desktop" onChange={(e) => setName(e.target.value)} />
                </Field>
                <Button type="submit" variant="primary" disabled={!name.trim() || create.isPending} data-testid="key-create">
                  Create key
                </Button>
                <Button onClick={() => setNaming(false)}>Cancel</Button>
              </form>
            ) : (
              <div>
                <Button
                  onClick={() => {
                    setCreated(null);
                    setNaming(true);
                  }}
                  data-testid="key-new"
                >
                  New key
                </Button>
              </div>
            )}
            {error ? (
              <p role="alert" className="text-12 text-danger">
                {error}
              </p>
            ) : null}
            <p className="text-11 text-secondary">
              Use a key with Claude Desktop or <code className="font-mono">maquettiste pull</code>. It acts with your role.
            </p>
          </div>
        </DialogContent>
        <Dialog open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)}>
          <DialogContent title="Revoke this key?" description={revoking ? `Revoke the key ${revoking.name}? Anything using it stops working.` : undefined}>
            <div className="flex justify-end gap-2" data-testid="revoke-confirm">
              <Button onClick={() => setRevoking(null)}>Cancel</Button>
              <Button
                variant="danger"
                data-testid="revoke-confirm-apply"
                onClick={() => {
                  if (revoking) revoke.mutate(revoking.id);
                  setRevoking(null);
                }}
              >
                Revoke
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </Own>
    </Dialog>
  );
}
