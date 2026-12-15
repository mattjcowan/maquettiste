// Hosted mode and named accounts (mock `?mock=hosted`): a viewer sees the editor read-only with a badge, and an administrator
// creates a user (the link is shown once) and approves a sign-up request in Settings › Users. An empty server (`fresh`) shows the
// first-run screen. Settings › Backups takes a backup and keeps the bucket's secret without showing it. The account menu explains
// how to connect Claude Desktop.
import { card, expect, openEditor, test } from "./fixtures";

test("a viewer sees a read-only editor and the Viewer badge", async ({ page }) => {
  await openEditor(page, "/?mock=hosted,role-viewer");
  await expect(page.getByTestId("viewer-badge")).toHaveText("Viewer");
  await card(page, "Invoice").click();
  const name = page.getByTestId("inspector").getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toHaveValue("Invoice");
  await expect(name).toHaveAttribute("readonly", "");
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  // The assistant stays open to a viewer.
  await expect(page.getByTestId("assistant-toggle")).toBeEnabled();
  // Users are for administrators.
  await page.getByTestId("rail-settings").click();
  await expect(page.getByRole("tab", { name: "Users" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Backups" })).toHaveCount(0);
});

test("a viewer is offered no way to create, delete or change an entity", async ({ page }) => {
  await openEditor(page, "/?mock=hosted,role-viewer");
  await expect(page.getByTestId("new-entity")).toHaveCount(0);
  await card(page, "Invoice").click();
  const inspector = page.getByTestId("inspector");
  await expect(inspector.getByRole("combobox", { name: "Domain" })).toBeDisabled();
  await expect(inspector.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
  await inspector.getByRole("button", { name: "Open editor" }).click();
  await expect(page.getByRole("grid", { name: /attributes/i })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add attribute" })).toHaveCount(0);
});

test("an administrator creates a user and approves a request", async ({ page }) => {
  await openEditor(page, "/?mock=hosted");
  await expect(page.getByTestId("viewer-badge")).toHaveCount(0);
  await page.getByTestId("rail-settings").click();
  await page.getByRole("tab", { name: "Users" }).click();
  const users = page.getByTestId("users-settings");

  await users.getByTestId("user-new").click();
  const dialog = page.getByTestId("new-user-dialog");
  await dialog.getByLabel("Display name").fill("Robin Hale");
  await dialog.getByLabel("Username").fill("robin");
  await dialog.getByTestId("new-user-create").click();
  const secret = page.getByTestId("user-credential");
  await expect(secret).toContainText("The link works once and expires in 7 days.");
  await expect(secret.getByTestId("user-secret")).toContainText("/invite/");
  await secret.getByTestId("user-credential-done").click();
  await expect(users.getByTestId("user-robin")).toBeVisible();

  const pending = users.getByTestId("pending-sam");
  await expect(pending).toBeVisible();
  await pending.getByRole("combobox").selectOption("editor");
  await pending.getByTestId("approve-sam").click();
  await expect(users.getByTestId("pending-sam")).toHaveCount(0);
  await expect(users.getByTestId("user-sam").getByRole("combobox")).toHaveValue("editor");

  // The last administrator cannot be demoted.
  await users.getByTestId("user-admin").getByRole("combobox").selectOption("viewer");
  await expect(users.getByTestId("users-error")).toHaveText("There must be at least one administrator.");
});

test("an administrator backs up now and saves a bucket whose secret then only shows as set", async ({ page }) => {
  await openEditor(page, "/?mock=hosted");
  await page.getByTestId("rail-settings").click();
  await page.getByRole("tab", { name: "Backups" }).click();
  const backups = page.getByTestId("backups-settings");
  await expect(backups.getByText("No backups yet.")).toBeVisible();
  await backups.getByTestId("backups-now").click();
  await expect(backups.getByTestId("backup-row")).toHaveCount(1);
  await expect(backups.getByTestId("backups-last-run")).toContainText("worked.");

  await backups.getByLabel("Also copy each backup to an S3-compatible bucket").check();
  await backups.getByLabel("Address", { exact: true }).fill("https://s3.example.com");
  await backups.getByLabel("Bucket", { exact: true }).fill("company-backups");
  await backups.getByLabel("Access key", { exact: true }).fill("AKIDEXAMPLE");
  await backups.getByLabel("Secret key", { exact: true }).fill("a-secret-value");
  await backups.getByTestId("backups-save").click();
  await expect(backups.getByTestId("backups-secret-set")).toHaveText("set");
  await expect(backups.getByLabel("Secret key", { exact: true })).toHaveValue("");
});

test("an empty server asks an administrator to set up its model, and tells others to wait", async ({ page }) => {
  await page.goto("/?mock=hosted,fresh,role-viewer");
  await expect(page.getByTestId("first-run-waiting")).toHaveText("This server has no model yet. An administrator sets it up.");

  await page.goto("/?mock=hosted,fresh");
  await expect(page.getByRole("heading", { name: "Set up this server's model" })).toBeVisible();
  await expect(page.getByTestId("first-run-upload")).toContainText("maquettiste snapshot export --current --packs --out model.zip");
  await page.getByLabel("Project name").fill("Acme");
  await page.getByTestId("first-run-empty-submit").click();
  await expect(page.getByTestId("shell")).toBeVisible();
  await expect(page.getByTestId("first-run")).toHaveCount(0);
});

test("the account menu shows how to use the server from Claude Desktop", async ({ page }) => {
  await openEditor(page, "/?mock=hosted");
  await page.getByTestId("rail-account").click();
  await page.getByTestId("account-claude-desktop").click();
  const dialog = page.getByTestId("claude-desktop-dialog");
  await expect(dialog.getByTestId("mcp-address")).toHaveText(/^https?:\/\/[^/]+\/mcp$/);
  await dialog.getByTestId("mcp-make-key").click();
  const key = (await dialog.getByTestId("mcp-key").textContent()) ?? "";
  expect(key).toMatch(/^mq_/);
  const config = dialog.getByTestId("mcp-config");
  await expect(config).toContainText('"--url"');
  await expect(config).toContainText(`"MAQUETTISTE_MCP_KEY": "${key}"`);
});
