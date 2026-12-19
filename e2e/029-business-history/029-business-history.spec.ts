import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import {
  test,
  expect,
  waitForAdmin,
  waitForAdminHeader,
} from "../fixtures/admin";

test("Business replay measures completed pages", async ({ page, steps }) => {
  steps.setMetadata(
    "Loading business history",
    "As shop staff I can see how much history has loaded before opening Today.",
  );
  const app = initializeApp(
    { projectId: "demo-test-project" },
    "history-progress",
  );
  try {
    const db = getFirestore(app);
    await db
      .doc("event_stream_config/current")
      .set({ mode: "split", version: 1, generation: "progress" });
    // Keep the catalog and cost ledger small while exercising both pages.
    // The final stock receipt proves the last event was applied.
    const id = "4900000000000";
    const receipt = {
      type: "update_item",
      payload: {
        id,
        item: {
          janCode: id,
          qty: 625,
          pieces: 1,
          shipped: 0,
          description: "Pencil",
        },
      },
    };
    for (let start = 0; start < 625; start += 500) {
      const batch = db.batch();
      for (let i = start; i < Math.min(625, start + 500); i++) {
        batch.set(db.collection("business").doc("item-" + i), {
          timestamp: Timestamp.fromMillis(Date.UTC(2025, 0, 1) + i),
          creator: "test",
          ...(i === 624
            ? receipt
            : {
                type: "set_stock_order_meta",
                payload: {
                  orderId: "pencils",
                  meta: { expectedItemCount: i + 1 },
                },
              }),
        });
      }
      await batch.commit();
    }
  } finally {
    await deleteApp(app);
  }
  // Keep the second cache write pending from the listener's perspective.
  // This leaves the real page-one progress visible until we finish inspecting it.
  await page.addInitScript(() => {
    const transaction = IDBDatabase.prototype.transaction;
    let pages = 0;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = transaction.apply(this, args);
      if (
        this.name.endsWith(":business") &&
        args[0] === "actions" &&
        args[1] === "readwrite" &&
        ++pages === 2
      ) {
        tx.addEventListener(
          "complete",
          (event) => {
            event.stopImmediatePropagation();
            (window as any).finishCacheWrite = () =>
              tx.oncomplete?.call(tx, event);
          },
          { once: true },
        );
      }
      return tx;
    };
  });
  await page.goto("/");
  await waitForAdminHeader(page);
  await page.waitForFunction(
    () => !!(window as any).finishCacheWrite,
    undefined,
    { timeout: 2000 },
  );
  const progress = page.getByRole("progressbar", {
    name: "Loading business history…",
  });
  await steps.step("replay", {
    description: "One complete page out of 625 business actions",
    target: page.locator(".loading-overlay"),
    verifications: [
      {
        spec: "The meter shows 500 of 625 actions",
        check: () =>
          expect(progress).toHaveAttribute(
            "aria-valuetext",
            "500 / 625 actions",
          ),
      },
      {
        spec: "The visible and accessible percentages are 80%",
        check: async () => {
          await expect(progress).toHaveAttribute("aria-valuenow", "80");
          await expect(page.getByText("80.0%", { exact: true })).toBeVisible();
        },
      },
      {
        spec: "Today waits for the rest of the history",
        check: () =>
          expect(page.getByRole("heading", { name: "Today" })).toHaveCount(0),
      },
    ],
  });
  await page.evaluate(() => (window as any).finishCacheWrite());
  await waitForAdmin(page);
  await expect(page.getByRole("main")).toContainText("625 units on hand");
  steps.generateDocs();
});
