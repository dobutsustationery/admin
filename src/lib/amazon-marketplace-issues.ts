import marketplaces from "../../functions/shared/amazon-marketplaces.json";
import {
  auditScope,
  UK_MARKETPLACE,
  type AuditObservation,
} from "./amazon-audit";
import { amazonSyncBrand } from "./amazon-defaults";
export { marketplaces };
export const marketplaceIssues = {
  gpsr_safety: "GPSR: warning and safety information",
  gpsr_manufacturer: "GPSR: manufacturer contact",
  gpsr_responsible: "GPSR: EU Responsible Person",
  gpsr_other: "GPSR: other compliance requirements",
  eu_approval: "Marketplace / brand approval",
  eu_epr: "EPR registration",
  remote_errors: "Other Amazon errors",
  remote_warnings: "Other Amazon warnings",
  remote_processing: "Offer not buyable",
} as const;
export type MarketplaceIssue = keyof typeof marketplaceIssues;
export const complianceKind: Partial<Record<MarketplaceIssue, string>> = {
  gpsr_safety: "safety_document",
  gpsr_manufacturer: "manufacturer",
  gpsr_responsible: "responsible_person",
};
export interface MarketplaceOffer {
  quantity?: number;
  status?: string;
  sku: string;
  marketplaceId: string;
  asin: string;
  at: number;
  issues: {
    category: MarketplaceIssue;
    code: string;
    message: string;
    severity: string;
    suppressed: boolean;
  }[];
}
export interface MarketplaceListing {
  handle: string;
  title: string;
  image: string;
  brand: string;
  offers: MarketplaceOffer[];
  issues: MarketplaceIssue[];
}
const list = (v: any): any[] => (Array.isArray(v) ? v : []);
export function projectMarketplaceIssues(
  state: any,
  includeHealthy = false,
): MarketplaceListing[] {
  const audit = state.amazonAudit;
  if (!audit?.sellerId) return [];
  const items = state.inventory?.idToItem || {};
  const idToHandle = state.listings?.idToHandle || {};
  const listings = state.listings?.handleToListing || {};
  const skuHandles = new Map<string, string>();
  const handleItems = new Map<string, string>();
  for (const [key, handle] of Object.entries(idToHandle)) {
    if (!handleItems.has(String(handle))) handleItems.set(String(handle), key);
    skuHandles.set(key, String(handle));
    const sku =
      audit.mappings?.[auditScope(audit.sellerId, UK_MARKETPLACE, key)];
    if (sku) skuHandles.set(sku, String(handle));
  }
  for (const job of Object.values(state.amazonPreparation?.jobs || {}) as any[])
    if (job.sellerId === audit.sellerId && job.entry?.sku) {
      const handle = job.entry.family?.handle || idToHandle[job.entry.itemKey];
      if (handle) skuHandles.set(job.entry.sku, handle);
    }
  const observations = (
    Object.values(audit.observations) as AuditObservation[]
  ).filter((o) => o.sellerId === audit.sellerId);
  const asinHandles = new Map<string, string>();
  for (const o of observations.filter(
    (o) => o.marketplaceId === UK_MARKETPLACE,
  ))
    for (const s of list(o.raw?.summaries))
      if (s.asin && skuHandles.has(o.sku))
        asinHandles.set(s.asin, skuHandles.get(o.sku)!);
  const rows = new Map<string, MarketplaceListing>();
  for (const o of observations) {
    if (!marketplaces.some((m) => m.id === o.marketplaceId)) continue;
    const summary =
      list(o.raw?.summaries).find((s) => s.marketplaceId === o.marketplaceId) ||
      {};
    const handle =
      skuHandles.get(o.sku) ||
      asinHandles.get(summary.asin) ||
      `amazon:${o.sku}`;
    const listing = listings[handle];
    const itemKey = handleItems.get(handle);
    const item = items[itemKey || o.sku];
    const issues: MarketplaceOffer["issues"] = [];
    const rawIssues = list(o.raw?.issues);
    const specifics = rawIssues.some((i) =>
      ["100526", "100527", "100528"].includes(String(i.code)),
    );
    for (const i of rawIssues) {
      const code = String(i.code);
      let category: MarketplaceIssue;
      if (code === "100526") category = "gpsr_safety";
      else if (code === "100527") category = "gpsr_manufacturer";
      else if (code === "100528") category = "gpsr_responsible";
      else if (code === "100632") {
        if (specifics) continue;
        category = "gpsr_other";
      } else if (
        code === "18299" ||
        /approval.*(?:brand|sell)|need approval/i.test(i.message || "")
      )
        category = "eu_approval";
      else if (
        code === "100530" ||
        /extended producer responsibility|\bEPR\b/.test(i.message || "")
      )
        category = "eu_epr";
      else
        category = i.severity === "ERROR" ? "remote_errors" : "remote_warnings";
      issues.push({
        category,
        code,
        message: i.message || "Amazon reported an issue without a description.",
        severity: i.severity || "WARNING",
        suppressed:
          list(i.enforcements?.actions).some(
            (a) => a.action === "LISTING_SUPPRESSED",
          ) ||
          (category.startsWith("gpsr_") &&
            rawIssues.some(
              (r) =>
                String(r.code) === "100632" &&
                list(r.enforcements?.actions).some(
                  (a) => a.action === "LISTING_SUPPRESSED",
                ),
            )),
      });
    }
    if (o.status !== 200 && o.status !== 404)
      issues.push({
        category: "remote_errors",
        code: `HTTP ${o.status}`,
        message: "Amazon could not read this offer. Refresh it to try again.",
        severity: "ERROR",
        suppressed: false,
      });
    const isParent = list(o.raw?.attributes?.parentage_level).some(
      (p) => p.value === "parent",
    );
    const qty = list(o.raw?.fulfillmentAvailability).find(
      (a) => a.fulfillmentChannelCode === "DEFAULT",
    )?.quantity;
    if (
      !issues.length &&
      o.status === 200 &&
      !isParent &&
      qty !== 0 &&
      !list(summary.status).includes("BUYABLE")
    )
      issues.push({
        category: "remote_processing",
        code: "NOT_BUYABLE",
        message:
          "Amazon has not reported this offer as buyable. Refresh to check processing, then review the offer in Seller Central if it remains unavailable.",
        severity: "WARNING",
        suppressed: false,
      });
    if (!issues.length && (!includeHealthy || o.status !== 200)) continue;
    if (!rows.has(handle))
      rows.set(handle, {
        handle,
        title: listing?.title || item?.description || summary.itemName || o.sku,
        image: summary.mainImage?.link || "",
        brand:
          amazonSyncBrand(listing, item) ||
          list(o.raw?.attributes?.brand)[0]?.value ||
          "Other",
        offers: [],
        issues: [],
      });
    const row = rows.get(handle)!;
    row.offers.push({
      sku: o.sku,
      marketplaceId: o.marketplaceId,
      asin: summary.asin || "",
      at: o.at,
      ...(includeHealthy
        ? {
            quantity: qty,
            status: list(summary.status).join(", "),
          }
        : {}),
      issues,
    });
    row.issues = [
      ...new Set([...row.issues, ...issues.map((i) => i.category)]),
    ];
  }
  return [...rows.values()].sort((a, b) => a.title.localeCompare(b.title));
}
export function marketplaceCoverage(audit: any) {
  const participating =
    audit?.marketplaces?.sellerId === audit?.sellerId
      ? new Set(
          list(audit.marketplaces.raw?.payload)
            .filter((p) => p.participation?.isParticipating)
            .map((p) => p.marketplace?.id),
        )
      : null;
  return marketplaces
    .filter((m) => !participating || participating.has(m.id))
    .map((m) => {
      const runs = (Object.values(audit?.runs || {}) as any[])
        .filter(
          (r) =>
            r.sellerId === audit?.sellerId &&
            r.marketplaceId === m.id &&
            r.mode === "catalogue",
        )
        .sort((a, b) => b.startedAt - a.startedAt || b.updatedAt - a.updatedAt);
      return {
        ...m,
        run: runs[0],
        complete: runs.find((r) => r.status === "complete"),
      };
    });
}
