import { seedAdmin, restoreSharedData } from "./admin-data";
import type { Page } from "@playwright/test";
import { test as base, expect as originalExpect } from "./auth";
import { TestStepHelper } from "../helpers/test-step-helper";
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
  fixedEmail: "admin-ui@example.com",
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

// A cold start restores Firebase auth first, then replays inventory history.
// Check both transitions, since the overlay is also absent before app startup.
export async function waitForAdmin(page: Page) {
  await expect(page.getByRole("banner", { name: "Admin" })).toBeVisible();
  await expect(page.locator(".loading-overlay")).toHaveCount(0);
}
