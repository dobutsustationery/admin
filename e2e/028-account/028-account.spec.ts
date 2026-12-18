import { test, expect, waitForAdmin } from "../fixtures/admin";
test("Manage access without losing the account", async ({ page, steps }) => {
  steps.setMetadata(
    "Account",
    "As shop staff I can check Google permissions, test Drive and sign out.",
  );
  await page.goto("/account");
  const target = page.getByRole("main");
  await steps.step("disconnected", {
    target,
    description: "Account is signed in without a Google grant",
    verifications: [
      {
        spec: "The correct account is visible",
        check: async () => {
          await waitForAdmin(page);
          await expect(target.getByText("admin-ui@example.com")).toBeVisible();
        },
      },
      {
        spec: "The build is visible and Google can be connected",
        check: async () => {
          await expect(target).toContainText("Build 1234abcd");
          await expect(
            target.getByRole("button", { name: "Connect Google" }),
          ).toBeEnabled();
        },
      },
    ],
  });
  await page.evaluate(() =>
    localStorage.setItem(
      "google_photos_access_token",
      JSON.stringify({
        access_token: "fixture-only",
        expires_at: Date.now() + 3600000,
        scope: "https://www.googleapis.com/auth/drive.file",
      }),
    ),
  );
  await page.route("https://www.googleapis.com/drive/v3/files?*", (route) =>
    route.fulfill({ json: { files: [] } }),
  );
  await page.reload();
  await waitForAdmin(page);
  await target.getByRole("button", { name: "Test Drive access" }).click();
  await steps.step("drive", {
    target,
    description: "Drive check succeeds with Photos still unavailable",
    verifications: [
      {
        spec: "Drive verification is visible",
        check: () =>
          expect(target.getByRole("status")).toContainText("succeeded"),
      },
      {
        spec: "Photos permission remains missing",
        check: () =>
          expect(target.getByText("Permission missing")).toBeVisible(),
      },
      {
        spec: "No token is displayed",
        check: () => expect(target).not.toContainText("fixture-only"),
      },
    ],
  });
  await page.route("https://www.googleapis.com/drive/v3/files?*", (route) =>
    route.fulfill({ status: 403 }),
  );
  await target.getByRole("button", { name: "Test Drive access" }).click();
  await steps.step("drive-failed", {
    target,
    description: "A rejected Drive request explains how to recover",
    verifications: [
      {
        spec: "The error shows the status and next action",
        check: () =>
          expect(target.getByRole("alert")).toContainText(
            "Drive check failed (403). Check folder permissions or reconnect Google.",
          ),
      },
      {
        spec: "A previous verification is cleared",
        check: () => expect(target.getByText("Verified")).toHaveCount(0),
      },
    ],
  });
  await target.getByText("Local data").click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await target.getByRole("button", { name: "Clear cache and reload" }).click();
  await expect(target.getByText("Clear cache and reload")).toBeVisible();
  await target.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
  await expect(page.getByRole("combobox")).toHaveCount(0);
  steps.generateDocs();
});
