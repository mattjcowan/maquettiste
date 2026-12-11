// The workspace screens are lazy chunks. They load when the rail button is hovered or focused, and all of them once the
// app is idle after its first draw, so switching screens does not show a full-screen spinner.
import { lazy, type ComponentType } from "react";
import type { Workspace } from "@/state/store";

const LOADERS: Record<Workspace, () => Promise<ComponentType>> = {
  entities: () => import("@/workspaces/entities/EntitiesWorkspace").then((m) => m.EntitiesWorkspace),
  "reference-data": () => import("@/workspaces/reference-data/ReferenceDataWorkspace").then((m) => m.ReferenceDataWorkspace),
  database: () => import("@/workspaces/database/DatabaseWorkspace").then((m) => m.DatabaseWorkspace),
  generate: () => import("@/workspaces/generate/GenerateWorkspace").then((m) => m.GenerateWorkspace),
  settings: () => import("@/workspaces/settings/SettingsWorkspace").then((m) => m.SettingsWorkspace),
};

const WORKSPACES = Object.keys(LOADERS) as Workspace[];

const view = (w: Workspace) => lazy(() => LOADERS[w]().then((c) => ({ default: c })));

export const WORKSPACE_VIEWS: Record<Workspace, ComponentType> = {
  entities: view("entities"),
  "reference-data": view("reference-data"),
  database: view("database"),
  generate: view("generate"),
  settings: view("settings"),
};

const loaded = new Set<Workspace>();

/** Starts loading a workspace's chunk (a second call reuses the same import). A failed load is left to the screen itself. */
export function preloadWorkspace(workspace: Workspace): Promise<void> {
  return LOADERS[workspace]().then(
    () => void loaded.add(workspace),
    () => undefined,
  );
}

export const isWorkspaceLoaded = (workspace: Workspace) => loaded.has(workspace);

/** Preloads every workspace once the browser is idle; returns the cancel function. */
export function preloadAllWorkspaces(): () => void {
  const run = () => WORKSPACES.forEach(preloadWorkspace);
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(run, { timeout: 3000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 500);
  return () => clearTimeout(id);
}
