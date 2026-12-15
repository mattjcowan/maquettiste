// Hosted mode's account operations (tags `account`, `users`, `server`): the person's own password and API keys, the
// administrator's user list and the server's own settings. In local mode every one of them answers 404 `not-hosted`.
import { api, ApiProblem } from "./client";
import type { components } from "./types";

type S = components["schemas"];
export type UserInfo = S["UserInfo"];
export type UserCredential = S["UserCredential"];
export type UserCreateRequest = S["UserCreateRequest"];
export type UserUpdateRequest = S["UserUpdateRequest"];
export type ApiKeyInfo = S["ApiKeyInfo"];
export type ApiKeyCreated = S["ApiKeyCreated"];
export type ServerSettings = S["ServerSettings"];
export type Role = S["Role"];

function must<T>(data: T | undefined, response: Response): T {
  if (data === undefined) throw new ApiProblem(response.status, null, `Empty answer (HTTP ${response.status})`);
  return data;
}

export async function changePassword(current: string, next: string, confirm: string): Promise<void> {
  await api().POST("/api/account/password", { body: { current, next, confirm } });
}

export async function listApiKeys(): Promise<ApiKeyInfo[]> {
  const { data, response } = await api().GET("/api/account/keys");
  return must(data, response);
}

export async function createApiKey(name: string): Promise<ApiKeyCreated> {
  const { data, response } = await api().POST("/api/account/keys", { body: { name } });
  return must(data, response);
}

export async function revokeApiKey(id: string): Promise<void> {
  await api().DELETE("/api/account/keys/{id}", { params: { path: { id } } });
}

export async function listUsers(): Promise<UserInfo[]> {
  const { data, response } = await api().GET("/api/users");
  return must(data, response);
}

export async function createUser(body: UserCreateRequest): Promise<UserCredential> {
  const { data, response } = await api().POST("/api/users", { body });
  return must(data, response);
}

export async function updateUser(id: string, body: UserUpdateRequest): Promise<UserInfo> {
  const { data, response } = await api().PATCH("/api/users/{id}", { params: { path: { id } }, body });
  return must(data, response);
}

export async function deleteUser(id: string): Promise<void> {
  await api().DELETE("/api/users/{id}", { params: { path: { id } } });
}

export async function createUserLink(id: string): Promise<UserCredential> {
  const { data, response } = await api().POST("/api/users/{id}/link", { params: { path: { id } } });
  return must(data, response);
}

export async function approveUser(id: string, role: Role): Promise<UserInfo> {
  const { data, response } = await api().POST("/api/users/{id}/approve", { params: { path: { id } }, body: { role } });
  return must(data, response);
}

export async function getServerSettings(): Promise<ServerSettings> {
  const { data, response } = await api().GET("/api/server/settings");
  return must(data, response);
}

export async function saveServerSettings(body: ServerSettings): Promise<ServerSettings> {
  const { data, response } = await api().PUT("/api/server/settings", { body });
  return must(data, response);
}

/** The plain sentence for an account problem; the server's own title is kept when it is already one. */
export function accountMessage(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "last-admin") return "There must be at least one administrator.";
    if (error.code === "username-taken") return "That username is taken.";
    return error.problem?.detail ? `${error.message} ${error.problem.detail}` : error.message;
  }
  return error instanceof Error ? error.message : "Something went wrong.";
}
