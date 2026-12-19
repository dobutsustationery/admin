import { seedAdmin, restoreSharedData } from "./admin-data";
import type { Page } from "@playwright/test";
import { test as base, expect as originalExpect } from "./auth";
import { TestStepHelper } from "../helpers/test-step-helper";
const email = "admin-ui@example.com";
export const expect = originalExpect.configure({ timeout: 2000 });
export const test = base.extend<
  { steps: TestStepHelper },
  { adminData: typeof seedAdmin }
>({
  adminData: [
    async ({}, use, info) => {
      if (info.config.workers !== 1)
        throw Error("Admin scenarios share a serial emulator");
      try {
        await use(seedAdmin);
      } finally {
        restoreSharedData();
      }
    },
    { scope: "worker" },
  ],
  fixedEmail: email,
  actionTimeout: 2000,
  navigationTimeout: 2000,
  locale: "en-GB",
  contextOptions: { reducedMotion: "reduce" },
  launchOptions: {
    args: [
      "--disable-gpu",
      "--disable-lcd-text",
      "--disable-skia-runtime-opts",
      "--font-render-hinting=none",
      "--disable-font-subpixel-positioning",
      "--force-device-scale-factor=1",
      "--force-color-profile=srgb",
    ],
  },
  steps: async ({ authenticatedPage: page, request, adminData }, use, info) => {
    await adminData(request);
    await page.clock.setFixedTime(new Date("2025-01-15T10:00:00Z"));
    await use(new TestStepHelper(page, info));
  },
});

// Firebase restores the identity before the app finishes checking Google
// scopes. Only then does it fetch the event configuration and mount a header.
export async function waitForAdminIdentity(page: Page) {
  await page.waitForFunction(
    (expected) =>
      (window as any).__firebaseAuth?.currentUser?.email === expected,
    email,
    { timeout: 2000 },
  );
  await expect(
    page.getByRole("progressbar", { name: "Initializing authentication..." }),
  ).toHaveCount(0);
}

export async function waitForAdminHeader(page: Page) {
  await waitForAdminIdentity(page);
  await expect(page.getByRole("banner", { name: "Admin" })).toBeVisible();
}

export async function waitForAdmin(page: Page) {
  await waitForAdminHeader(page);
  await expect(page.locator(".loading-overlay")).toHaveCount(0);
}
