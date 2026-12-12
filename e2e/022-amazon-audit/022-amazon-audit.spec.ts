import { test, expect } from "../fixtures/queued-requests";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

test("Amifa audit filters, maps SKUs and queues read-only refreshes", async ({
  page,
  authenticatedPage,
}, testInfo) => {
  void authenticatedPage;
  test.setTimeout(90000);
  const stamp = Date.now(),
    jan = String(8100000000000 + (stamp % 1000000000));
  const blue = `${jan}Blue`,
    green = `${jan}Green`,
    title = `Amifa browser audit ${stamp}`;
  const app = initializeApp(
    { projectId: "demo-test-project" },
    `audit-${stamp}`,
  );
  const db = getFirestore(app);
  const sellerId = `seller-${stamp}`,
    marketplaceId = "A1F83G8C2ARO7P";
  const events = [
    ...[blue, green].map((key, i) => ({
      type: "update_item",
      payload: {
        id: key,
        item: {
          janCode: jan,
          subtype: i ? "Green" : "Blue",
          description: title,
          qty: 5,
          pieces: 1,
        },
      },
    })),
    {
      type: "amazonAudit/job",
      payload: {
        id: `audit-${stamp}`,
        sellerId,
        marketplaceId,
        mode: "catalogue",
        status: "complete",
        startedAt: stamp,
        updatedAt: stamp,
        pages: 1,
        count: 1,
      },
    },
    {
      type: "amazonAudit/chunk",
      payload: {
        responseId: `page-${stamp}`,
        index: 0,
        json: JSON.stringify({
          items: [
            {
              sku: blue,
              summaries: [
                { asin: "B000TEST01", productType: "PEN", status: ["BUYABLE"] },
              ],
              offers: [{ price: { amount: 4, currencyCode: "GBP" } }],
              fulfillmentAvailability: [
                { fulfillmentChannelCode: "DEFAULT", quantity: 3 },
              ],
            },
          ],
        }),
      },
    },
    {
      type: "amazonAudit/response",
      payload: {
        responseId: `page-${stamp}`,
        chunks: 1,
        sellerId,
        marketplaceId,
        at: stamp,
        status: 200,
      },
    },
  ];
  const batch = db.batch();
  events.forEach((event, i) =>
    batch.set(db.collection("broadcast").doc(`audit-${stamp}-${i}`), {
      ...event,
      creator: "browser-fixture",
      timestamp: Timestamp.fromMillis(stamp + i),
    }),
  );
  await batch.commit();
  try {
    await page.goto("/amazon-listings");
    await expect(
      page.getByRole("heading", { name: "Amazon listings", exact: true }),
    ).toBeVisible();
    const advanced = page.getByText(
      "Advanced Amazon preparation and diagnostics",
      { exact: true },
    );
    await advanced.click();
    const search = page.getByLabel("Find products");
    await search.fill(title);
    const family = page.locator("details.family").filter({ hasText: title });
    await family.locator("summary").click();
    const variants = family.getByRole("article");
    await expect(variants).toHaveCount(2);
    await expect(variants.filter({ hasText: "Blue" })).toContainText(
      "Amazon: GBP 4 · stock 3",
    );
    await page
      .getByLabel("Preparation status")
      .selectOption("Needs your input");
    await expect(variants).toHaveCount(1);
    const row = variants.filter({ hasText: "Green" });
    await row.getByRole("button", { name: "Resolve", exact: true }).click();
    const sku = row.getByLabel("Verified existing Amazon seller SKU");
    await expect(sku).toHaveValue("");
    const remoteSku = `remote-green-${stamp}`;
    await sku.fill(remoteSku);
    await row.getByRole("button", { name: "Save choices" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Choices saved" }),
    ).toBeVisible();
    // Saving a new seller SKU now requests a readback automatically.
    const requests = await db
      .collection("request_amazon_audit")
      .where("skus", "array-contains", remoteSku)
      .get();
    expect(requests.size).toBe(1);
    expect(requests.docs[0].data()).toMatchObject({
      marketplaceId,
      mode: "selected",
      skus: [remoteSku],
    });
    await page.reload();
    await advanced.click();
    await search.fill(remoteSku);
    await family.locator("summary").click();
    await expect(variants).toHaveCount(1);
    await row.getByRole("button", { name: "Resolve", exact: true }).click();
    await expect(sku).toHaveValue(remoteSku);
    await page.screenshot({
      path: testInfo.outputPath("amifa-audit-desktop.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole("button", { name: "Refresh all stores" }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("amifa-audit-mobile.png"),
      fullPage: true,
    });
    await page.getByText(/Store coverage ·/).click();
    await expect(
      page.getByText("complete · 1 SKUs", { exact: false }).first(),
    ).toBeVisible();
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
});
