import { UK_MARKETPLACE as uk } from "../amazon-audit";
import {
  amazonSyncIssues,
  type AmazonSyncRow,
  type AmazonSyncIssue,
} from "../amazon-sync-plan";
import {
  marketplaces,
  marketplaceIssues,
  type MarketplaceListing,
} from "../amazon-marketplace-issues";
import { label, type Listing, type Field } from "./model";

const groups: Partial<Record<AmazonSyncIssue, Field>> = {
  quantity: "stock",
  price: "price",
  presence: "create",
  offer_match: "offer",
  offer_multiple_matches: "match",
  new_listing_required: "create",
  category: "content",
  variant_image: "photos",
  gallery: "photos",
  metadata: "content",
  attributes: "content",
  weight: "content",
  variant_structure: "match",
  featured_offer: "visibility",
};
export function marketName(id?: string) {
  return marketplaces.find((m) => m.id === id)?.name || id || "";
}
function link(handle: string, issue = "") {
  return "/amazon-listings?" + new URLSearchParams({ q: handle, issue });
}
export function amazonRows(
  plans: AmazonSyncRow[],
  observations: MarketplaceListing[],
): Listing[] {
  const rows = new Map<string, Listing>();
  for (const plan of plans) {
    const { handle, title, brand, image } = plan;
    const row: Listing = {
      id: "amazon:" + handle,
      key: handle,
      title,
      brand,
      image,
      channel: "Amazon",
      link: link(handle),
      terms: [],
      amazon: plan,
      changes: [],
      variants: [],
    };
    rows.set(handle, row);
    for (const { row: v, price, job } of plan.members || []) {
      const amount = Number(v.price.replace(/^GBP /, ""));
      const sku = v.sku || v.key;
      row.variants.push({
        sku,
        jan: v.jan,
        name: v.subtype,
        asin: v.asin,
        market: uk,
        stock: v.quantity,
        target: v.onHand,
        price: Number.isFinite(amount) ? amount : null,
        wantedPrice: price,
        note: [v.detail, job?.result?.data?.submissionId]
          .filter(Boolean)
          .join(" · "),
        at: v.checkedAt,
      });
      if (v.onHand === 0 && Number(v.quantity) > 0) row.risk = true;
    }
    for (const d of plan.details) {
      if (d.issue === "processing") {
        row.pending = d.reason || "Waiting for Amazon";
        continue;
      }
      if (d.issue === "synced" || d.issue === "all") continue;
      const field = groups[d.issue] || "help";
      const entries = plan.entries[d.issue];
      const ready =
        (d.issue === "quantity" || d.issue === "price") &&
        entries?.length &&
        entries.every((e) => e.method === "PATCH" && e.syncIssue === d.issue);
      const note = ready
        ? "UK offers only"
        : d.sku + " · " + (d.reason || amazonSyncIssues[d.issue]);
      if (!row.changes.some((c) => c.field === field && c.note === note))
        row.changes.push({
          field,
          market: uk,
          note,
          action: ready ? label(field) : undefined,
          link: link(handle, d.issue),
        });
    }
  }
  for (const data of observations) {
    const { handle, title, brand, image } = data;
    const row: Listing = rows.get(handle) || {
      id: "amazon:" + handle,
      key: handle,
      title,
      brand,
      image,
      channel: "Amazon",
      link: link(handle),
      terms: [],
      changes: [],
      variants: [],
    };
    rows.set(handle, row);
    for (const offer of data.offers) {
      const { sku, asin, marketplaceId: market, at } = offer;
      if (!row.variants.some((v) => v.sku === sku && v.market === market))
        row.variants.push({
          sku,
          asin,
          market,
          at,
          name: "",
          jan: "",
          stock: offer.quantity,
          note: offer.status,
        });
      for (const i of offer.issues) {
        if (
          i.code &&
          row.changes.some(
            (c) =>
              c.market === market &&
              c.note.includes(sku) &&
              c.note.includes(i.code + ":"),
          )
        )
          continue;
        row.changes.push({
          market,
          field: /^(gpsr|eu_)/.test(i.category) ? "compliance" : "help",
          note: [sku, marketplaceIssues[i.category], i.code, i.message]
            .filter(Boolean)
            .join(" · "),
          link: link(handle, i.category),
        });
      }
    }
  }
  return [...rows.values()];
}
