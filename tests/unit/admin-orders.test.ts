import { describe, it, expect } from "vitest";
import type { OrderInfo } from "../../src/lib/inventory";
import { makeInventoryItemKey } from "../../src/lib/sku";
import {
  sourceOrder,
  orderRow,
  orderRows,
  paymentOrder,
  filterOrders,
} from "../../src/lib/admin/orders";

const itemKey = makeInventoryItemKey("4900000000000");
const base: OrderInfo = {
  id: "shopify:77",
  date: new Date(2025, 1, 1),
  items: [{ itemKey, qty: 2 }],
};
const raw = {
  id: 77,
  customer: { first_name: "Amy" },
  order_number: 340,
  financial_status: "paid",
  fulfillment_status: null,
};
const source = (extra: object = {}) =>
  sourceOrder("shopify_order_updated", { ...raw, ...extra });
describe("Customer orders", () => {
  it("uses Shopify's public number and keeps the source ID searchable", () => {
    const row = orderRow(base, source());
    expect(row).toMatchObject({
      number: "340",
      customer: "Amy",
      label: "Ready",
      ready: true,
    });
    for (const term of ["#340", "AMY", "77", "shopify"])
      expect(filterOrders([row], "Shopify", term).pack).toEqual([row]);
  });
  it.each([
    [{ fulfillment_status: "fulfilled" }, "Completed"],
    [{ fulfillment_status: "partial" }, "Part fulfilled"],
    [{ cancelled_at: "2025-01-02" }, "Canceled"],
    [{ financial_status: "partially_refunded" }, "Partial refund"],
    [{ financial_status: "refunded" }, "Refunded"],
    [{ financial_status: "pending" }, "Unpaid"],
  ])("excludes %o from packing", (fields, label) => {
    expect(orderRow(base, source(fields))).toMatchObject({
      ready: false,
      label,
    });
  });
  it("keeps a recorded sale with unknown fulfillment outside the packing queue", () => {
    expect(orderRow(base).ready).toBe(false);
    expect(
      orderRow(base, source({ fulfillment_status: undefined })).ready,
    ).toBe(false);
    expect(orderRow({ ...base, status: "Canceled" }, source()).ready).toBe(
      false,
    );
    expect(orderRow(base, source(), undefined, ["Check item"]).ready).toBe(
      false,
    );
  });
  it("counts lines awaiting a match once per order without losing their units", () => {
    const row = orderRow(
      {
        ...base,
        unmatchedLines: ["B", "G"].map((sku) => ({
          source: "shopify",
          sku,
          title: "Pen",
          quantity: 2,
          lineId: sku,
          reason: "Unknown SKU",
        })),
      },
      source(),
    );
    expect(row.units).toBe(6);
    expect(filterOrders([row], "", "")).toMatchObject({
      matching: [row],
      pack: [],
    });
  });
  it("resolves Etsy exception details without counting the same line twice", () => {
    const source = sourceOrder("etsy_order_updated", {
      receipt_id: 123,
      status: "Paid",
      is_paid: true,
      is_shipped: false,
      transactions: [
        { transaction_id: "x", quantity: 3, sku: "BLUE", title: "Pen" },
      ],
    });
    const order = { ...base, id: "etsy:123" };
    const row = orderRow(order, source, undefined, [
      "Unknown SKU: BLUE (Transaction: x)",
    ]);
    expect(row).toMatchObject({
      matching: true,
      ready: false,
      units: 5,
      exceptions: [],
    });
    expect(row.missing).toMatchObject([
      { sku: "BLUE", quantity: 3, title: "Pen" },
    ]);
    expect(orderRow(order, source)).toMatchObject({
      matching: false,
      ready: true,
    });
  });
  it("keeps cancellation requests and partially shipped orders in Seller Central", () => {
    const amazon = {
      ...base,
      id: "amazon:123-555",
      status: "UNSHIPPED",
      amazonFacts: { marketplaceId: "UK", lines: {}, reconciledTimestamp: 100 },
    };
    expect(orderRow(amazon)).toMatchObject({
      ready: true,
      seller: "https://sellercentral.amazon.co.uk/orders-v3/order/123-555",
    });
    expect(orderRow({ ...amazon, buyerRequestedCancel: true }).ready).toBe(
      false,
    );
    expect(orderRow({ ...amazon, status: "PARTIALLY_SHIPPED" }).ready).toBe(
      false,
    );
    expect(orderRow({ ...amazon, status: "SHIPPED" }).completed).toBe(true);
  });
  it("merges payment data without replacing local lines or resetting the order", () => {
    const payment = paymentOrder({
      order_response: { id: "abc" },
      payment: {
        purchase_units: [
          { payments: { captures: [{ create_time: "2025-01-15" }] } },
        ],
      },
    })!;
    const orders = { abc: { ...base, id: "abc", status: "Canceled" } };
    const rows = orderRows(orders, new Map(), new Map([["abc", payment]]));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      channel: "PayPal",
      label: "Canceled",
      units: 2,
      ready: false,
    });
    expect(orders.abc).not.toHaveProperty("email");
    expect(paymentOrder({ payment: {} })).toBeUndefined();
  });
});
