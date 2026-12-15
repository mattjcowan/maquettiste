// Settings › Users (hosted mode, administrators): the accounts of this server, the sign-up requests waiting for approval,
// and the switch that lets people ask for an account. Accounts live on the server, never in the model.
import { useState, type FormEvent } from "react";
import { MoreHorizontal } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { keys, useSession } from "@/api/queries";
import {
  accountMessage,
  approveUser,
  createUser,
  createUserLink,
  deleteUser,
  getServerSettings,
  listUsers,
  saveServerSettings,
  updateUser,
  type Role,
  type ServerSettings,
  type UserCredential,
  type UserInfo,
} from "@/api/accounts";
import { formatWhen, SecretBox } from "@/app/SecretBox";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/menu";
import { SectionTitle, Spinner } from "@/components/ui/misc";

const ROLES: { value: Role; label: string }[] = [
  { value: "viewer", label: "Viewer" },
  { value: "editor", label: "Editor" },
  { value: "admin", label: "Admin" },
];
const STATUS_LABEL = { active: "Active", pending: "Pending", blocked: "Blocked" } as const;

/** The server's settings: the query, and a save that replaces the cached value and refreshes the session's copy. */
export function useServerSettings() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: keys.serverSettings, queryFn: getServerSettings });
  const save = useMutation({
    mutationFn: (next: ServerSettings) => saveServerSettings(next),
    onSuccess: (saved) => {
      qc.setQueryData(keys.serverSettings, saved);
      void qc.invalidateQueries({ queryKey: keys.session });
      void qc.invalidateQueries({ queryKey: ["assist"] });
    },
  });
  return { query, save };
}

export function UsersSettings() {
  const qc = useQueryClient();
  const me = useSession().data?.user;
  const users = useQuery({ queryKey: keys.users, queryFn: listUsers });
  const { query: server, save: saveServer } = useServerSettings();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [credential, setCredential] = useState<{ result: UserCredential; why: "new" | "link" } | null>(null);
  const [deleting, setDeleting] = useState<UserInfo | null>(null);
  const [rejecting, setRejecting] = useState<UserInfo | null>(null);
  const [roles, setRoles] = useState<Record<string, Role>>({});

  const refresh = () => void qc.invalidateQueries({ queryKey: keys.users });
  const run = <T,>(work: Promise<T>, then?: (value: T) => void) => {
    setError(null);
    work.then(
      (value) => {
        refresh();
        then?.(value);
      },
      (e: unknown) => setError(accountMessage(e)),
    );
  };

  if (users.isPending) return <Spinner label="Loading users" />;
  if (users.isError) return <p className="text-12 text-danger">The users could not be read: {accountMessage(users.error)}</p>;
  const all = users.data ?? [];
  const pending = all.filter((u) => u.status === "pending");
  const accounts = all.filter((u) => u.status !== "pending");

  return (
    <section className="flex max-w-5xl flex-col gap-3" aria-label="Users" data-testid="users-settings">
      <div className="flex items-start gap-3">
        <CheckboxField
          id="users-signup"
          label="Allow sign-up requests"
          checked={server.data?.signUpRequests ?? false}
          disabled={!server.data || saveServer.isPending}
          onChange={(v) => {
            if (!server.data) return;
            setError(null);
            saveServer.mutate({ ...server.data, signUpRequests: v }, { onError: (e) => setError(accountMessage(e)) });
          }}
        />
        <p className="flex-1 pt-0.5 text-11 text-secondary">
          People can ask for an account from the sign-in page. Nobody gets in until an administrator approves.
        </p>
        <Button variant="primary" onClick={() => setAdding(true)} data-testid="user-new">
          New user
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-12 text-danger" data-testid="users-error">
          {error}
        </p>
      ) : null}

      {pending.length ? (
        <div className="flex flex-col gap-1 rounded-control border border-default bg-surface p-2" data-testid="users-pending">
          <SectionTitle>Requests waiting for approval</SectionTitle>
          <table className="w-full text-12">
            <thead className="text-left text-11 text-secondary">
              <tr>
                <th className="font-medium">Name</th>
                <th className="font-medium">Username</th>
                <th className="font-medium">Email</th>
                <th className="font-medium">Requested</th>
                <th className="font-medium">Role</th>
                <th className="w-40" />
              </tr>
            </thead>
            <tbody>
              {pending.map((u) => (
                <tr key={u.id} className="border-t border-default" data-testid={`pending-${u.username}`}>
                  <td className="py-0.5">{u.displayName}</td>
                  <td className="font-mono">{u.username}</td>
                  <td>{u.email ?? "—"}</td>
                  <td>{formatWhen(u.createdUtc)}</td>
                  <td>
                    <Select
                      aria-label={`Role for ${u.displayName}`}
                      className="h-6 w-24"
                      value={roles[u.id] ?? "viewer"}
                      onChange={(e) => setRoles({ ...roles, [u.id]: e.target.value as Role })}
                    >
                      {ROLES.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="text-right">
                    <span className="inline-flex gap-1">
                      <Button size="sm" variant="primary" onClick={() => run(approveUser(u.id, roles[u.id] ?? "viewer"))} data-testid={`approve-${u.username}`}>
                        Approve
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => setRejecting(u)}>
                        Reject
                      </Button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <table className="w-full text-12" data-testid="users-table">
        <thead className="text-left text-11 text-secondary">
          <tr>
            <th className="font-medium">Name</th>
            <th className="font-medium">Username</th>
            <th className="font-medium">Email</th>
            <th className="font-medium">Role</th>
            <th className="font-medium">Status</th>
            <th className="font-medium">Last sign-in</th>
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {accounts.map((u) => (
            <tr key={u.id} className="border-t border-default" data-testid={`user-${u.username}`}>
              <td className="py-0.5">{u.displayName}</td>
              <td className="font-mono">{u.username}</td>
              <td>{u.email ?? "—"}</td>
              <td>
                <Select
                  aria-label={`Role of ${u.displayName}`}
                  className="h-6 w-24"
                  value={u.role}
                  onChange={(e) => run(updateUser(u.id, { role: e.target.value as Role }))}
                >
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </Select>
              </td>
              <td>
                {STATUS_LABEL[u.status]}
                {u.linkExpiresUtc ? <span className="text-secondary"> · link waiting</span> : null}
              </td>
              <td>{formatWhen(u.lastSignInUtc)}</td>
              <td>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="icon-row" variant="ghost" label={`Actions for ${u.displayName}`} data-testid={`user-menu-${u.username}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => run(createUserLink(u.id), (result) => setCredential({ result, why: "link" }))}>
                      New one-time link
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={u.id === me?.id} onSelect={() => run(updateUser(u.id, { blocked: u.status !== "blocked" }))}>
                      {u.status === "blocked" ? "Allow sign-in" : "Block"}
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={u.id === me?.id} onSelect={() => setDeleting(u)}>
                      Delete…
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {adding ? (
        <NewUserDialog
          onClose={() => setAdding(false)}
          onCreated={(result) => {
            setAdding(false);
            setCredential({ result, why: "new" });
            refresh();
          }}
        />
      ) : null}
      {credential ? <CredentialDialog credential={credential.result} onClose={() => setCredential(null)} /> : null}
      {deleting ? (
        <Confirm
          title={`Delete ${deleting.displayName}?`}
          text="The account and its API keys are removed. Their work in the model stays."
          action="Delete"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            run(deleteUser(deleting.id));
            setDeleting(null);
          }}
        />
      ) : null}
      {rejecting ? (
        <Confirm
          title={`Reject the request from ${rejecting.displayName}?`}
          text="The request is removed. They can ask again if sign-up requests are on."
          action="Reject"
          onClose={() => setRejecting(null)}
          onConfirm={() => {
            run(deleteUser(rejecting.id));
            setRejecting(null);
          }}
        />
      ) : null}
    </section>
  );
}

function Confirm({ title, text, action, onClose, onConfirm }: { title: string; text: string; action: string; onClose: () => void; onConfirm: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={title} description={text}>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={onConfirm} data-testid="users-confirm">
            {action}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Why a username cannot be used, or null: the server lower-cases it and takes 3 to 64 of letters, digits, dot, dash and underscore. */
export function usernameProblem(raw: string): string | null {
  const name = raw.trim();
  if (/[^A-Za-z0-9._-]/.test(name)) return "Use only lowercase letters, digits, dot, dash or underscore.";
  if (name.length < 3) return "At least 3 characters: lowercase letters, digits, dot, dash or underscore.";
  if (name.length > 64) return "At most 64 characters.";
  return null;
}

function NewUserDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (result: UserCredential) => void }) {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [how, setHow] = useState<"link" | "password">("link");
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => createUser({ displayName: displayName.trim(), username: username.trim(), email: email.trim() || null, role, credential: how }),
    onSuccess: onCreated,
    onError: (e) => setError(accountMessage(e)),
  });
  const nameProblem = usernameProblem(username);
  const ready = displayName.trim() !== "" && nameProblem === null && !create.isPending;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setError(null);
    create.mutate();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title="New user" description="Choose how they get in.">
        <form onSubmit={submit} className="flex flex-col gap-2" data-testid="new-user-dialog">
          <Field label="Display name" htmlFor="nu-name">
            <Input id="nu-name" autoFocus value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </Field>
          <Field label="Username" htmlFor="nu-username" hint={nameProblem ? undefined : "3 to 64 characters: letters, digits, dot, dash and underscore."}>
            <Input
              id="nu-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              aria-invalid={(username.trim() !== "" && nameProblem !== null) || undefined}
              aria-describedby={username.trim() !== "" && nameProblem ? "nu-username-problem" : undefined}
            />
            {username.trim() !== "" && nameProblem ? (
              <p id="nu-username-problem" className="text-11 text-danger" data-testid="new-user-username-problem">
                {nameProblem}
              </p>
            ) : null}
          </Field>
          <Field label="Email (optional)" htmlFor="nu-email">
            <Input id="nu-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Role" htmlFor="nu-role">
              <Select id="nu-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="How they get in" htmlFor="nu-how">
              <Select id="nu-how" value={how} onChange={(e) => setHow(e.target.value as "link" | "password")}>
                <option value="link">One-time link</option>
                <option value="password">Temporary password</option>
              </Select>
            </Field>
          </div>
          {error ? (
            <p role="alert" className="text-12 text-danger" data-testid="new-user-error">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!ready} data-testid="new-user-create">
              Create user
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CredentialDialog({ credential, onClose }: { credential: UserCredential; onClose: () => void }) {
  const secret = credential.link ?? credential.password ?? "";
  const isLink = credential.link !== null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={isLink ? `One-time link for ${credential.user.displayName}` : `Temporary password for ${credential.user.displayName}`}>
        <div className="flex flex-col gap-2" data-testid="user-credential">
          <SecretBox value={secret} label={isLink ? "the link" : "the password"} testId="user-secret" />
          <p className="text-12">Send it to them yourself. {isLink ? "The link works once and expires in 7 days." : "They must change it at first sign-in."}</p>
          <p className="text-12 font-medium">Copy it now. It is not shown again.</p>
          <div className="flex justify-end">
            <Button variant="primary" onClick={onClose} data-testid="user-credential-done">
              Done
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
