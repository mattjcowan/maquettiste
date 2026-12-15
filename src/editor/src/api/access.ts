// What this person may do in the editor: one answer for every "may I edit?" check. Editing is off while a snapshot is shown
// as of (api/snapshotScope.ts) and for a viewer (hosted mode's lowest role); a viewer sees what a snapshot viewer sees for
// editing controls. The session's role reaches the non-React code (the store, the drafts, undo) through `setSessionRole`.
import { useContext, useSyncExternalStore } from "react";
import { QueryClient, QueryClientContext, useQuery } from "@tanstack/react-query";
import { useSession, keys } from "./queries";
import * as endpoints from "./endpoints";
import { isViewer, setSessionRole } from "./viewerGuard";
import { snapshotScope, SNAPSHOT_READ_ONLY, subscribeSnapshotScope } from "./snapshotScope";

export const VIEWER_READ_ONLY = "You can browse and ask the assistant; an administrator can give you editing rights.";

/** Outside React: may anything be edited right now. */
export function canEditNow(): boolean {
  return !snapshotScope() && !isViewer();
}

/** What an edit attempted without the right says. */
export function readOnlyReason(): string {
  return snapshotScope() ? SNAPSHOT_READ_ONLY : VIEWER_READ_ONLY;
}

/** The one source of truth for editing controls: not as of a snapshot, and a role of editor or above. */
export function useCanEdit(): boolean {
  const asOf = useSyncExternalStore(subscribeSnapshotScope, snapshotScope, () => null);
  const role = useSessionRole();
  return !asOf && role !== "viewer";
}

// A bare grid or field drawn with no query client (a unit test, a story) reads no session: nobody there is a viewer.
const NO_CLIENT = new QueryClient();
function useSessionRole(): string | undefined {
  const client = useContext(QueryClientContext);
  return useQuery({ queryKey: keys.session, queryFn: endpoints.getSession, enabled: !!client }, client ?? NO_CLIENT).data?.user.role;
}

/** True for a viewer (the top bar's badge, the assistant's hints). */
export function useIsViewer(): boolean {
  return useSession().data?.user.role === "viewer";
}

export function useIsHosted(): boolean {
  return useSession().data?.mode === "hosted";
}

export function useIsAdmin(): boolean {
  const session = useSession().data;
  return session?.mode === "hosted" && session.user.role === "admin";
}

/** Keeps the non-React checks (`canEditNow`) in step with the session; assigned during render so the first draw already refuses edits. */
export function useSessionRoleSync(): void {
  setSessionRole(useSession().data?.user.role ?? null);
}
