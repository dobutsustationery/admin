import { readable } from "svelte/store";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Firestore,
} from "firebase/firestore";
import { etsyLatestListingResults, type EtsyListing } from "../etsy-listings";
import { marketplaceCoverage } from "../amazon-marketplace-issues";
import type { Coverage } from "./model";
import type { ShopifyCatalogState } from "../shopify-catalog-slice";

export function etsyFeed(db: Firestore) {
  return readable(
    {
      listings: [] as EtsyListing[],
      mappings: {} as Record<string, string>,
      meta: {} as any,
      error: "",
      ready: false,
    },
    (set) => {
      let listings: EtsyListing[] = [],
        mappings: Record<string, string> = {},
        meta: any = {},
        error = "";
      const loaded = new Set<string>();
      function emit(key: string) {
        if (key) loaded.add(key);
        const ids = new Set(meta.listingIds || []);
        const visible = listings.filter((l) => ids.has(l.listingId));
        set({
          listings: visible,
          mappings,
          meta,
          error,
          ready:
            loaded.size === 3 &&
            Array.isArray(meta.listingIds) &&
            visible.length === ids.size,
        });
      }
      function fail(e: Error) {
        error = e.message;
        emit("");
      }
      const stops = [
        onSnapshot(
          doc(db, "etsy_listing_sync", "state"),
          (s) => {
            meta = s.data() || {};
            emit("meta");
          },
          fail,
        ),
        onSnapshot(
          collection(db, "etsy_listing_catalog"),
          (s) => {
            listings = s.docs.map((d) => d.data() as EtsyListing);
            emit("listings");
          },
          fail,
        ),
        onSnapshot(
          collection(db, "etsy_listing_mappings"),
          (s) => {
            mappings = Object.fromEntries(
              s.docs.map((d) => [d.id, d.data().itemKey]),
            );
            emit("mappings");
          },
          fail,
        ),
      ];
      return () => stops.forEach((stop) => stop());
    },
  );
}
export function etsyResults(db: Firestore) {
  return readable<Record<string, any>>({}, (set) =>
    onSnapshot(
      query(
        collection(db, "etsy_listing_results"),
        orderBy("startedAtMs", "desc"),
        limit(20),
      ),
      (s) =>
        set(
          etsyLatestListingResults(
            s.docs.map((d) => ({ id: d.id, ...d.data() })),
          ),
        ),
    ),
  );
}
export function coverage(
  shop: ShopifyCatalogState,
  etsy: { ready: boolean; meta: any; error: string },
  audit: any,
): Coverage[] {
  return [
    {
      channel: "Shopify",
      name: "Shopify",
      at: shop.lastSyncCompletedAtMs,
      incomplete: !shop.hasCompletedFullSync,
      running: !!shop.activeRequestId,
      error:
        shop.lastSyncFailedAtMs > shop.lastSyncCompletedAtMs
          ? shop.lastSyncError || "Check failed"
          : "",
    },
    {
      channel: "Etsy",
      name: "Etsy",
      at: etsy.meta.completedAtMs || 0,
      incomplete: !etsy.ready,
      running: !!etsy.meta.activeRequestId,
      error: etsy.error || etsy.meta.error,
    },
    ...marketplaceCoverage(audit).map((m) => ({
      channel: "Amazon" as const,
      market: m.id,
      name: "Amazon " + m.name,
      at: m.complete?.updatedAt || 0,
      running: m.run?.status === "waiting",
      error:
        m.run && m.run.status !== "complete" && m.run.status !== "waiting"
          ? m.run.error || m.run.status
          : "",
    })),
  ];
}
