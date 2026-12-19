import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { test, expect, waitForAdmin } from "../fixtures/admin";
test.use({ sampleOrders: false });
test("Find, review and pack recorded orders without another sale", async ({
  page,
  steps,
}) => {
  test.setTimeout(25000);
  steps.setMetadata(
    "Customer orders",
    "As shop staff I can separate orders awaiting shipment from missing items and finished orders.",
  );
  const app = initializeApp(
    { projectId: "demo-test-project" },
    "customer-orders",
  );
  const db = getFirestore(app);
  const base = Date.parse("2025-01-15T12:00:00Z");
  const date = (i: number) => new Date(base + i * 60000).toISOString();
  const sku = "4900000000000";
  const amazon = "203-1234567-1234567";
  const shopper = {
    id: 944001,
    name: "#1764",
    email: "alex@example.com",
    customer: { first_name: "Alex", last_name: "Reed" },
    created_at: date(3),
    updated_at: date(4),
    shipping_address: { country: "Italy" },
    financial_status: "paid",
    fulfillment_status: null,
    line_items: [
      { id: 1, title: "Pencil", sku, quantity: 1 },
      { id: 2, title: "Blue pen", sku: "PEN-B", quantity: 2 },
      { id: 3, title: "Red pen", sku: "PEN-R", quantity: 1 },
    ],
  };
  const receipt = (id: number, status: string, i: number) => ({
    receipt_id: id,
    status,
    is_paid: status !== "Unpaid",
    is_shipped: status === "Completed",
    country_iso: id === 2846 ? "GR" : "DE",
    name: id === 2846 ? "Maria" : "Sam",
    create_timestamp: base / 1000 + i * 60,
    updated_timestamp: base / 1000 + i * 60,
    transactions: [{ transaction_id: "pen", sku, quantity: 2 }],
  });
  try {
    const batch = db.batch();
    function add(i: number, type: string, payload: object) {
      batch.set(db.doc("broadcast/orders-" + i), {
        type,
        payload,
        timestamp: Timestamp.fromMillis(base + i * 60000),
        creator: "fixture",
      });
    }
    add(1, "etsy_order_reconciled", { raw: receipt(2843, "Completed", 1) });
    add(2, "amazon_order_reconciled", {
      order: {
        orderId: amazon,
        marketplaceId: "A1F83G8C2ARO7P",
        purchaseDate: date(2),
        lastUpdatedDate: date(2),
        status: "UNSHIPPED",
        latestShipDate: "",
        lines: [
          {
            id: "a",
            title: "Pencil",
            sku,
            quantity: 1,
            quantityShipped: 0,
            quantityCancelled: 0,
            buyerRequestedCancel: false,
          },
        ],
      },
      source: "reconcile",
    });
    add(3, "shopify_order_reconciled", { raw: shopper });
    add(4, "etsy_order_reconciled", { raw: receipt(2846, "Paid", 4) });
    add(5, "shopify_order_reconciled", {
      raw: {
        ...shopper,
        id: 944002,
        name: "#1765",
        email: "ada@example.com",
        customer: { first_name: "Ada" },
        financial_status: "partially_refunded",
        created_at: date(0),
        line_items: [{ id: 4, quantity: 2, sku }],
      },
    });
    batch.set(db.doc("amazon_order_sync_state/default"), {
      lastSuccessAtMs: base,
    });
    await batch.commit();
    await page.goto("/orders");
    await waitForAdmin(page);
    const target = page.getByRole("main");
    const list = target.getByRole("listitem");
    const pack = target.getByRole("link", { name: "To pack 2" });
    await steps.step("all", {
      target,
      description: "Find work across stores",
      verifications: [
        {
          spec: "Five orders include two ready to pack and one completed",
          check: async () => {
            await expect(list).toHaveCount(5);
            await expect(pack).toBeVisible();
            await expect(
              target.getByRole("link", { name: "Completed 1" }),
            ).toBeVisible();
            await expect(target.getByText("Partial refund")).toBeVisible();
            await expect(target.getByText(/Last checked/)).toBeVisible();
          },
        },
        {
          spec: "The Amazon row links directly to its Seller Central order",
          check: () =>
            expect(
              target.getByRole("link", { name: "Seller Central" }),
            ).toHaveAttribute(
              "href",
              "https://sellercentral.amazon.co.uk/orders-v3/order/" + amazon,
            ),
        },
        {
          spec: "The newest order comes first",
          check: () => expect(list.first()).toContainText("#2846"),
        },
      ],
    });
    const shipped = () =>
      page.evaluate(
        () =>
          (window as any).__store.getState().inventory.idToItem["4900000000000"]
            .shipped,
      );
    const before = await shipped();
    await target.getByRole("link", { name: "Needs matching 1" }).click();
    await target.getByRole("button", { name: "Review items" }).click();
    await steps.step("unmatched", {
      target,
      description: "Review two unmatched lines together",
      verifications: [
        {
          spec: "One order shows both source SKUs and quantities",
          check: async () => {
            await expect(list).toHaveCount(1);
            for (const text of [
              "PEN-B",
              "PEN-R",
              "2 × Blue pen",
              "1 × Red pen",
            ])
              await expect(
                target.getByText(text, { exact: true }),
              ).toBeVisible();
          },
        },
        {
          spec: "The matched pencil opens its inventory history",
          check: () =>
            expect(
              target.getByRole("link", { name: /Item history/ }),
            ).toHaveAttribute("href", "/itemhistory?itemKey=" + sku),
        },
      ],
    });
    await target.getByRole("link", { name: /All orders/ }).click();
    await target
      .getByRole("combobox", { name: "Channel" })
      .selectOption("Shopify");
    await target.getByRole("searchbox").fill("Alex");
    await expect(list).toHaveCount(1);
    await expect(list).toContainText("#1764");
    await page.reload();
    await waitForAdmin(page);
    await expect(target.getByRole("searchbox")).toHaveValue("Alex");
    await expect(list).toHaveCount(1);
    await target.getByRole("searchbox").fill("1764");
    await expect(list).toHaveCount(1);
    await target.getByRole("link", { name: /Completed/ }).click();
    await steps.step("empty", {
      target,
      description: "Return from an empty filtered queue",
      verifications: [
        {
          spec: "The search and channel remain visible with a way to clear both",
          check: async () => {
            await expect(target.getByText("No matching orders")).toBeVisible();
            await expect(target.getByRole("combobox")).toHaveValue("Shopify");
            await expect(target.getByRole("searchbox")).toHaveValue("1764");
          },
        },
      ],
    });
    await target.getByRole("link", { name: "Show all orders" }).click();
    await pack.click();
    await page.setViewportSize({ width: 390, height: 844 });
    await target.getByRole("button", { name: "Pack order" }).click();
    await target.getByRole("checkbox").check();
    await steps.step("packing", {
      target,
      description: "Check a line on a phone",
      verifications: [
        {
          spec: "Checking a line does not deduct stock again",
          check: async () => {
            await expect(target.getByText(/All lines checked/)).toBeVisible();
            expect(await shipped()).toBe(before);
            expect(
              await page.evaluate(() => document.documentElement.scrollWidth),
            ).toBeLessThanOrEqual(390);
          },
        },
      ],
    });
    await db.doc("broadcast/orders-6").set({
      type: "etsy_order_reconciled",
      payload: {
        raw: {
          ...receipt(2846, "Completed", 4),
          updated_timestamp: base / 1000 + 360,
        },
      },
      timestamp: Timestamp.fromMillis(base + 360000),
      creator: "fixture",
    });
    await expect(target.getByRole("checkbox")).toHaveCount(0);
    await expect(list).toHaveCount(1);
    await expect(
      target.getByRole("link", { name: "Completed 2" }),
    ).toBeVisible();
    expect(await shipped()).toBe(before);
    expect((await db.collection("broadcast").count().get()).data().count).toBe(
      12,
    );
    steps.generateDocs();
  } finally {
    await deleteApp(app);
  }
});
