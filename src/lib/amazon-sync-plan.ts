import { imageChanges, rejectedAmazonImageFields } from "./amazon-images";
import { missingAmazonProductFacts } from "./amazon-product-attributes";
import {
  auditScope,
  UK_MARKETPLACE,
  projectAmazonAudit,
  initialAmazonAudit,
} from "./amazon-audit";
import {
  initialPreparation,
  preparationScope,
  projectPreparation,
  type PreparationEntry,
  type PreparationRow,
} from "./amazon-preparation";
import { buildAmazonVariationFamily } from "./amazon-variation-family";
import { buildAmazonListingCreateDraft } from "./amazon-listing-projection";
import {
  amazonExchangeRate,
  amazonPrice,
  categoryMapping,
  isAmifa,
  amazonSyncBrand,
  type AmazonSyncBrand,
} from "./amazon-defaults";

export const amazonSyncIssues = {
  presence: "New listings",
  offer_match: "One matched Amazon listing",
  offer_multiple_matches: "Multiple possible listings",
  new_listing_required: "New listing required",
  category: "Category",
  missing_data: "Missing product data",
  quantity: "Inventory quantity",
  price: "Price",
  variant_image: "Variant image",
  gallery: "Product images",
  metadata: "Title and description",
  weight: "Weight",
  variant_structure: "Variant relationships",
  attributes: "Product details",
  featured_offer: "Offer not featured",
  offer_unchecked: "Offer status needs checking",
  all: "All changes",
  attention: "Needs attention",
  processing: "In progress",
  synced: "In sync",
} as const;
export type AmazonSyncIssue = keyof typeof amazonSyncIssues;
export const isOfferPreparationIssue = (issue: AmazonSyncIssue): boolean =>
  ["offer_match", "offer_multiple_matches", "new_listing_required"].includes(
    issue,
  );
export const syncAttributes: Partial<Record<AmazonSyncIssue, string[]>> = {
  attributes: [
    "batteries_required",
    "supplier_declared_dg_hz_regulation",
    "unit_count",
    "number_of_items",
    "model_number",
    "size",
    "safety_warning",
    "condition_type",
    "skip_offer",
    "list_price",
    "country_of_origin",
    "manufacturer",
    "warranty_description",
    "included_components",
    "model_name",
    "style",
    "department",
    "material",
    "ink",
    "item_length_width_height",
    "item_width_height",
    "item_length",
    "is_fragile",
    "contains_liquid_contents",
    "ingredients",
    "hair_type",
    "lifestyle",
    "target_audience_keyword",
    "generic_keyword",
    "item_form",
  ],
  quantity: ["fulfillment_availability"],
  price: ["purchasable_offer"],
  variant_image: ["main_product_image_locator"],
  gallery: Array.from(
    { length: 8 },
    (_, i) => `other_product_image_locator_${i + 1}`,
  ),
  metadata: ["item_name", "product_description", "bullet_point"],
  weight: ["item_package_weight"],
  variant_structure: [
    "parentage_level",
    "variation_theme",
    "child_parent_sku_relationship",
  ],
};
// Amazon adds locale identifiers and changes map order during readback.
export function comparableAmazonAttribute(v: any): string {
  return JSON.stringify(v ?? [], (key, value) => {
    if (key === "marketplace_id" || key === "language_tag") return undefined;
    if (typeof value === "string") return value.replace(/\s+/g, " ").trim();
    return value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, value[k]]),
        )
      : value;
  });
}
export interface AmazonSyncDetail {
  key: string;
  subtype: string;
  sku: string;
  issue: AmazonSyncIssue;
  local: any;
  remote: any;
  reason: string;
}
export interface AmazonSyncRow {
  members?: PreparationRow[];
  brand?: AmazonSyncBrand;
  handle: string;
  title: string;
  category: string;
  image: string;
  details: AmazonSyncDetail[];
  entries: Partial<Record<AmazonSyncIssue, PreparationEntry[]>>;
  issues: AmazonSyncIssue[];
}
const terminal = new Set(["blocked", "unknown"]);
const pending = new Set([
  "queued",
  "publish_queued",
  "publishing",
  "readback_pending",
]);
export function projectAmazonOfferRows(state: any): PreparationRow[] {
  const audit = state.amazonAudit || initialAmazonAudit;
  const prep = state.amazonPreparation || initialPreparation;
  if (!audit.sellerId) return [];
  const rows = projectAmazonAudit(audit, state.inventory, state.listings);
  const effective = { ...prep, decisions: { ...prep.decisions } };
  const rate = amazonExchangeRate(prep, audit.sellerId);
  for (const row of rows) {
    const listing = state.listings.handleToListing[row.family];
    const item = state.inventory.idToItem[row.key];
    const brand = amazonSyncBrand(listing, item);
    if (!brand) continue;
    const old = prep.decisions[preparationScope(audit.sellerId, row.key)];
    effective.decisions[preparationScope(audit.sellerId, row.key)] = {
      ...old,
      priceGBP:
        brand !== "Amifa" && String(old?.priceGBP || "").trim()
          ? old.priceGBP
          : String(amazonPrice(item?.price, rate)),
      ...(brand === "Amifa"
        ? {
            productType: categoryMapping(
              prep,
              audit.sellerId,
              listing?.productCategory || "",
            ).productType,
          }
        : {}),
    };
  }
  return projectPreparation(
    effective,
    { ...audit, rows },
    state.inventory,
    state.listings,
    undefined,
    state.amazonCatalog,
  );
}
export function projectAmazonSync(state: any): AmazonSyncRow[] {
  const audit = state.amazonAudit || initialAmazonAudit;
  if (!audit.sellerId) return [];
  const prep = state.amazonPreparation || initialPreparation;
  const inventory = state.inventory,
    listings = state.listings;
  const seller = audit.sellerId,
    rate = amazonExchangeRate(prep, seller);
  const shippingGroups = new Map<string, any>();
  for (const o of Object.values(audit.observations) as any[])
    if (
      o.sellerId === seller &&
      o.marketplaceId === UK_MARKETPLACE &&
      o.status === 200 &&
      o.raw?.summaries?.some((s: any) => s.status?.includes("BUYABLE")) &&
      isAmifa(undefined, { brand: o.raw?.attributes?.brand?.[0]?.value })
    )
      for (const group of o.raw?.attributes?.merchant_shipping_group || [])
        if (group.value) shippingGroups.set(group.value, group);
  const defaultShippingGroup =
    shippingGroups.size === 1 ? [...shippingGroups.values()][0] : null;
  const prepared = projectAmazonOfferRows(state);
  const groups = new Map<string, PreparationRow[]>();
  for (const r of prepared) {
    if (
      !r.row.family ||
      !amazonSyncBrand(
        listings.handleToListing[r.row.family],
        inventory.idToItem[r.row.key],
      )
    )
      continue;
    groups.set(r.row.family, [...(groups.get(r.row.family) || []), r]);
  }
  return [...groups]
    .flatMap(([handle, members]) => {
      const listing = listings.handleToListing[handle] || {
        title: members[0].row.title,
      };
      const brand = amazonSyncBrand(
        listing,
        inventory.idToItem[members[0].row.key],
      )!;
      const owned = brand === "Amifa";
      if (owned && !listings.handleToListing[handle]) return [];
      const obs = (r: PreparationRow) =>
        audit.observations[
          auditScope(seller, UK_MARKETPLACE, r.row.sku || r.row.key)
        ];
      if (!members.some((r) => r.row.onHand > 0 || obs(r)?.status === 200))
        return [];
      const mapping = categoryMapping(
        prep,
        seller,
        listing.productCategory || "",
      );
      const result: AmazonSyncRow = {
        members,
        handle,
        brand,
        title: listing.title,
        category: listing.productCategory || "",
        image:
          listing.images?.[0]?.url ||
          inventory.idToItem[members[0].row.key]?.image ||
          "",
        details: [],
        entries: {},
        issues: [],
      };
      function detail(
        r: PreparationRow,
        issue: AmazonSyncIssue,
        local: any,
        remote: any,
        reason = "",
      ) {
        result.details.push({
          key: r.row.key,
          subtype: r.row.subtype,
          sku: r.row.sku || r.row.key,
          issue,
          local,
          remote,
          reason,
        });
        if (!result.issues.includes(issue)) result.issues.push(issue);
      }
      const family =
        owned && members.length > 1
          ? buildAmazonVariationFamily({
              handle,
              rows: members,
              inventory,
              listings,
              decision: {
                productType: mapping.productType,
                variationTheme: mapping.variationTheme,
                identifierExemption: true,
              },
            })
          : null;
      const desired = new Map<string, PreparationEntry>();
      if (family && !family.reason)
        for (const entry of family.entries) desired.set(entry.itemKey, entry);
      if (owned && !family)
        for (const r of members) {
          const draft = buildAmazonListingCreateDraft({
            handle,
            itemKey: r.row.key,
            item: {
              ...inventory.idToItem[r.row.key],
              amazonFacts: r.decision.productFacts,
            },
            listing,
            marketplaceId: UK_MARKETPLACE,
            productType: mapping.productType,
          });
          if (draft)
            desired.set(r.row.key, {
              itemKey: r.row.key,
              sku: r.row.sku || r.row.key,
              method: "PUT",
              body: {
                productType: mapping.productType,
                requirements: "LISTING",
                attributes: {
                  ...draft.submissions[0].payload.attributes,
                  purchasable_offer: [
                    {
                      marketplace_id: UK_MARKETPLACE,
                      currency: "GBP",
                      our_price: [{ schedule: [{ value_with_tax: r.price }] }],
                    },
                  ],
                  fulfillment_availability: [
                    {
                      fulfillment_channel_code: "DEFAULT",
                      quantity: r.row.onHand,
                    },
                  ],
                },
              },
            });
        }

      for (const entry of desired.values())
        if (defaultShippingGroup && entry.family?.role !== "parent")
          entry.body.attributes.merchant_shipping_group = [
            { ...defaultShippingGroup },
          ];

      for (const r of members) {
        const observation = obs(r),
          job = r.job;
        const runs = Object.values(audit.runs || {}) as any[];
        const readback = runs
          .filter(
            (j) =>
              j.sellerId === seller &&
              j.mode === `sku:${r.row.sku || r.row.key}` &&
              j.startedAt >= (job?.submittedAt || Infinity),
          )
          .sort((a, b) => b.startedAt - a.startedAt)[0];
        const inProgress =
          job &&
          (pending.has(job.status) ||
            (job.status === "submitted" &&
              (!observation ||
                observation.at < job.submittedAt ||
                readback?.status === "waiting")));
        const liveRaw = observation?.raw;
        const liveExisting =
          observation?.status === 200 &&
          (liveRaw?.summaries || []).some((s: any) => s.asin);
        const liveType =
          liveRaw?.productTypes?.[0]?.productType ||
          liveRaw?.summaries?.[0]?.productType ||
          "PRODUCT";
        const stockValid =
          Number.isInteger(r.row.onHand) &&
          r.row.onHand >= 0 &&
          Number(inventory.idToItem[r.row.key]?.pieces || 1) === 1;
        const selectable =
          !r.decision.deferred &&
          r.decision.included !== false &&
          !r.row.detail.includes("Multiple inventory") &&
          !r.row.detail.includes("variation parent");
        let reason = "";
        if (inProgress) {
          detail(
            r,
            "processing",
            null,
            null,
            job.error ||
              (job.status === "submitted"
                ? "Amazon accepted this submission. Waiting for readback to confirm the changes; acceptance alone does not mean the listing is ready."
                : "Queued on the server or awaiting Amazon readback."),
          );
          continue;
        }
        const rejection =
          observation?.status === 200 && !liveExisting
            ? (liveRaw?.issues || []).filter((i: any) => i.severity === "ERROR")
            : [];
        if (rejection.length) {
          detail(
            r,
            "attention",
            mapping.productType,
            liveType,
            `No ASIN assigned. ${job?.entry?.body?.productType ? "Submitted type: " + job.entry.body.productType : "Mapped type: " + (mapping.productType || "unknown")}. Amazon type: ${liveRaw?.productTypes?.[0]?.productType || liveRaw?.summaries?.[0]?.productType || "unknown"}. ${rejection.map((i: any) => `${i.code}: ${i.message}`).join(" · ")}`,
          );
          continue;
        }
        const missingFacts = owned
          ? missingAmazonProductFacts(
              mapping.productType,
              inventory.idToItem[r.row.key],
              listing,
              r.decision.productFacts,
            )
          : [];
        if (
          job &&
          terminal.has(job.status) &&
          (job.status === "unknown" || !missingFacts.length) &&
          (!observation || observation.at < job.updatedAt)
        ) {
          detail(
            r,
            "attention",
            null,
            null,
            job.error || "Amazon rejected this submission.",
          );
          if (
            job.status === "unknown" ||
            (!liveExisting &&
              job.entry?.method === "PUT" &&
              JSON.stringify(job.entry.body) ===
                JSON.stringify(desired.get(r.row.key)?.body))
          ) {
            continue;
          }
        }
        if (
          liveExisting &&
          r.row.onHand > 0 &&
          (liveRaw?.summaries || []).some((s: any) =>
            s.status?.includes("BUYABLE"),
          )
        ) {
          const pricing =
            audit.pricing?.[auditScope(seller, UK_MARKETPLACE, r.row.sku)];
          const mine = pricing?.raw?.payload?.Offers?.find(
            (o: any) => o.MyOffer || o.SellerId === seller,
          );
          if (
            pricing?.status === 200 &&
            typeof mine?.IsBuyBoxWinner === "boolean"
          ) {
            if (!mine.IsBuyBoxWinner)
              detail(
                r,
                "featured_offer",
                "Featured Offer",
                "Not featured",
                "Your offer is buyable but Amazon is not featuring it. Check Pricing Health in Seller Central; syncing listing data cannot guarantee selection.",
              );
          } else
            detail(
              r,
              "offer_unchecked",
              null,
              null,
              pricing && pricing.status !== 200
                ? `Featured Offer check failed (HTTP ${pricing.status}). Refresh from Amazon to retry.`
                : "Refresh from Amazon to check Featured Offer status.",
            );
        }
        if (liveExisting && selectable) {
          for (const issue of ["quantity", "price"] as const) {
            const quantity = issue === "quantity";
            const valid = quantity
              ? stockValid
              : r.price > 0 && Number.isFinite(r.price);
            const changed = quantity
              ? r.row.quantity !== r.row.onHand
              : Number(String(r.row.price).replace("GBP ", "")) !== r.price;
            if (!valid || !changed) continue;
            const field = quantity
              ? "fulfillment_availability"
              : "purchasable_offer";
            const value = quantity
              ? [
                  {
                    ...(liveRaw.attributes?.[field]?.find(
                      (a: any) => a.fulfillment_channel_code === "DEFAULT",
                    ) || {}),
                    fulfillment_channel_code: "DEFAULT",
                    quantity: r.row.onHand,
                  },
                ]
              : [
                  {
                    ...(liveRaw.attributes?.[field]?.find(
                      (a: any) =>
                        (!a.marketplace_id ||
                          a.marketplace_id === UK_MARKETPLACE) &&
                        (!a.audience || a.audience === "ALL"),
                    ) || {}),
                    marketplace_id: UK_MARKETPLACE,
                    currency: "GBP",
                    our_price: [{ schedule: [{ value_with_tax: r.price }] }],
                  },
                ];
            detail(r, issue, value, liveRaw.attributes?.[field] || []);
            result.entries[issue] = [
              ...(result.entries[issue] || []),
              {
                itemKey: r.row.key,
                sku: r.row.sku,
                method: "PATCH",
                syncIssue: issue,
                body: {
                  productType: liveType,
                  patches: [
                    { op: "replace", path: `/attributes/${field}`, value },
                  ],
                },
              },
            ];
          }
        }
        if (!owned) {
          if (liveExisting) {
            if ((liveRaw.issues || []).some((i: any) => i.severity === "ERROR"))
              detail(r, "attention", null, null, r.row.detail);
            if (
              !stockValid ||
              !(r.price > 0) ||
              !Number.isFinite(r.price) ||
              !selectable
            )
              detail(
                r,
                "attention",
                null,
                null,
                !selectable
                  ? "Excluded or ambiguous inventory mapping. Review offer preparation."
                  : "Enter a positive price and resolve the inventory stock unit.",
              );
          } else if (observation?.status === 200) {
            detail(
              r,
              "attention",
              null,
              null,
              "This seller SKU exists without a confirmed ASIN. Refresh or resolve it in Amazon before retrying.",
            );
          } else if (
            !selectable ||
            (observation && observation.status !== 404)
          ) {
            detail(
              r,
              "attention",
              null,
              null,
              r.row.detail ||
                "Review the inventory mapping and refresh the seller SKU.",
            );
          } else if (
            r.entry?.body.requirements === "LISTING_OFFER_ONLY" &&
            !r.reason
          ) {
            detail(r, "presence", r.entry.body.attributes, null);
            result.entries.presence = [
              ...(result.entries.presence || []),
              { ...r.entry, syncIssue: "offer" },
            ];
          } else {
            const candidates = r.offerMatch?.candidates || [];
            const chosenAsin = String(r.decision.asin || "").trim();
            if (r.offerMatch?.error) {
              detail(r, "attention", null, null, r.offerMatch.error);
            } else if (!r.offerMatch?.checked && !chosenAsin) {
              detail(
                r,
                "attention",
                null,
                null,
                "Find ASIN matches first. This barcode has not been checked yet.",
              );
            } else if (candidates.length > 1) {
              detail(
                r,
                "offer_multiple_matches",
                null,
                null,
                `${candidates.length} possible Amazon listings. Choose the exact product, variant and pack size, then save offer choices.`,
              );
            } else if (candidates.length === 1 || chosenAsin) {
              detail(
                r,
                "offer_match",
                null,
                null,
                `Review ASIN ${chosenAsin || candidates[0].asin}, confirm the exact product, variant and pack size, then save offer choices.`,
              );
            } else {
              detail(
                r,
                "new_listing_required",
                null,
                null,
                "No Amazon listing was found for this JAN. A new catalogue listing is needed unless you can identify an exact existing ASIN manually.",
              );
            }
          }
          continue;
        }
        if (!mapping.productType)
          reason = "Choose a mapping on Amazon Categories.";
        else if (!(rate > 0) || !Number.isFinite(rate))
          reason = "Set a positive EUR to GBP exchange rate.";
        else if (!(r.price > 0) || !Number.isFinite(r.price))
          reason = "The inventory item needs a positive euro price.";
        else if (
          !Number.isInteger(r.row.onHand) ||
          r.row.onHand < 0 ||
          Number(inventory.idToItem[r.row.key]?.pieces || 1) !== 1
        )
          reason = "Resolve the inventory stock unit.";
        else if (r.decision.deferred || r.decision.included === false)
          reason = "Excluded in advanced preparation.";
        else if (
          r.row.detail.includes("Multiple inventory") ||
          r.row.detail.includes("variation parent")
        )
          reason = r.row.detail;
        else if (observation && ![200, 404].includes(observation.status))
          reason = r.row.detail;
        else if (r.row.sku && !observation)
          reason = "Refresh the mapped seller SKU first.";
        if (reason) {
          detail(
            r,
            mapping.productType ? "attention" : "category",
            mapping.productType,
            "",
            reason,
          );
          continue;
        }
        if (missingFacts.length) {
          detail(
            r,
            "missing_data",
            missingFacts,
            null,
            `Enter Amazon product details: ${missingFacts.join(", ")}.`,
          );
          continue;
        }
        const want = desired.get(r.row.key);
        if (!want) {
          detail(
            r,
            "attention",
            null,
            null,
            family?.reason || "Could not build the local listing.",
          );
          continue;
        }
        const raw = observation?.raw,
          existing = observation?.status === 200;
        const hasAsin = !!(raw?.summaries || []).find((s: any) => s.asin);
        if (!existing || !hasAsin) {
          const parentErrors = family
            ? audit.observations[
                auditScope(seller, UK_MARKETPLACE, family.parentSku)
              ]?.raw?.issues?.filter((i: any) => i.severity === "ERROR") || []
            : [];
          if (parentErrors.length) {
            detail(
              r,
              "attention",
              null,
              null,
              `Resolve the parent listing first: ${parentErrors.map((i: any) => `${i.code}: ${i.message}`).join(" · ")}`,
            );
            continue;
          }
          const candidates = r.row.skuCandidates.filter((s) => s !== r.row.sku);
          if (
            candidates.length ||
            r.decision.asin ||
            r.offerMatch?.candidates.length
          ) {
            detail(
              r,
              "attention",
              null,
              null,
              "Review the existing ASIN or SKU matches in advanced preparation before creating this product.",
            );
            continue;
          }
          detail(r, "presence", want.body.attributes, null);
          if (!existing && r.row.onHand === 0 && !family) continue;
          result.entries.presence = [
            ...(result.entries.presence || []),
            { ...want, syncIssue: "presence" },
          ];
          continue;
        }
        if ((raw.issues || []).some((i: any) => i.severity === "ERROR"))
          detail(r, "attention", null, null, r.row.detail);
        const remoteType =
          raw.productTypes?.[0]?.productType || raw.summaries?.[0]?.productType;
        if (remoteType !== mapping.productType) {
          detail(r, "category", mapping.productType, remoteType);
          result.entries.category = [
            ...(result.entries.category || []),
            {
              itemKey: r.row.key,
              sku: want.sku,
              method: "PUT",
              syncIssue: "category",
              body: {
                productType: mapping.productType,
                requirements: "LISTING",
                attributes: raw.attributes,
              },
            },
          ];
        }
        const rejectedImages = rejectedAmazonImageFields(
          raw.issues,
          want.body.attributes,
          raw.attributes,
          job?.entry.body.attributes ||
            Object.fromEntries(
              (job?.entry.body.patches || []).map((p: any) => [
                p.path.replace("/attributes/", ""),
                p.value,
              ]),
            ),
        );
        for (const [issue, baseFields] of Object.entries(syncAttributes) as [
          AmazonSyncIssue,
          string[],
        ][]) {
          if (issue === "quantity" || issue === "price") continue;
          let fields = baseFields;
          if (issue === "variant_structure") {
            if (!family || family.reason) continue;
            fields = [...fields, want.family!.attribute];
          }
          const a = want.body.attributes,
            b = raw.attributes || {};
          const patches: any[] = [];
          const changedImages =
            issue === "variant_image" || issue === "gallery"
              ? imageChanges(state, seller, want.sku, a, b, rejectedImages)
              : null;
          for (const field of fields) {
            if (changedImages && !changedImages.includes(field)) continue;
            let local = a[field] || [],
              remote = b[field] || [];
            const different =
              comparableAmazonAttribute(local) !==
              comparableAmazonAttribute(remote);
            if (!different && !rejectedImages.includes(field)) continue;
            // Absence of a local optional field does not erase Amazon content.
            if (!local.length && issue !== "gallery") continue;
            detail(r, issue, local, remote);
            patches.push({
              op: local.length ? "replace" : "delete",
              path: `/attributes/${field}`,
              value: local.length ? local : remote,
            });
          }
          if (patches.length) {
            const entry: PreparationEntry = {
              itemKey: r.row.key,
              sku: want.sku,
              method: "PATCH",
              syncIssue: issue,
              body: { productType: remoteType || mapping.productType, patches },
            };
            if (issue === "variant_structure") {
              // Relationship updates include the complete child link and dimension.
              entry.body.patches = fields.map((field) => ({
                op: "replace",
                path: `/attributes/${field}`,
                value: a[field],
              }));
              entry.family = want.family;
            }
            result.entries[issue] = [...(result.entries[issue] || []), entry];
          }
        }
      }
      if (family) {
        for (const issue of ["presence", "variant_structure"] as const) {
          const children = result.entries[issue];
          if (!children?.length) continue;
          const parent = family.entries.find(
            (e) => e.family?.role === "parent",
          );
          // A blocked sibling does not prevent adding a missing, valid child.
          if (parent)
            result.entries[issue] = [
              { ...parent, syncIssue: issue },
              ...children,
            ];
        }
      }
      result.entries.all = combineAmazonChanges(result.entries);
      if (family && !family.reason && result.entries.category?.length) {
        const parent = family.entries.find((e) => e.family?.role === "parent");
        if (parent && !result.entries.all.some((e) => e.sku === parent.sku))
          result.entries.all.unshift({
            ...parent,
            syncIssue: "variant_structure",
          });
        for (const entry of result.entries.all)
          if (entry.updateExisting) {
            const want = desired.get(entry.itemKey);
            if (!want?.family) continue;
            entry.family = want.family;
            for (const field of [
              "parentage_level",
              "variation_theme",
              "child_parent_sku_relationship",
              want.family.attribute,
            ]) {
              entry.body.attributes[field] = want.body.attributes[field];
              entry.syncPatches!.push({
                op: "replace",
                path: `/attributes/${field}`,
                value: want.body.attributes[field],
              });
            }
          }
      }
      if (!result.issues.length) result.issues = ["synced"];
      return [result];
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}
// Keep a family in one request; writes are committed together before leaving UI.
export function batchAmazonSync(
  rows: AmazonSyncRow[],
  issue: AmazonSyncIssue,
): PreparationEntry[][] {
  const batches: PreparationEntry[][] = [];
  for (const row of rows) {
    const entries = row.entries[issue];
    if (!entries?.length) continue;
    if (entries.length > 100 || JSON.stringify(entries).length > 600000)
      throw Error(`${row.title} is too large for one Amazon request.`);
    let batch = batches[batches.length - 1];
    if (
      !batch ||
      batch.length + entries.length > 100 ||
      JSON.stringify([...batch, ...entries]).length > 600000
    ) {
      batch = [];
      batches.push(batch);
    }
    batch.push(...entries);
  }
  if (batches.length > 400 || JSON.stringify(batches).length > 8000000)
    throw Error("Select fewer products for this sync.");
  return batches;
}

// One write per SKU combines every supported difference. Family parents remain
// in the same durable request as any children needing creation/relationships.
export function combineAmazonChanges(
  groups: AmazonSyncRow["entries"],
): PreparationEntry[] {
  const merged = new Map<string, PreparationEntry>();
  const changes = new Map<string, any[]>();
  for (const [issue, entries] of Object.entries(groups)) {
    if (issue === "all") continue;
    for (const entry of entries || []) {
      const old = merged.get(entry.sku);
      if (entry.method === "PUT") {
        if (
          !old ||
          entry.family?.role === "parent" ||
          issue === "presence" ||
          issue === "category"
        )
          merged.set(entry.sku, structuredClone(entry));
      } else {
        changes.set(entry.sku, [
          ...(changes.get(entry.sku) || []),
          ...entry.body.patches,
        ]);
        if (!old)
          merged.set(entry.sku, {
            ...entry,
            syncIssue: "all",
            body: { productType: entry.body.productType, patches: [] },
          });
        else if (entry.family)
          merged.set(entry.sku, { ...old, family: entry.family });
      }
    }
  }
  for (const [sku, entry] of merged) {
    const patches = [
      ...new Map((changes.get(sku) || []).map((p) => [p.path, p])).values(),
    ];
    if (entry.method === "PATCH") {
      entry.syncIssue = "all";
      entry.body.patches = patches;
    } else if (entry.syncIssue === "category") {
      entry.syncIssue = "all";
      (entry as any).updateExisting = true;
      (entry as any).syncPatches = patches;
      for (const p of patches) {
        const key = p.path.replace("/attributes/", "");
        if (p.op === "delete") delete entry.body.attributes[key];
        else entry.body.attributes[key] = p.value;
      }
    }
  }
  return [...merged.values()].sort(
    (a, b) =>
      Number(b.family?.role === "parent") - Number(a.family?.role === "parent"),
  );
}
