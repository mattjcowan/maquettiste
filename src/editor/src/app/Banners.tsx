import { useEffect } from "react";
import { CircleAlert, Info, RefreshCw, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useEditor } from "@/state/store";
import { useServices } from "./context";
import { isHostedSession, isLeavingForSignIn, onApiProblem } from "@/api/client";
import * as endpoints from "@/api/endpoints";

/**
 * "New version" after site.deployed with unsaved drafts; "signed out" after a 401. Hosted mode goes to the sign-in page instead
 * (client.ts), unless that would lose unsaved work: then the banner signs in in a new tab, and once the session is back (read
 * when this window gets the focus again) the banner goes and the data is read again, so the drafts can be saved.
 */
export function Banners() {
  const { store, queryClient } = useServices();
  const banner = useEditor(store, (s) => s.banner);
  const hosted = isHostedSession();
  useEffect(
    () =>
      onApiProblem((problem) => {
        if (problem.status !== 401 || isLeavingForSignIn()) return;
        store.getState().setBanner({
          kind: "signed-out",
          text: isHostedSession()
            ? "Your session ended. Your unsaved changes are still here: sign in again in a new tab, then come back to save them."
            : "Your editor session ended (the token changed or the cookie expired). Sign in again to keep editing.",
        });
      }),
    [store],
  );
  const signedOut = banner?.kind === "signed-out" && hosted;
  useEffect(() => {
    if (!signedOut) return;
    const onFocus = () =>
      void endpoints
        .getSession()
        .then(() => {
          if (store.getState().banner?.kind === "signed-out") store.getState().setBanner(null);
          void queryClient.invalidateQueries();
        })
        .catch(() => undefined);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [signedOut, store, queryClient]);
  if (!banner) return null;
  const tone = banner.kind === "signed-out" ? "border-danger" : "border-accent";
  return (
    <div role="alert" className={`flex items-center gap-2 border-b ${tone} bg-surface px-2 py-1 text-13`} data-testid={`banner-${banner.kind}`}>
      {banner.kind === "signed-out" ? <CircleAlert className="size-4 text-danger" aria-hidden /> : <Info className="size-4 text-accent" aria-hidden />}
      <span className="flex-1">{banner.text}</span>
      {signedOut ? (
        <a href="/" target="_blank" rel="noopener" className={buttonVariants({ variant: "primary", size: "sm" })}>
          Sign in again
        </a>
      ) : banner.kind === "deployed" || banner.kind === "signed-out" ? (
        <Button size="sm" variant="primary" onClick={() => window.location.reload()}>
          <RefreshCw />
          {banner.kind === "signed-out" ? "Sign in" : "Reload"}
        </Button>
      ) : null}
      <Button size="icon-sm" variant="ghost" label="Dismiss" onClick={() => store.getState().setBanner(null)}>
        <X />
      </Button>
    </div>
  );
}

export function Notices() {
  const { store } = useServices();
  const notice = useEditor(store, (s) => s.notice);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      if (store.getState().notice?.id === notice.id) store.setState({ notice: null });
    }, 5000);
    return () => clearTimeout(timer);
  }, [notice, store]);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {notice ? (
        <div
          role={notice.level === "error" ? "alert" : "status"}
          data-testid="notice"
          className={`pointer-events-auto max-w-sm rounded-panel border ${notice.level === "error" ? "border-danger" : "border-default"} bg-raised px-2 py-1 text-13 shadow-float`}
        >
          {notice.text}
        </div>
      ) : null}
    </div>
  );
}
