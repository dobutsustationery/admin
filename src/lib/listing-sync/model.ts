import { UK_MARKETPLACE } from "../amazon-audit";
import type { ShopifyListingProjection } from "../shopify-listing-projection";
import type { EtsyRow } from "../etsy-listings";
import type { AmazonSyncRow } from "../amazon-sync-plan";

export const channels = ["Shopify", "Etsy", "Amazon"] as const;
export type Channel = (typeof channels)[number];
export const fields = {
  stock: "Stock",
  price: "Prices",
  deactivate: "Deactivate on Etsy",
  match: "Match variants",
  photos: "Photos",
  title: "Titles",
  description: "Descriptions",
  content: "Listing details",
  visibility: "Visibility",
  offer: "Add offers",
  create: "New listings",
  compliance: "Compliance",
  help: "Needs your input",
};
export type Field = keyof typeof fields;
export const states = {
  action: "Needs action",
  pending: "In progress",
  current: "Up to date",
  unchecked: "Unchecked",
};
export type Status = keyof typeof states;
export interface Variant {
  sku: string;
  jan: string;
  name: string;
  asin?: string;
  at?: number;
  stock?: number | null;
  target?: number;
  price?: number | null;
  wantedPrice?: number;
  image?: string;
  storeImage?: string;
  note?: string;
  market?: string;
}
export interface Change {
  field: Field;
  note: string;
  action?: string;
  link?: string;
  market?: string;
}
export interface Listing {
  id: string;
  channel: Channel;
  key: string;
  title: string;
  image: string;
  brand?: string;
  link: string;
  terms: string[];
  variants: Variant[];
  changes: Change[];
  recheck?: string;
  failure?: string;
  pending?: string;
  excluded?: boolean;
  risk?: boolean;
  state?: string;
  shopify?: ShopifyListingProjection;
  etsy?: EtsyRow;
  amazon?: AmazonSyncRow;
}
export interface Coverage {
  channel: Channel;
  market?: string;
  name: string;
  at: number;
  error?: string;
  running?: boolean;
  incomplete?: boolean;
}
export function needsCheck(c: Coverage, now: number) {
  return (
    !!c.error || !!c.incomplete || !c.at || now - c.at > 24 * 60 * 60 * 1000
  );
}
export function searchable(r: Listing) {
  return [
    r.key,
    ...r.terms,
    ...r.variants.flatMap((v) => [v.sku, v.jan, v.asin || ""]),
  ].filter(Boolean);
}
export function matches(r: Listing, query: string, exact = false) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (exact) return searchable(r).some((s) => s.toLowerCase() === q);
  return [
    r.title,
    r.brand,
    ...searchable(r),
    ...r.variants.map((v) => v.name),
  ].some((s) => s?.toLowerCase().includes(q));
}
export function label(field: Field) {
  return (
    (
      {
        stock: "Sync stock",
        price: "Sync price",
        title: "Sync title",
        description: "Sync description",
        deactivate: "Deactivate on Etsy",
        create: "Create on Amazon UK",
      } as Partial<Record<Field, string>>
    )[field] || "Review"
  );
}
export function scope(
  rows: Listing[],
  channel: string,
  market: string,
  brand: string,
) {
  return rows.flatMap((r) => {
    if ((channel && channel !== r.channel) || (brand && brand !== r.brand))
      return [];
    if (!market) return [r];
    const variants = r.variants.filter((v) => v.market === market);
    const changes = r.changes.filter((c) => c.market === market);
    return variants.length || changes.length
      ? [
          {
            ...r,
            variants,
            changes,
            risk: market === UK_MARKETPLACE && r.risk,
            failure: market === UK_MARKETPLACE ? r.failure : undefined,
            recheck: market === UK_MARKETPLACE ? r.recheck : undefined,
            pending: market === UK_MARKETPLACE ? r.pending : undefined,
          },
        ]
      : [];
  });
}
export function grouped(rows: Listing[]) {
  return (Object.keys(fields) as Field[])
    .map((field) => ({
      field,
      rows: rows
        .filter((r) => r.changes.some((c) => c.field === field))
        .sort(
          (a, b) =>
            Number(!!b.risk) - Number(!!a.risk) ||
            a.title.localeCompare(b.title),
        ),
    }))
    .filter((g) => g.rows.length);
}
export function eligible(
  rows: Listing[],
  field: Field,
  selected: Set<string>,
  locked: (row: Listing, field: Field) => boolean,
) {
  return rows.filter(
    (r) =>
      (!selected.size || selected.has(r.id)) &&
      !r.excluded &&
      !locked(r, field) &&
      r.changes.some((c) => c.field === field && !!c.action),
  );
}

export function coverageFor(r: Listing, coverage: Coverage[]) {
  return coverage.filter(
    (c) =>
      c.channel === r.channel &&
      (!c.market ||
        r.variants.some((v) => v.market === c.market) ||
        r.changes.some((d) => d.market === c.market)),
  );
}
export function hasGap(row: Listing, coverage: Coverage[], now: number) {
  const checks = coverageFor(row, coverage);
  return (
    !!row.recheck ||
    !checks.length ||
    checks.some((c) => needsCheck(c, now)) ||
    !!row.etsy?.remote?.inventoryError
  );
}
export function locked(row: Listing, coverage: Coverage[], now: number) {
  const c = coverage.find(
    (c) =>
      c.channel === row.channel && (!c.market || c.market === UK_MARKETPLACE),
  );
  return !!(
    row.excluded ||
    row.recheck ||
    row.pending ||
    !c ||
    c.running ||
    needsCheck(c, now)
  );
}
export function buckets(rows: Listing[], coverage: Coverage[], now: number) {
  const result: Record<Status, Listing[]> = {
    action: [],
    pending: [],
    current: [],
    unchecked: [],
  };
  for (const r of rows) {
    if (r.excluded) continue;
    const gap = hasGap(r, coverage, now);
    if (gap) result.unchecked.push(r);
    if (r.pending) result.pending.push(r);
    if (r.changes.length || r.failure) result.action.push(r);
    else if (!gap && !r.pending) result.current.push(r);
  }
  return result;
}
