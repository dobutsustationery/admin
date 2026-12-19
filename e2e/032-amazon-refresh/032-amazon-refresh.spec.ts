import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { mergeTests } from "@playwright/test";
import { test as queued } from "../fixtures/queued-requests";
import { test as admin, expect, waitForAdmin } from "../fixtures/admin";
const test = mergeTests(queued, admin);
test.use({ sampleOrders: false });
test("Amazon refresh follows the worker through failure and recovery", async ({
  page,
  steps,
}) => {
  test.setTimeout(20000);
  steps.setMetadata(
    "Amazon order refresh",
    "As shop staff I can see whether Amazon has finished checking for orders and recover from an error.",
  );
  const app = initializeApp(
    { projectId: "demo-test-project" },
    "orders-refresh",
  );
  const db = getFirestore(app);
  const requests = db.collection("request_amazon_orders");
  const sync = db.collection("sync");
  try {
    const state = db.doc("amazon_order_sync_state/default");
    await state.set({ lastSuccessAtMs: Date.parse("2025-01-15T09:00:00Z") });
    await page.goto("/orders");
    await waitForAdmin(page);
    const target = page.getByRole("region", { name: "Amazon order sync" });
    const refresh = target.getByRole("button");
    await expect(target.getByText(/Last checked/)).toBeVisible();
    expect((await requests.get()).size).toBe(0);
    await refresh.click();
    await expect(target.getByText(/Refresh queued/)).toBeVisible();
    await expect
      .poll(async () => (await requests.get()).size, { timeout: 2000 })
      .toBe(1);
    const first = (await requests.get()).docs[0].id;
    async function worker(id: string, phase: string, payload: object = {}) {
      const ms = Date.now();
      await sync.doc("amazon-orders-" + id + "-" + phase).set({
        eventType: "amazon/sync_" + phase,
        requestId: id,
        createdAtMs: ms,
        timestamp: Timestamp.fromMillis(ms),
        payload: { mode: "orders", ...payload },
      });
    }
    await worker(first, "claimed");
    await steps.step("running", {
      target,
      description: "Wait for Amazon to respond",
      verifications: [
        {
          spec: "A claimed request cannot be submitted twice",
          check: async () => {
            await expect(
              target.getByText(/Checking Amazon orders/),
            ).toBeVisible();
            await expect(refresh).toBeDisabled();
          },
        },
      ],
    });
    await worker(first, "failed", {
      error: "Amazon could not verify the seller account.",
    });
    await steps.step("failed", {
      target,
      description: "Explain the failure and allow another attempt",
      verifications: [
        {
          spec: "The server error is visible and refresh is available again",
          check: async () => {
            await expect(target.getByRole("alert")).toHaveText(
              "Amazon could not verify the seller account.",
            );
            await expect(refresh).toBeEnabled();
          },
        },
      ],
    });
    await refresh.click();
    await expect(target.getByText(/Refresh queued/)).toBeVisible();
    await expect
      .poll(async () => (await requests.get()).size, { timeout: 2000 })
      .toBe(2);
    const next = (await requests.get()).docs.find((doc) => doc.id !== first)!;
    await state.set({ lastSuccessAtMs: Date.parse("2025-01-15T10:00:00Z") });
    await worker(next.id, "completed", { count: 0 });
    await expect(refresh).toBeEnabled();
    await expect(target.getByText(/10:00/)).toBeVisible();
    await expect(target.getByRole("alert")).toHaveCount(0);
    expect((await requests.get()).size).toBe(2);
    steps.generateDocs();
  } finally {
    await deleteApp(app);
  }
});
