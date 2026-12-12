import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { UK_MARKETPLACE as uk } from "../amazon-audit";
import { batchAmazonSync } from "../amazon-sync-plan";
import { etsySyncEntry } from "../etsy-listings";
import { buildShopifySyncRequestEvent } from "../shopify-listing-projection";
import {
  SHOPIFY_REQUEST_COLLECTION,
  SHOPIFY_CATALOG_SYNC_REQUEST_COLLECTION,
} from "../sync-events";
import type { Listing, Field, Channel } from "./model";

export interface Receipt {
  id: string;
  field: Field;
  at: number;
}
export function shopifyStock(
  row: Listing,
  uid: string,
  requestId: string,
  timestamp: unknown,
) {
  const changed = new Set(
    row.variants
      .filter(
        (v) => v.stock != null && v.target != null && v.stock !== v.target,
      )
      .map((v) => v.sku),
  );
  if (!row.shopify || !changed.size) throw Error("Check Shopify stock again.");
  const projection = {
    ...row.shopify,
    variants: row.shopify.variants.filter((v) => changed.has(v.sku)),
  };
  return buildShopifySyncRequestEvent({
    projection,
    requestId,
    uid,
    source: "listing-sync",
    nowMs: Date.now(),
    serverTimestamp: timestamp,
    syncMode: "inventory",
  });
}

// One commit, including Etsy queue events. A rejected batch queues no stores.
export async function submit(
  db: Firestore,
  uid: string,
  sellerId: string,
  operation:
    | { rows: Listing[]; field: Field }
    | { check: Channel[]; market?: string; row?: Listing },
) {
  const batch = writeBatch(db);
  const at = Date.now();
  const receipts: Record<string, Receipt> = {};
  let n = 0,
    bytes = 0;
  const enqueue = (name: string, request: any, rows: Listing[] = []) => {
    const ref = doc(collection(db, name));
    const data = {
      ...(typeof request === "function" ? request(ref.id) : request),
      creator: uid,
      createdAt: serverTimestamp(),
    };
    const size = new TextEncoder().encode(JSON.stringify(data)).length;
    bytes += size;
    if (++n > 400 || bytes > 8000000 || size > 950000)
      throw Error("Select fewer listings for one sync.");
    batch.set(ref, data);
    if (name === "request_etsy_listings") {
      batch.set(doc(db, "sync", "etsy-listings-" + ref.id + "-requested"), {
        eventType: "etsy/sync_requested",
        requestId: ref.id,
        creator: uid,
        createdAtMs: at,
        timestamp: serverTimestamp(),
        payload: { mode: data.mode, field: data.field || "" },
      });
      n++;
    }
    if ("field" in operation)
      for (const row of rows)
        receipts[row.id] = { id: ref.id, field: operation.field, at };
  };
  if ("check" in operation) {
    const { check, market, row } = operation;
    if (check.includes("Shopify"))
      enqueue(SHOPIFY_CATALOG_SYNC_REQUEST_COLLECTION, {
        eventType: "shopify/catalog_sync_requested",
        requestedBy: uid,
        source: "listing-sync",
        forceFull: true,
        sinceUpdatedAtMs: 0,
        createdAtMs: at,
        timestamp: serverTimestamp(),
      });
    if (check.includes("Etsy"))
      enqueue("request_etsy_listings", { mode: "refresh" });
    if (check.includes("Amazon")) {
      if (row) {
        for (const marketplaceId of new Set(
          row.variants.map((v) => v.market || uk),
        )) {
          const skus = [
            ...new Set(
              row.variants
                .filter((v) => v.market === marketplaceId)
                .map((v) => v.sku)
                .filter(Boolean),
            ),
          ];
          for (let i = 0; i < skus.length; i += 100)
            enqueue("request_amazon_audit", {
              marketplaceId,
              mode: "selected",
              skus: skus.slice(i, i + 100),
            });
        }
      } else
        enqueue("request_amazon_audit", {
          marketplaceId: market || uk,
          ...(!market ? { scope: "europe" } : {}),
          mode: "catalogue",
          skus: [],
        });
    }
  } else {
    const { rows, field } = operation;
    const issue = field === "stock" ? "quantity" : field;
    const etsy = rows.filter((r) => r.channel === "Etsy");
    const amazon = rows.filter((r) => r.channel === "Amazon");
    for (const row of rows) {
      if (
        row.excluded ||
        !row.changes.some((c) => c.field === field && c.action)
      )
        throw Error("The selection has changed. Review it again.");
      if (row.channel === "Shopify" && field === "stock")
        enqueue(
          SHOPIFY_REQUEST_COLLECTION,
          (id: string) => shopifyStock(row, uid, id, serverTimestamp()),
          [row],
        );
    }
    for (let i = 0; i < etsy.length; i += 100) {
      const part = etsy.slice(i, i + 100);
      const f = field === "deactivate" ? "quantity" : issue;
      const entries = part.map((r) => {
        const entry = etsySyncEntry(r.etsy!, f);
        if (!entry) throw Error("Check Etsy again for " + r.title);
        return f === "quantity"
          ? { ...entry, deactivate: field === "deactivate" }
          : entry;
      });
      enqueue(
        "request_etsy_listings",
        { mode: "sync", field: f, entries },
        part,
      );
    }
    if (amazon.length) {
      if (!sellerId || !(issue === "quantity" || issue === "price"))
        throw Error("Check Amazon UK offers again.");
      for (const entries of batchAmazonSync(
        amazon.map((r) => r.amazon!),
        issue,
      )) {
        if (entries.some((e) => e.method !== "PATCH" || e.syncIssue !== issue))
          throw Error("This action requires a full listing review.");
        const part = amazon.filter((r) =>
          r.amazon!.entries[issue]!.some((e) => entries.includes(e)),
        );
        enqueue(
          "request_amazon_prepare",
          {
            sellerId,
            marketplaceId: uk,
            mode: "sync",
            stockConfirmed: true,
            entries,
          },
          part,
        );
      }
    }
    if (Object.keys(receipts).length !== rows.length)
      throw Error("Review the changed listings before syncing.");
  }
  if (!n) throw Error("Nothing to queue.");
  await batch.commit();
  return receipts;
}
