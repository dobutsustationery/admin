import { test, expect } from "../fixtures/queued-requests";
import { waitForAppReady } from "../helpers/loading-helper";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const app =
  getApps().find((a) => a.name === "etsy-listings-browser") ||
  initializeApp({ projectId: "demo-test-project" }, "etsy-listings-browser");
const db = getFirestore(app);

test("Etsy mismatch categories, explicit review, quantity request and reload", async ({
  authenticatedPage: page,
}) => {
  test.setTimeout(60000);
  await seedEtsy();
  await page.goto("/etsy-listings");
  await expect(
    page.getByRole("heading", { name: "Etsy listings", exact: true }),
  ).toBeVisible();
  await page.waitForFunction(
    () => !!(window as any).store?.getState()?.inventory,
  );
  async function localState(zeroStock = false) {
    await expect(page.locator(".loading-overlay")).not.toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Etsy listings", exact: true }),
    ).toBeVisible();
    await page.evaluate((zeroStock) => {
      const store = (window as any).store,
        state = store.getState();
      store.dispatch({
        type: "HYDRATE",
        payload: {
          ...state,
          inventory: {
            ...state.inventory,
            initialized: true,
            idToItem: {
              "4901234567890Blue": {
                janCode: "4901234567890",
                subtype: "Blue",
                description: "Test Local Pens",
                qty: zeroStock ? 0 : 5,
                shipped: zeroStock ? 0 : 2,
                price: 4,
                image: "",
                handle: "test-etsy-pens",
              },
            },
          },
          listings: {
            ...state.listings,
            idToHandle: { "4901234567890Blue": "test-etsy-pens" },
            handleToListing: {
              "test-etsy-pens": {
                handle: "test-etsy-pens",
                title: "Test Local Pens",
                bodyHtml: "<p>New description</p>",
                status: "active",
                images: [],
              },
            },
          },
        },
      });
    }, zeroStock);
  }
  await localState();
  await expect(
    page.getByRole("button", { name: "Quantity (1)", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Price (1)", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Review quantity changes in this category",
      exact: true,
    })
    .click();
  const review = page.getByRole("region", { name: "Review Etsy changes" });
  await expect(review).toContainText("8 → 3");
  await page.screenshot({
    path: "/tmp/etsy-listings-review.png",
    fullPage: true,
  });
  await review.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(review).not.toBeVisible();
  await localState(true);
  await page
    .getByRole("button", {
      name: "Review quantity changes in this category",
      exact: true,
    })
    .click();
  await expect(review).toContainText(
    "Deactivate on Etsy: all variations are out of stock.",
  );
  await review.getByRole("button", { name: "Cancel", exact: true }).click();
  await localState();

  await page
    .getByRole("button", {
      name: "Review quantity changes in this category",
      exact: true,
    })
    .click();
  await db
    .collection("etsy_listing_sync")
    .doc("state")
    .set({ canWrite: false }, { merge: true });
  await expect(
    review.getByRole("button", {
      name: "Sync reviewed quantity changes to Etsy",
      exact: true,
    }),
  ).toBeDisabled();
  await expect(
    page.getByText(/Etsy is connected for reading only/),
  ).toBeVisible();
  await db
    .collection("etsy_listing_sync")
    .doc("state")
    .set({ canWrite: true }, { merge: true });
  await expect(
    review.getByRole("button", {
      name: "Sync reviewed quantity changes to Etsy",
      exact: true,
    }),
  ).toBeEnabled();
  await review
    .getByRole("button", {
      name: "Sync reviewed quantity changes to Etsy",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Queued quantity updates" }),
  ).toBeVisible();
  const requests = await db.collection("request_etsy_listings").get();
  const request = requests.docs
    .map((d) => d.data())
    .find((d) => d.entries?.some((e: any) => e.listingId === "90001"));
  const recordedRequest = requests.docs.find((d) =>
    d.data().entries?.some((e: any) => e.listingId === "90001"),
  )!;
  const queued = await db
    .collection("sync")
    .doc(`etsy-listings-${recordedRequest.id}-requested`)
    .get();
  expect(queued.data()?.eventType).toBe("etsy/sync_requested");
  await expect
    .poll(() =>
      page.evaluate(
        (id) => (window as any).store.getState().syncQueue.jobsById[id]?.domain,
        recordedRequest.id,
      ),
    )
    .toBe("etsy");
  expect(request?.field).toBe("quantity");
  expect(request?.entries[0].targets).toEqual([
    {
      productId: "11",
      sku: "4901234567890Blue",
      itemKey: "4901234567890Blue",
      beforeQuantity: 8,
      beforePrice: 4.5,
      value: 3,
    },
  ]);
  await page.reload();
  await localState();
  await expect(
    page.getByRole("button", { name: "Quantity (1)", exact: true }),
  ).toBeVisible();
  await db
    .collection("etsy_listing_results")
    .doc("test-visible-error")
    .set({
      mode: "sync",
      status: "partial_failed",
      startedAtMs: Date.now(),
      completed: 1,
      total: 1,
      results: [
        {
          listingId: "90001",
          success: false,
          error: "Etsy rejected this test quantity",
        },
      ],
    });
  const failures = page.getByRole("alert", { name: "Etsy sync failures" });
  await expect(failures).toContainText("Test Etsy Pens");
  await expect(failures).toContainText("Etsy rejected this test quantity");
  await expect(
    page.getByRole("row").filter({ hasText: "Compare 1 variations" }),
  ).toContainText("Etsy rejected this test quantity");
  await db
    .collection("etsy_listing_results")
    .doc("test-visible-error")
    .set(
      {
        results: [{ listingId: "90001", success: true }],
        status: "completed",
      },
      { merge: true },
    );
  // The final successful result removes the whole failure panel.
  await expect(failures).toHaveCount(0);
  await expect(
    page.getByRole("row").filter({ hasText: "Compare 1 variations" }),
  ).not.toContainText("Previous sync (");
  await page.getByRole("button", { name: "Title (1)", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Review title changes in this category",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("region", { name: "Review Etsy changes" }),
  ).toContainText("Test Local Pens");
});

test("Shopify quantity category submits inventory-only changes", async ({
  authenticatedPage: page,
}) => {
  test.setTimeout(60000);
  await page.goto("/shopify-listings");
  await waitForAppReady(page);
  await expect(
    page.getByRole("heading", { name: "Shopify Listings", exact: true }),
  ).toBeVisible();
  await seedShopify(page);
  await page.getByRole("button", { name: /^Quantity\s+1$/i }).click();
  const section = page.locator("details.issue-section").filter({
    has: page.locator("summary strong", { hasText: "Inventory Quantity" }),
  });
  await section.locator("summary").click();
  await expect(
    section.getByRole("link", { name: "test-shopify-stock-only", exact: true }),
  ).toBeVisible();
  await section
    .getByRole("button", { name: "Sync all (1)", exact: true })
    .click();
  await expect(
    page.getByText("Queued 1 Shopify sync request for Inventory Quantity.", {
      exact: true,
    }),
  ).toBeVisible();
  const requests = await db.collection("request_shopify_sync").get();
  const request = requests.docs
    .map((d) => d.data())
    .find((d) => d.handle === "test-shopify-stock-only");
  expect(request?.syncMode).toBe("inventory");
  expect(request?.variants).toHaveLength(1);
  expect(request?.variants[0].available).toBe(3);
});

async function seedEtsy() {
  await db
    .collection("etsy_listing_catalog")
    .doc("90001")
    .set({
      listingId: "90001",
      shopId: "test",
      title: "Test Etsy Pens",
      description: "Old description",
      state: "active",
      currency: "EUR",
      url: "https://www.etsy.com/listing/90001",
      images: [],
      inventoryError: "",
      observedAtMs: 1,
      inventory: {
        products: [
          {
            product_id: 11,
            sku: "4901234567890Blue",
            property_values: [{ values: ["Blue"] }],
            offerings: [
              {
                quantity: 8,
                is_enabled: true,
                price: { amount: 450, divisor: 100 },
              },
            ],
          },
        ],
      },
    });
  await db
    .collection("etsy_listing_sync")
    .doc("state")
    .set({ listingIds: ["90001"], currency: "EUR", completedAtMs: Date.now() });
}
async function seedShopify(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    const store = (window as any).store,
      s = store.getState(),
      h = "test-shopify-stock-only",
      sku = "4901234567890Blue";
    const listing = {
      handle: h,
      title: "Test Stock Only",
      bodyHtml: "<p>Same</p>",
      productCategory: "Stationery",
      productType: "",
      vendor: "SPNSS Ltd.",
      tags: [],
      status: "active",
      option1Name: "Color",
      images: [],
      lastUpdated: 1,
    };
    const remote = {
      ...listing,
      productId: "100",
      updatedAtMs: 1,
      updatedAtIso: "1970-01-01T00:00:00.001Z",
      variants: [
        {
          id: "11",
          sku,
          subtype: "Blue",
          price: 4,
          janCode: "4901234567890",
          weight: 10,
          inventoryQuantity: 8,
          image: "",
        },
      ],
    };
    store.dispatch({
      type: "HYDRATE",
      payload: {
        ...s,
        inventory: {
          ...s.inventory,
          initialized: true,
          idToItem: {
            [sku]: {
              janCode: "4901234567890",
              subtype: "Blue",
              qty: 5,
              shipped: 2,
              price: 4,
              weight: 10,
              image: "",
              handle: h,
            },
          },
        },
        listings: {
          ...s.listings,
          knownCategories: ["Stationery"],
          handleToListing: { [h]: listing },
          idToHandle: { [sku]: h },
        },
        shopifyCatalog: {
          ...s.shopifyCatalog,
          hasCompletedFullSync: true,
          lastSyncCompletedAtMs: Date.now(),
          handleToListing: { [h]: remote },
        },
      },
    });
  });
}

test("Listing sync scopes stock, finds the same JAN across stores and queues only the selection", async ({
  authenticatedPage: page,
}) => {
  test.setTimeout(60000);
  await seedEtsy();
  await page.goto("/listing-sync?channel=shopify");
  await waitForAppReady(page);
  await seedShopify(page);
  await expect(
    page.getByRole("button", { name: "Sync stock for 1 listing", exact: true }),
  ).toBeVisible();
  const search = page.getByRole("searchbox", {
    name: "Find a product or code",
  });
  await search.fill("4901234567890");
  await expect(page.getByText(/Exact code across all channels/)).toContainText(
    "2 listings",
  );
  await expect(
    page.getByRole("button", { name: /Sync stock for/ }),
  ).toHaveCount(0);
  await search.clear();
  await expect(
    page.getByRole("button", { name: "Sync stock for 1 listing", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "All channels", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sync stock for 2 listings" }),
  ).toBeVisible();
  await page.screenshot({ path: "/tmp/listing-sync-preview.png" });
  await page
    .getByRole("checkbox", { name: "Select Test Etsy Pens for Stock" })
    .check();
  const before = await db.collection("request_shopify_sync").get();
  const previous = await db.collection("request_etsy_listings").get();
  await page
    .getByRole("button", { name: "Sync stock for 1 selected listing" })
    .click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Sync stock queued for 1 listing" }),
  ).toBeVisible();
  const after = await db.collection("request_etsy_listings").get();
  const request = after.docs.find(
    (d) => !previous.docs.some((p) => p.id === d.id),
  )!;
  expect(request.data()).toMatchObject({
    mode: "sync",
    field: "quantity",
    entries: [
      { listingId: "90001", deactivate: false, targets: [{ value: 3 }] },
    ],
  });
  expect(
    (
      await db
        .collection("sync")
        .doc("etsy-listings-" + request.id + "-requested")
        .get()
    ).exists,
  ).toBe(true);
  expect((await db.collection("request_shopify_sync").get()).size).toBe(
    before.size,
  );
  await expect(
    page.getByRole("button", { name: /In progress\s+1/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sync stock", exact: true }).click();
  await expect
    .poll(async () => (await db.collection("request_shopify_sync").get()).size)
    .toBe(before.size + 1);
  const stock = (await db.collection("request_shopify_sync").get()).docs.find(
    (d) => !before.docs.some((p) => p.id === d.id),
  )!;
  expect(stock.data()).toMatchObject({
    syncMode: "inventory",
    variants: [{ available: 3 }],
  });
});
