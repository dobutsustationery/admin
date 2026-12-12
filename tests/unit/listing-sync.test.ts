import { it, expect } from "vitest";
import { UK_MARKETPLACE } from "../../src/lib/amazon-audit";
import { amazonRows } from "../../src/lib/listing-sync/amazon";
import { shopifyRows, etsyRows } from "../../src/lib/listing-sync/catalogue";
import {
  matches,
  scope,
  eligible,
  buckets,
  locked,
  grouped,
  type Listing,
  type Coverage,
} from "../../src/lib/listing-sync/model";
import { shopifyStock } from "../../src/lib/listing-sync/requests";
import { withProgress } from "../../src/lib/listing-sync/progress";

function fixture() {
  const jan = "4940010200001";
  const items = ["Blue", "Green"].map((subtype, i) => ({
    id: jan + subtype,
    janCode: jan,
    subtype,
    qty: 5,
    shipped: i + 1,
    price: 4,
    weight: 2,
    image: "",
  }));
  const listing = { title: "Ink", handle: "ink", status: "active", images: [] };
  const variants = items.map((i) => ({
    ...i,
    sku: i.id,
    inventoryQuantity: 3,
    price: 5,
  }));
  return {
    inventory: { idToItem: Object.fromEntries(items.map((i) => [i.id, i])) },
    listings: {
      idToHandle: Object.fromEntries(items.map((i) => [i.id, "ink"])),
      handleToListing: { ink: listing },
    },
    shopifyCatalog: {
      handleToListing: { ink: { ...listing, variants, productId: "p1" } },
    },
  };
}
it("counts one listing across groups and sends only changed quantities", () => {
  const [r] = shopifyRows(fixture());
  expect(matches(r, "4940010200001", true)).toBe(true);
  expect(matches(r, "p1", true)).toBe(true);
  expect(grouped([r]).map((g) => g.field)).toEqual(
    expect.arrayContaining(["stock", "price"]),
  );
  const check: Coverage = { name: "Shopify", channel: "Shopify", at: 100 };
  expect(buckets([r], [check], 101).action).toHaveLength(1);
  expect(locked(r, [check], 100)).toBe(false);
  expect(locked(r, [check], 100 + 86400001)).toBe(true);
  expect(locked(r, [{ ...check, error: "Failed" }], 101)).toBe(true);
  const event = shopifyStock(r, "u", "id", 1);
  expect(event.syncMode).toBe("inventory");
  expect(event.variants.map((v) => [v.sku, v.available])).toEqual([
    ["4940010200001Blue", 4],
  ]);
});
it("prevents a different SKU or a hidden selection from becoming a bulk target", () => {
  const s = fixture();
  s.shopifyCatalog.handleToListing.ink.variants[0].sku = "other";
  const [r] = shopifyRows(s);
  expect(r.changes.some((c) => c.field === "match")).toBe(true);
  expect(eligible([r], "stock", new Set(), () => false)).toEqual([]);
  const clean = shopifyRows(fixture());
  expect(eligible(clean, "stock", new Set(["etsy:1"]), () => false)).toEqual(
    [],
  );
  const pending = withProgress(
    clean,
    { [r.id]: { id: "r", field: "stock", at: 1 } },
    { [r.id]: "queued" },
    {},
    {},
  );
  expect(buckets(pending, [], 1).pending).toHaveLength(1);
  expect(buckets(pending, [], 1).current).toHaveLength(0);
});
it("keeps Etsy deactivation out of stock and reports shared inventory conflicts", () => {
  const s = fixture();
  const products = Object.keys(s.inventory.idToItem).map((sku, i) => ({
    product_id: i + 1,
    sku,
    property_values: [],
    offerings: [
      { quantity: 8, is_enabled: true, price: { amount: 400, divisor: 100 } },
    ],
  }));
  const etsy: any = {
    listingId: "1",
    images: [],
    state: "active",
    title: "Ink",
    currency: "EUR",
    description: "",
    inventory: { products, quantity_on_property: [] },
  };
  const rows = () => etsyRows(s, [etsy], {}, true);
  expect(rows()[0].changes.find((c) => c.field === "stock")?.note).toMatch(
    /shares/,
  );
  for (const i of Object.values(s.inventory.idToItem)) i.qty = i.shipped;
  expect(eligible(rows(), "deactivate", new Set(), () => false)).toHaveLength(
    1,
  );
  expect(eligible(rows(), "stock", new Set(), () => false)).toEqual([]);
  etsy.state = "inactive";
  expect(rows()[0].state).toContain("Off sale");
  expect(rows()[0].changes.some((c) => c.field === "deactivate")).toBe(false);
});
it("keeps a UK stock patch and French compliance in one family, scoped by market", () => {
  const fr = "A13V1IB3VIYZZH";
  const rows: Listing[] = amazonRows(
    [
      {
        handle: "ink",
        title: "Ink",
        image: "",
        category: "",
        brand: "Pilot",
        issues: ["quantity"],
        details: [{ sku: "blue", issue: "quantity" } as any],
        entries: {
          quantity: [{ method: "PATCH", syncIssue: "quantity" } as any],
        },
      },
    ],
    [
      {
        handle: "ink",
        title: "Ink",
        brand: "Pilot",
        image: "",
        issues: ["gpsr_safety"],
        offers: [
          {
            marketplaceId: fr,
            sku: "blue",
            asin: "B0TEST",
            at: 10,
            issues: [
              {
                category: "gpsr_safety",
                code: "100526",
                message: "warning",
                severity: "ERROR",
                suppressed: true,
              },
            ],
          },
        ],
      },
    ],
  );
  expect(rows).toHaveLength(1);
  expect(matches(rows[0], "b0test", true)).toBe(true);
  const french = scope(rows, "Amazon", fr, "Pilot");
  expect(french[0].changes.map((c) => c.field)).toEqual(["compliance"]);
  expect(eligible(french, "stock", new Set(), () => false)).toHaveLength(0);
  expect(
    eligible(
      scope(rows, "Amazon", UK_MARKETPLACE, ""),
      "stock",
      new Set(),
      () => false,
    ),
  ).toHaveLength(1);
});

it("holds completed Shopify requests until the catalogue is read again", () => {
  const [r] = shopifyRows(fixture());
  const receipt = { [r.id]: { id: "a", field: "stock" as const, at: 100 } };
  const read = (Shopify: number) =>
    withProgress([r], receipt, { [r.id]: "done:110" }, {}, {}, { Shopify })[0];
  expect(read(105).recheck).toMatch(/Sent/);
  expect(
    locked(read(105), [{ name: "Shopify", channel: "Shopify", at: 105 }], 120),
  ).toBe(true);
  expect(read(111).recheck).toBeUndefined();
});
