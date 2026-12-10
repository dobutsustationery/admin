import { describe, expect, it, vi } from "vitest";
import { writable } from "svelte/store";
import { selectStore } from "$lib/select-store";
import {
  selectAmazonListingInputs,
  selectAmazonSyncRows,
  selectMarketplaceListingInputs,
  selectShopifyListingInputs,
} from "$lib/listing-view-selectors";
import {
  initialAmazonAudit,
  reduceAmazonAudit,
  auditScope,
  UK_MARKETPLACE,
} from "$lib/amazon-audit";
import { initialPreparation } from "$lib/amazon-preparation";
import { rootReducer } from "$lib/root-reducer";
import { replace_sync_events } from "$lib/sync-queue-slice";
import { replace_shopify_sync_events } from "$lib/shopify-sync-slice";

function fixture(): any {
  const root = rootReducer(undefined, { type: "@@INIT" });
  const sku = "4902505526077",
    sellerId = "seller";
  return {
    ...root,
    inventory: {
      ...root.inventory,
      idToItem: {
        [sku]: { janCode: sku, qty: 8, shipped: 0, price: 4, pieces: 1 },
      },
    },
    listings: {
      ...root.listings,
      idToHandle: { [sku]: "pen" },
      handleToListing: {
        pen: {
          handle: "pen",
          title: "Pilot Pen",
          vendor: "Pilot",
          images: [],
          status: "active",
        },
      },
    },
    amazonAudit: {
      ...initialAmazonAudit,
      sellerId,
      observations: {
        [auditScope(sellerId, UK_MARKETPLACE, sku)]: {
          sellerId,
          marketplaceId: UK_MARKETPLACE,
          sku,
          at: 1,
          id: "read",
          status: 200,
          raw: {
            summaries: [
              {
                asin: "B000000001",
                status: ["BUYABLE"],
                productType: "WRITING_INSTRUMENT",
              },
            ],
            offers: [{ price: { currencyCode: "GBP", amount: 4 } }],
            fulfillmentAvailability: [
              { fulfillmentChannelCode: "DEFAULT", quantity: 8 },
            ],
            attributes: { brand: [{ value: "Pilot" }] },
          },
        },
      },
    },
    amazonPreparation: initialPreparation,
  };
}
describe("listing views subscribe only to their inputs", () => {
  it("does not notify object-valued subscribers on unrelated root updates, and unsubscribes normally", () => {
    const one = { value: 1 },
      source = writable({ selected: one, queue: 0 });
    const run = vi.fn(),
      invalidate = vi.fn();
    const stop = selectStore(source, (s) => s.selected).subscribe(
      run,
      invalidate,
    );
    source.set({ selected: one, queue: 1 });
    source.set({ selected: one, queue: 2 });
    expect(run).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalled();
    source.set({ selected: { value: 2 }, queue: 2 });
    expect(run).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledTimes(1);
    stop();
    source.set({ selected: { value: 3 }, queue: 2 });
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("does zero Amazon or Shopify listing recalculations for repeated queue status updates", () => {
    let state = fixture();
    const source = writable(state);
    const amazon = vi.fn((s) => selectAmazonSyncRows(s));
    const shopify = vi.fn();
    const remote = vi.fn();
    const stops = [
      selectStore(source, selectAmazonListingInputs).subscribe(amazon),
      selectStore(source, selectShopifyListingInputs).subscribe(shopify),
      selectStore(source, selectMarketplaceListingInputs).subscribe(remote),
    ];
    for (let i = 0; i < 100; i++) {
      const events = [
        {
          id: String(i),
          eventType: "amazon/sync_claimed",
          requestId: "audit",
          createdAtMs: Date.now(),
        },
      ];
      state = rootReducer(state, replace_sync_events(events), () => {});
      source.set(state);
      state = rootReducer(state, replace_shopify_sync_events(events), () => {});
      source.set(state);
    }
    expect(amazon).toHaveBeenCalledTimes(1);
    expect(shopify).toHaveBeenCalledTimes(1);
    expect(remote).toHaveBeenCalledTimes(1);
    stops.forEach((stop) => stop());
  });
  it("does not rebuild listings for catalogue progress or incomplete API response chunks", () => {
    let state = fixture();
    const before = selectAmazonListingInputs(state),
      remote = selectMarketplaceListingInputs(state);
    const facts = [
      {
        type: "amazonAudit/job",
        payload: {
          id: "catalogue",
          sellerId: "seller",
          marketplaceId: UK_MARKETPLACE,
          mode: "catalogue",
          startedAt: 2,
          updatedAt: 2,
          status: "waiting",
          count: 20,
        },
      },
      {
        type: "amazonAudit/chunk",
        payload: { responseId: "incomplete", index: 0, json: '{"items":[' },
      },
    ];
    for (const action of facts) {
      state = {
        ...state,
        amazonAudit: reduceAmazonAudit(state.amazonAudit, action),
      };
      expect(selectAmazonListingInputs(state)).toBe(before);
      expect(selectMarketplaceListingInputs(state)).toBe(remote);
    }
    expect(state.amazonAudit.runs.catalogue.count).toBe(20);
    expect(state.amazonAudit.chunks.incomplete).toBeDefined();
  });
  it("updates the actual quantity mismatch after inventory changes", () => {
    const state = fixture();
    expect(selectAmazonSyncRows(state)[0].issues).not.toContain("quantity");
    const changed = {
      ...state,
      inventory: {
        ...state.inventory,
        idToItem: {
          ...state.inventory.idToItem,
          "4902505526077": {
            ...state.inventory.idToItem["4902505526077"],
            shipped: 1,
          },
        },
      },
    };
    expect(selectAmazonListingInputs(changed)).not.toBe(
      selectAmazonListingInputs(state),
    );
    expect(selectAmazonSyncRows(changed)[0].issues).toContain("quantity");
    expect(selectShopifyListingInputs(changed)).not.toBe(
      selectShopifyListingInputs(state),
    );
  });
  it("notifies when a complete Amazon response changes availability, without mutating previous maps", () => {
    const state = fixture(),
      old = state.amazonAudit;
    Object.freeze(old.observations);
    Object.freeze(old.chunks);
    Object.freeze(old.receipts);
    const raw = {
      sku: "4902505526077",
      summaries: [
        {
          asin: "B000000001",
          status: ["BUYABLE"],
          productType: "WRITING_INSTRUMENT",
        },
      ],
      fulfillmentAvailability: [
        { fulfillmentChannelCode: "DEFAULT", quantity: 7 },
      ],
      attributes: { brand: [{ value: "Pilot" }] },
    };
    const part = reduceAmazonAudit(old, {
      type: "amazonAudit/chunk",
      payload: { responseId: "changed", index: 0, json: JSON.stringify(raw) },
    });
    expect(part.observations).toBe(old.observations);
    expect(part.runs).toBe(old.runs);
    const next = reduceAmazonAudit(part, {
      type: "amazonAudit/response",
      payload: {
        responseId: "changed",
        chunks: 1,
        sellerId: "seller",
        marketplaceId: UK_MARKETPLACE,
        sku: raw.sku,
        status: 200,
        at: 3,
      },
    });
    expect(next.observations).not.toBe(old.observations);
    expect(
      next.observations[auditScope("seller", UK_MARKETPLACE, raw.sku)].raw
        .fulfillmentAvailability[0].quantity,
    ).toBe(7);
    expect(
      selectAmazonSyncRows({ ...state, amazonAudit: next })[0].issues,
    ).toContain("quantity");
    expect(old.chunks).toEqual({});
  });
  it("updates readback-dependent views but not Shopify when a SKU check changes", () => {
    const state = fixture();
    const before = selectAmazonListingInputs(state),
      shopify = selectShopifyListingInputs(state);
    const changed = {
      ...state,
      amazonAudit: reduceAmazonAudit(state.amazonAudit, {
        type: "amazonAudit/job",
        payload: {
          id: "sku",
          sellerId: "seller",
          marketplaceId: UK_MARKETPLACE,
          mode: "sku:4902505526077",
          updatedAt: 2,
          startedAt: 2,
          status: "waiting",
        },
      }),
    };
    expect(selectAmazonListingInputs(changed)).not.toBe(before);
    expect(selectShopifyListingInputs(changed)).toBe(shopify);
  });
  it("keeps compliance and coverage updates separate from product comparisons", () => {
    const state = fixture(),
      before = selectAmazonListingInputs(state),
      remote = selectMarketplaceListingInputs(state);
    const changed = {
      ...state,
      amazonAudit: reduceAmazonAudit(state.amazonAudit, {
        type: "amazonAudit/compliance",
        payload: { id: "fix", updatedAt: 3, status: "submitted" },
      }),
    };
    expect(changed.amazonAudit.compliance.fix.status).toBe("submitted");
    expect(selectAmazonListingInputs(changed)).toBe(before);
    expect(selectMarketplaceListingInputs(changed)).toBe(remote);
  });
});

it("does not invalidate UK offer comparisons when an EU observation or readback changes", () => {
  const state = fixture(),
    before = selectAmazonListingInputs(state),
    remote = selectMarketplaceListingInputs(state);
  const eu = {
    ...state,
    amazonAudit: reduceAmazonAudit(state.amazonAudit, {
      type: "amazonAudit/marketplaceJob",
      payload: {
        id: "de",
        sellerId: "seller",
        marketplaceId: "A1PA6795UKMFR9",
        mode: "sku:4902505526077",
        startedAt: 2,
        updatedAt: 2,
        status: "waiting",
      },
    }),
  };
  expect(selectAmazonListingInputs(eu)).toBe(before);
  const changed = {
    ...eu,
    amazonAudit: {
      ...eu.amazonAudit,
      observations: {
        ...eu.amazonAudit.observations,
        de: {
          sku: "4902505526077",
          sellerId: "seller",
          marketplaceId: "A1PA6795UKMFR9",
          raw: {},
          at: 3,
        },
      },
    },
  };
  expect(selectAmazonListingInputs(changed)).toBe(before);
  expect(selectMarketplaceListingInputs(changed)).not.toBe(remote);
});

it("keeps Shopify category validity dependent on known categories", () => {
  const state = fixture(),
    before = selectShopifyListingInputs(state);
  const changed = {
    ...state,
    listings: { ...state.listings, knownCategories: ["Office Supplies"] },
  };
  expect(selectShopifyListingInputs(changed)).not.toBe(before);
  expect(selectShopifyListingInputs(changed).listings.knownCategories).toEqual([
    "Office Supplies",
  ]);
});
