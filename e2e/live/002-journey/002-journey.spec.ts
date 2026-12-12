import type { Page } from "@playwright/test";
import { test, expect } from "../../live/fixtures";
import { createScreenshotHelper } from "../../helpers/screenshot-helper";
import { TestDocumentationHelper } from "../../helpers/test-documentation-helper";
import * as path from "path";

const PREFERRED_MEDIA_ITEM_ID =
  process.env.E2E_GOOGLE_PREFERRED_MEDIA_ITEM_ID ?? "IMG_8103.heic";
const LIVE_IMPORT_TIMEOUT_MS = Number(
  process.env.E2E_LIVE_IMPORT_TIMEOUT_MS ?? "30000",
);
const LIVE_IMPORT_RETRIES = Number(process.env.E2E_LIVE_IMPORT_RETRIES ?? "1");
const LIVE_002_TEST_TIMEOUT_MS = Number(
  process.env.E2E_LIVE_002_TEST_TIMEOUT_MS ?? "150000",
);

async function waitForVisibleImagesToRender(page: any) {
  await page.evaluate(async () => {
    const visibleImages = Array.from(document.querySelectorAll("img")).filter(
      (img) => {
        const el = img as HTMLImageElement;
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return (
          el.offsetParent !== null &&
          style.visibility !== "hidden" &&
          style.display !== "none" &&
          rect.width > 0 &&
          rect.height > 0
        );
      },
    ) as HTMLImageElement[];

    await Promise.all(
      visibleImages.map(async (img) => {
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            const done = () => resolve();
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
          });
        }

        if (typeof img.decode === "function") {
          try {
            await img.decode();
          } catch {
            // decode() can reject even after paint; continue.
          }
        }
      }),
    );

    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  });
}

async function importSinglePhotoFromAlbum(
  page: Page,
  preferredId: string | null,
) {
  const importOnce = async () =>
    await page.evaluate(
      async ({ preferredId, timeoutMs }) => {
        const readPhotosState = () => {
          const runtimeStore =
            (window as any).__store || (window as any).testHelpers?.store;
          return runtimeStore?.getState?.()?.photos || null;
        };
        const withTimeout = async <T>(
          promise: Promise<T>,
          label: string,
        ): Promise<T> => {
          return await Promise.race([
            promise,
            new Promise<T>((_, reject) => {
              setTimeout(() => {
                const state = readPhotosState();
                reject(
                  new Error(
                    `${label} timed out after ${timeoutMs}ms (selected=${(state?.selected || []).length})`,
                  ),
                );
              }, timeoutMs);
            }),
          ]);
        };

        const albumHook = (window as any).__E2E_IMPORT_PHOTOS_FROM_ALBUM__;
        if (typeof albumHook !== "function") {
          return {
            ok: false,
            error: "Missing __E2E_IMPORT_PHOTOS_FROM_ALBUM__ hook",
          };
        }
        try {
          let result: any = null;
          const importSource = "photos-album";
          try {
            result =
              typeof preferredId === "string" && preferredId.trim().length > 0
                ? await withTimeout(
                    albumHook("replace", 1, preferredId),
                    "Album import (preferred)",
                  )
                : await withTimeout(albumHook("replace", 1), "Album import");
          } catch {
            result = await withTimeout(
              albumHook("replace", 1),
              "Album import (fallback)",
            );
          }

          const state = readPhotosState();
          return {
            ok: true,
            importedCount: result?.importedItems?.length || 0,
            importedPhotoId: result?.importedItems?.[0]?.id || null,
            importSource,
            selectedCount: (state?.selected || []).length,
          };
        } catch (error) {
          return { ok: false, error: String(error) };
        }
      },
      { preferredId, timeoutMs: LIVE_IMPORT_TIMEOUT_MS },
    );

  let lastResult: any = null;
  for (let attempt = 0; attempt <= LIVE_IMPORT_RETRIES; attempt++) {
    lastResult = await importOnce();
    if (lastResult?.ok && (lastResult.importedCount || 0) > 0)
      return lastResult;

    const errorText = String(lastResult?.error || "");
    const retryable =
      errorText.includes("timed out") || errorText.includes("Preferred photo");
    if (!retryable || attempt === LIVE_IMPORT_RETRIES) break;

    console.warn(
      `[live-002] Album import attempt ${attempt + 1} failed (${errorText}). Retrying...`,
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  return lastResult;
}

test.describe("Live Journey", () => {
  test.beforeEach(async ({ page, sandboxId }) => {
    expect(sandboxId).toBeTruthy();
    await page.goto("/photos");
    await expect(page.getByTestId("selection-area")).toBeVisible({
      timeout: 30000,
    });
  });

  test("Group an imported photo by a fixed classification", async ({
    page,
    sandboxId,
  }, testInfo) => {
    test.setTimeout(LIVE_002_TEST_TIMEOUT_MS);
    expect(sandboxId).toBeTruthy();
    const screenshots = createScreenshotHelper();
    const docHelper = new TestDocumentationHelper(path.dirname(testInfo.file));

    docHelper.setMetadata(
      "Live Journey (Photos Categorization)",
      "**As a** catalog operator, **I want to** categorize incoming photos from real connected services **so that** listing creation starts from correctly grouped images.",
    );

    const selectedQueue = page.getByTestId("selected-queue");
    const selectedThumbs = selectedQueue.locator(
      '[data-testid^="photo-thumbnail-"]',
    );

    await page.waitForFunction(
      () =>
        typeof (window as any).__E2E_IMPORT_PHOTOS_FROM_ALBUM__ === "function",
      undefined,
      { timeout: 15000 },
    );

    const importResult = await importSinglePhotoFromAlbum(
      page,
      PREFERRED_MEDIA_ITEM_ID,
    );

    expect(importResult.ok, importResult.error).toBeTruthy();
    expect(
      importResult.importedCount,
      "Album import returned 0 items. Run fixtures:google:sync before live E2E.",
    ).toBeGreaterThan(0);
    expect(
      importResult.importedCount,
      `Import source=${importResult.importSource || "unknown"}`,
    ).toBeGreaterThan(0);
    expect(
      importResult.importedPhotoId,
      `Import source=${importResult.importSource || "unknown"} importedCount=${importResult.importedCount} selectedCount=${importResult.selectedCount}`,
    ).toBeTruthy();

    await expect(async () => {
      expect(await selectedThumbs.count()).toBeGreaterThan(0);
    }).toPass({ timeout: 30000 });

    const chosenPhotoId = importResult.importedPhotoId as string;
    const chosenThumb = page.getByTestId(`photo-thumbnail-${chosenPhotoId}`);

    await page.waitForFunction(
      (photoId) => {
        const runtimeStore =
          (window as any).__store || (window as any).testHelpers?.store;
        const state = runtimeStore?.getState?.()?.photos;
        if (!state || !photoId) return false;
        const selected = (state.selected || []).find(
          (item: any) => item.id === photoId,
        );
        return !!selected;
      },
      chosenPhotoId,
      { timeout: 30000 },
    );
    await page.waitForFunction(
      (photoId) => {
        const runtimeStore =
          (window as any).__store || (window as any).testHelpers?.store;
        const photos = runtimeStore?.getState?.()?.photos;
        if (!photos || !photoId) return false;
        const selected = (photos.selected || []).find(
          (item: any) => item.id === photoId,
        );
        const baseUrl = selected?.baseUrl || "";
        return (
          typeof baseUrl === "string" &&
          baseUrl.includes("lh3.googleusercontent.com/d/")
        );
      },
      chosenPhotoId,
      { timeout: 15000 },
    );
    await expect(chosenThumb).toBeVisible({ timeout: 60000 });
    await expect(chosenThumb).toHaveAttribute("data-photo-state", "ready", {
      timeout: 90000,
    });
    await expect
      .poll(
        async () => {
          const img = chosenThumb.locator("img").first();
          if ((await img.count()) === 0) return false;
          return await img.evaluate(
            (node: HTMLImageElement) => node.complete && node.naturalWidth > 0,
          );
        },
        { timeout: 30000 },
      )
      .toBe(true);

    const initialChecks = [
      {
        description: "Photos page is visible and interactive",
        check: async () =>
          await expect(page.getByTestId("selection-area")).toBeVisible(),
      },
      {
        description: "Selection controls are visible",
        check: async () => {
          await expect(
            page.locator("button", { hasText: "Select Photos" }),
          ).toBeVisible();
          await expect(
            page.locator("button", { hasText: "Add Photos" }),
          ).toBeVisible();
        },
      },
    ];

    docHelper.addStep(
      "Initial Photos State",
      "000-initial-photos-state.png",
      initialChecks,
    );
    await screenshots.capture(page, "initial-photos-state", {
      fullPage: true,
      programmaticCheck: async () => {
        for (const c of initialChecks) await c.check();
        await waitForVisibleImagesToRender(page);
      },
    });

    const jan = "4901234567894";
    let classifications = 0;
    await page.route(
      "https://generativelanguage.googleapis.com/**",
      async (route) => {
        const request = route.request();
        if (
          request.method() !== "POST" ||
          !new URL(request.url()).pathname.endsWith(":generateContent")
        ) {
          return route.abort();
        }
        classifications++;
        await route.fulfill({
          json: { candidates: [{ content: { parts: [{ text: jan }] } }] },
        });
      },
    );

    // Keep the synthetic classification out of the shared Drive fixture.
    await page.route("https://www.googleapis.com/drive/v3/files/*", (route) => {
      if (route.request().method() === "PATCH") {
        return route.fulfill({ json: {} });
      }
      return route.fallback();
    });

    // Force the classification path even if the file already has metadata.
    await page
      .getByRole("button", { name: "Re-categorize", exact: true })
      .click();
    const group = page.getByTestId(`group-${jan}`);
    const finalChecks = [
      {
        description:
          "The fixture is classified once and leaves the selection queue",
        check: async () => {
          await expect(group).toBeVisible({ timeout: 30000 });
          expect(classifications).toBe(1);
          await expect(selectedThumbs).toHaveCount(0);
        },
      },
      {
        description: `JAN ${jan} contains the imported photo, fully loaded`,
        check: async () => {
          await expect(chosenThumb).toHaveCount(1);
          await expect(
            group.getByTestId(`photo-thumbnail-${chosenPhotoId}`),
          ).toHaveAttribute("data-photo-state", "ready");
        },
      },
    ];

    docHelper.addStep(
      "Post Categorization State",
      "001-post-categorization-state.png",
      finalChecks,
    );
    await screenshots.capture(page, "post-categorization-state", {
      fullPage: true,
      programmaticCheck: async () => {
        for (const c of finalChecks) await c.check();
        await waitForVisibleImagesToRender(page);
      },
    });

    docHelper.writeReadme();
  });
});
