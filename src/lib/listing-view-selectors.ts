import { createSelector } from "@reduxjs/toolkit";
import {
  initialAmazonAudit,
  UK_MARKETPLACE,
  type AmazonAuditState,
} from "./amazon-audit";
import { initialPreparation } from "./amazon-preparation";
import { projectAmazonSync } from "./amazon-sync-plan";

const empty = Object.freeze({});
const shallowEqual = (a: Record<string, any>, b: Record<string, any>) => {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  );
};
const items = (s: any) => s.inventory?.idToItem || empty;
const inventoryInputs = createSelector(
  [items, (s: any) => s.inventory?.initialized],
  (idToItem, initialized) => ({ idToItem, initialized }),
);
const listingInputs = createSelector(
  [
    (s: any) => s.listings?.idToHandle || empty,
    (s: any) => s.listings?.handleToListing || empty,
  ],
  (idToHandle, handleToListing) => ({ idToHandle, handleToListing }),
);
const shopifyListingMetadata = createSelector(
  [listingInputs, (s: any) => s.listings?.knownCategories],
  (listings, knownCategories) => ({ ...listings, knownCategories }),
);
// Catalogue-page progress affects coverage, not individual offer comparisons.
const readbackRuns = createSelector(
  [
    (s: any) => s.amazonAudit?.runs || empty,
    (s: any) => s.amazonAudit?.sellerId,
  ],
  (runs, seller) =>
    Object.fromEntries(
      Object.entries(runs).filter(
        ([, r]: any) =>
          r.mode?.startsWith("sku:") &&
          r.marketplaceId === UK_MARKETPLACE &&
          r.sellerId === seller,
      ),
    ),
  { memoizeOptions: { resultEqualityCheck: shallowEqual } },
);
const ukObservations = createSelector(
  [
    (s: any) => s.amazonAudit?.observations || initialAmazonAudit.observations,
    (s: any) => s.amazonAudit?.sellerId,
  ],
  (observations, seller): AmazonAuditState["observations"] =>
    Object.fromEntries(
      Object.entries(observations).filter(
        ([, o]: any) =>
          o.marketplaceId === UK_MARKETPLACE && o.sellerId === seller,
      ),
    ) as AmazonAuditState["observations"],
  { memoizeOptions: { resultEqualityCheck: shallowEqual } },
);
const auditInputs = createSelector(
  [
    (s: any) => s.amazonAudit?.sellerId || "",
    (s: any) =>
      s.amazonAudit?.marketplaceId || initialAmazonAudit.marketplaceId,
    ukObservations,
    (s: any) => s.amazonAudit?.submissions || initialAmazonAudit.submissions,
    (s: any) => s.amazonAudit?.mappings || initialAmazonAudit.mappings,
    (s: any) => s.amazonAudit?.pricing,
    (s: any) => s.amazonAudit?.imageBaselines,
    readbackRuns,
  ],
  (
    sellerId,
    marketplaceId,
    observations,
    submissions,
    mappings,
    pricing,
    imageBaselines,
    runs,
  ) => ({
    ...initialAmazonAudit,
    sellerId,
    marketplaceId,
    observations,
    submissions,
    mappings,
    pricing,
    imageBaselines,
    runs,
  }),
);

export const selectAmazonListingInputs = createSelector(
  [
    inventoryInputs,
    listingInputs,
    auditInputs,
    (s: any) => s.amazonPreparation || initialPreparation,
    (s: any) => s.amazonCatalog,
  ],
  (inventory, listings, amazonAudit, amazonPreparation, amazonCatalog) => ({
    inventory,
    listings,
    amazonAudit,
    amazonPreparation,
    amazonCatalog,
  }),
);
// The dashboard and its open UK issue category share the same calculation.
export const selectAmazonSyncRows = createSelector(
  [selectAmazonListingInputs],
  projectAmazonSync,
);
export const selectMarketplaceListingInputs = createSelector(
  [
    items,
    listingInputs,
    (s: any) => s.amazonAudit?.sellerId,
    (s: any) => s.amazonAudit?.observations || empty,
    (s: any) => s.amazonAudit?.mappings || empty,
    (s: any) => s.amazonPreparation?.jobs || empty,
  ],
  (idToItem, listings, sellerId, observations, mappings, jobs) => ({
    inventory: { idToItem },
    listings,
    amazonAudit: { sellerId, observations, mappings },
    amazonPreparation: { jobs },
  }),
);
export const selectShopifyListingInputs = createSelector(
  [
    inventoryInputs,
    shopifyListingMetadata,
    (s: any) => s.shopifyCatalog?.handleToListing || empty,
  ],
  (inventory, listings, handleToListing) => ({
    inventory,
    listings,
    shopifyCatalog: { handleToListing },
  }),
);
