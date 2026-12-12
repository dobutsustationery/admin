import {
  buildAdminShopifyListingProjection,
  buildComparableAdminShopifySyncProjection,
  isListingSyncDisabled,
} from "../shopify-listing-projection";
import {
  buildComparableRemoteListing,
  diffComparableShopifyListingsDetailed,
} from "../shopify-deep-diff";
import {
  etsyComparison,
  etsyIssueLabels,
  etsyQuantitySyncDeactivates,
  etsySyncEntry,
  etsyZeroStockHeld,
  type EtsyListing,
  type EtsyRow,
} from "../etsy-listings";
import {
  label,
  type Listing,
  type Field,
  type Change,
  type Variant,
} from "./model";

export function byHandle(state: any) {
  const index = new Map<string, any[]>();
  for (const [id, h] of Object.entries(state.listings.idToHandle) as [
    string,
    string,
  ][]) {
    const item = state.inventory.idToItem[id];
    if (!item) continue;
    if (!index.has(h)) index.set(h, []);
    index.get(h)!.push({ ...item, id });
  }
  return index;
}
export function shopifyRows(state: any): Listing[] {
  const products = state.listings.handleToListing;
  const remote = state.shopifyCatalog.handleToListing;
  const index = byHandle(state);
  const localHandles = new Map<string, string>();
  const normalize = (h: string) => h.trim().toLowerCase();
  for (const h of Object.keys(products)) localHandles.set(normalize(h), h);
  const stores = new Map(Object.keys(remote).map((h) => [normalize(h), h]));
  const rows: Listing[] = [];
  for (const k of new Set([...localHandles.keys(), ...stores.keys()])) {
    const h = localHandles.get(k) || stores.get(k)!;
    const listing = products[h],
      store = remote[stores.get(k)!];
    const items = index.get(h) || [];
    const projection = buildAdminShopifyListingProjection({
      handle: h,
      listing,
      items,
    });
    if (
      !store &&
      (!projection ||
        !listing.title ||
        listing.title.toLowerCase() === "untitled" ||
        !projection.variants.some((v) => v.available > 0 && v.price > 0))
    )
      continue;
    const variants: Variant[] = [];
    const changes: Change[] = [];
    const link = "/shopify-listings/diff?handle=" + encodeURIComponent(h);
    const excluded = isListingSyncDisabled(listing);
    const row: Listing = {
      id: "shopify:" + k,
      channel: "Shopify",
      key: h,
      title: listing?.title || store?.title || h,
      image:
        listing?.images?.[0]?.url ||
        store?.images?.[0]?.url ||
        items[0]?.image ||
        "",
      link,
      terms: [
        store?.productId,
        ...(store?.variants || []).map((v: any) => v.id),
        ...items.flatMap((i) => [i.id, i.janCode]),
      ]
        .filter(Boolean)
        .map(String),
      variants,
      changes,
      excluded,
      state: store?.status,
      shopify: projection || undefined,
    };
    rows.push(row);
    if (excluded) {
      row.link = "/listing-detail?handle=" + encodeURIComponent(h);
      row.state = "No Sync";
      continue;
    }
    const reported = store ? buildComparableRemoteListing(store) : null;
    if (!projection || !reported) {
      const field = store ? "match" : "create";
      changes.push({
        field,
        note: store
          ? listing
            ? "No linked inventory variants"
            : "Only on Shopify"
          : "No matching Shopify product",
        link: store ? link : "/listing-detail?handle=" + encodeURIComponent(h),
      });
      for (const v of reported?.variants || [])
        variants.push({
          sku: v.sku,
          jan: v.janCode,
          name: v.subtype,
          stock: v.inventoryQuantity,
          price: v.price,
        });
      for (const v of projection?.variants || [])
        variants.push({
          sku: v.sku,
          jan: v.janCode,
          name: v.subtype,
          target: v.available,
          wantedPrice: v.price,
        });
      continue;
    }
    const diff = diffComparableShopifyListingsDetailed(
      buildComparableAdminShopifySyncProjection(projection),
      reported,
    );
    const local = new Map(projection.variants.map((v) => [v.sku, v]));
    const observed = new Map(reported.variants.map((v) => [v.sku, v]));
    const mismatch =
      diff.variantDiffs.some(
        (d) => d.matchType !== "sku" || d.fields.includes("janCode"),
      ) ||
      local.size !== projection.variants.length ||
      observed.size !== reported.variants.length;
    for (const sku of new Set([...local.keys(), ...observed.keys()])) {
      const a = local.get(sku),
        b = observed.get(sku);
      variants.push({
        sku,
        jan: a?.janCode || b?.janCode || "",
        name: a?.subtype || b?.subtype || "",
        stock: b?.inventoryQuantity,
        target: a?.available,
        price: b?.price,
        wantedPrice: a?.price,
        image: a?.image,
        storeImage: b?.image,
        note: !a ? "Only on Shopify" : !b ? "No matching Shopify SKU" : "",
      });
    }
    if (mismatch)
      changes.push({
        field: "match",
        note: "Check the Shopify variant SKUs and barcodes before syncing.",
      });
    if (
      variants.some(
        (v) => v.stock != null && v.target != null && v.stock !== v.target,
      )
    ) {
      changes.push({
        field: "stock",
        action: mismatch ? undefined : label("stock"),
        note: mismatch ? "Match variants first" : "Inventory only",
      });
      row.risk =
        store.status === "active" &&
        variants.some((v) => v.target === 0 && Number(v.stock) > 0);
    }
    if (diff.variantDiffs.some((d) => d.fields.includes("price")))
      changes.push({
        field: "price",
        note: "Price requires a full Shopify listing update.",
      });
    if (
      diff.galleryImageDiffs.length ||
      diff.variantDiffs.some((d) => d.fields.includes("image"))
    )
      changes.push({
        field: "photos",
        note: "Compare gallery order and variant photos.",
      });
    if (diff.fieldDiffs.some((d) => d.key === "status"))
      changes.push({
        field: "visibility",
        note: store.status + " → " + projection.listing.status,
      });
    const other: string[] = diff.fieldDiffs
      .filter((d) => d.key !== "status")
      .map((d) => d.key);
    if (
      diff.variantDiffs.some((d) =>
        d.fields.some((f) => ["subtype", "weight"].includes(f)),
      )
    )
      other.push("variants");
    if (other.length)
      changes.push({
        field: "content",
        note: "Review listing changes · " + other.join(", "),
      });
  }
  return rows;
}

function sharedConflict(row: EtsyRow, field: "quantity" | "price") {
  const source = row.remote?.inventory;
  const groups = new Map<string, number>();
  for (const m of row.matches) {
    const product = source.products.find(
      (p: any) => String(p.product_id) === m.productId,
    );
    const key = JSON.stringify(
      (source[field + "_on_property"] || []).map(
        (id: number) =>
          product.property_values?.find((v: any) => v.property_id === id)
            ?.values || [],
      ),
    );
    const value = field === "quantity" ? m.wantedQuantity : m.wantedPrice;
    if (groups.has(key) && groups.get(key) !== value) return true;
    groups.set(key, value);
  }
  return false;
}
export function etsyRows(
  state: any,
  listings: EtsyListing[],
  mappings: Record<string, string>,
  canWrite: boolean,
): Listing[] {
  const index = byHandle(state);
  return etsyComparison(state, listings, mappings).map((etsy) => {
    const { remote, matches, key, handles } = etsy;
    const items = handles.flatMap((h) => index.get(h) || []);
    const changes: Change[] = [];
    const link = "/etsy-listings?q=" + encodeURIComponent(key);
    const excluded = matches.length > 0 && matches.every((m) => m.excluded);
    const off = remote && etsyZeroStockHeld(remote, matches);
    const problems = matches.filter((m) => m.error || m.excluded);
    const row: Listing = {
      id: "etsy:" + key,
      key,
      title: etsy.title,
      channel: "Etsy",
      image: remote?.images?.[0]?.url || items[0]?.image || "",
      state: off
        ? "Off sale · 0 available · Etsy saved " +
          matches.reduce((n, m) => n + m.quantity, 0)
        : remote?.state,
      variants: matches.map((m) => ({
        sku: m.sku || m.itemKey,
        jan: m.item?.janCode || "",
        name: m.label || m.item?.subtype || "",
        stock: off ? 0 : m.quantity,
        target: m.error || m.excluded ? undefined : m.wantedQuantity,
        price: m.price,
        wantedPrice: m.error || m.excluded ? undefined : m.wantedPrice,
        note: m.excluded
          ? "No Sync"
          : m.error || (!m.enabled ? "Disabled on Etsy" : ""),
      })),
      terms: [
        ...handles,
        ...items.flatMap((i) => [String(i.janCode || ""), i.id]),
      ],
      etsy,
      changes,
      link,
      excluded,
      risk:
        remote?.state === "active" &&
        matches.some(
          (m) =>
            !m.error &&
            !m.excluded &&
            m.enabled &&
            m.quantity > 0 &&
            m.wantedQuantity === 0,
        ),
    };
    if (!remote)
      row.variants = items.map((i) => ({
        sku: i.id,
        jan: i.janCode,
        name: i.subtype,
        target: i.qty - i.shipped,
        wantedPrice: i.price,
      }));
    if (excluded) {
      row.state = "No Sync";
      return row;
    }
    for (const issue of etsy.issues) {
      if (issue === "synced") continue;
      if (
        issue === "quantity" ||
        issue === "price" ||
        issue === "title" ||
        issue === "description"
      ) {
        const zero = issue === "quantity" && etsyQuantitySyncDeactivates(etsy);
        const field: Field = zero
          ? "deactivate"
          : issue === "quantity"
            ? "stock"
            : issue;
        const blocked =
          remote?.inventoryError ||
          (!canWrite
            ? "Connect Etsy with listing edit access"
            : problems.length
              ? "Resolve unmatched or excluded variations first"
              : issue === "price" && remote?.currency !== "EUR"
                ? "Only EUR prices can be synced"
                : (issue === "quantity" || issue === "price") &&
                    sharedConflict(etsy, issue)
                  ? "Etsy shares " +
                    issue +
                    " across variations. Adjust variation settings on Etsy."
                  : !etsySyncEntry(etsy, issue)
                    ? "Check the listing values"
                    : "");
        changes.push({
          field,
          action: blocked ? undefined : label(field),
          note:
            blocked ||
            (zero
              ? "Take off sale. Etsy may retain the saved quantity."
              : issue === "title" || issue === "description"
                ? String(remote?.[issue]) +
                  " → " +
                  (issue === "title" ? etsy.localTitle : etsy.localDescription)
                : "Changed variations only"),
        });
      } else {
        const field: Field =
          issue === "mapping"
            ? "match"
            : issue === "photos"
              ? "photos"
              : issue === "state"
                ? "visibility"
                : issue === "presence"
                  ? "create"
                  : "help";
        changes.push({
          field,
          note:
            remote?.inventoryError ||
            problems[0]?.error ||
            etsyIssueLabels[issue],
          link:
            issue === "photos" || issue === "state"
              ? "https://www.etsy.com/your/shops/me/listing-editor/edit/" + key
              : link,
        });
      }
    }
    return row;
  });
}
