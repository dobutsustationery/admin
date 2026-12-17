# One Redux store, separate event streams

**Implemented for local testing, December 17, 2026.** Production cutover is a separate decision. Without a configuration document the system continues to use `broadcast`. See the [current architecture](../../EVENT_SOURCING_ARCHITECTURE.md).

A browser needs inventory, orders, listings and user decisions at startup. It can wait to read channel observations until a screen needs them. `amazon_legacy` is the name of the **active** Amazon catalogue stream. It preserves today's integration. The design of a future replacement remains open.

## Ownership

The [routing table](../../functions/shared/event-routes.json) lists exact channel and diagnostic event types. Everything else goes to `business`. No new write goes to an inert collection. Counts below come from the December 17 production backup.

| Collection | Records | Client use |
| --- | ---: | --- |
| `business` | 37,041 | Startup and continuous updates. Includes all channels' orders, stock, costs, receipts, customs, listings, photo work, Amazon decisions, mappings, baselines and drafts. |
| `amazon_legacy` | 61,808 | Amazon screens and combined sync. Catalogue probes, listing submissions and results, audits, pricing, compliance and preparation jobs. |
| `shopify` | 687 | Shopify listing screens and combined sync. Catalogue refreshes and chunks. |
| `business_inert` | 18,592 | Historical business events verified to leave state unchanged when they occurred. |
| `shopify_inert` | 125 | Historical Shopify chunks with the same property. |
| `diagnostics` | 10,381 | Shopify API logs. Audit and investigation only. |
| **Total** | **128,634** | **71.2% fewer input documents on a cold business replay.** |

Etsy has no catalogue events in this backup. Its existing subscriptions stay in place. The `sync` listener still supplies Hedgehoggy. Queue state stays outside the snapshots. A customer order belongs to `business` even if a poller delivered it. All 103 Amazon order events remain active.

## How replay works

- One Redux store keeps the existing paths. [Channel reducers](../../src/lib/channel-state.ts) own `shopifyCatalog`, `amazonCatalog`, the operational fields of `amazonAudit`, and `amazonPreparation.jobs` and `.rows`. Business owns `amazonAudit.mappings`, `.imageBaselines` and the remaining preparation fields. Restoring Amazon while someone edits a price preserves the edit.
- Only business gates startup. The first visit to a [dependent route](../../src/lib/channel-loader.ts) catches up the required streams in workers. A combined sync view waits for both. Each loaded stream then listens for changes for the signed-in session. Unavailable data shows loading or an error and cannot produce proposed writes.
- Each active stream has a separate IndexedDB snapshot and confirmed cursor scoped to project and generation. A compatible old snapshot can seed all three at its original cursor after checking its ID and timestamp against the frozen log. The cursor is a fence even if its document belongs to a different stream. No schema bump.
- The [listener](../../src/lib/stream-listener.ts) reads in ascending timestamp seconds, nanoseconds and UTF-8 document ID order. It rereads the timestamp boundary and applies confirmed events after the saved tuple. New writes use server commit timestamps. [Audit](../../src/lib/stream-history.ts) reads the ordered union, including inert and diagnostic events. Historical business consumers include `business_inert`.

## Proof required before a switch

1. The [split check](../../scripts/split-check.ts) replays the full original history with a pinned reducer. An event may move to an inert stream only when its before and after states match, including object key order. Matching payloads are insufficient. One repeated Etsy reconciliation cleared an exception.
2. The same history under the working tree, isolated streams, worker restore, business-first replay and business-last replay must reproduce the applicable original state. The local rehearsal against `895abcf0` passed across all 21 keys. Always include the inert streams when evaluating historical reducer changes. Reclassify before accepting a change that makes an archived event consequential.
3. The [migration](../../scripts/event-streams.ts) copies Firestore wire fields and original IDs without dispatching actions. A merge of all six streams must recover every original ID, field, type and position. The copier rejects extra documents, conflicts, duplicates, changed inputs and missing records. Creation metadata and collection path are outside event identity. The raw-field digest verifies the stored copy independently of the JSON replay export.

## Rehearsal and eventual cutover

Use the Nix development shell. To repeat the offline comparison, run

```sh
bun scripts/blast-radius.ts split --base 895abcf0 --head working-tree \
  --backup data-export/production-2026-12-17/firestore-export.json
```

The private run directory under `.blastradius/runs/split-*/` contains the manifest, histogram and historical inert IDs. A new cutoff requires a fresh export and check. For the [browser rehearsal](../../scripts/test-event-streams.mjs), use dedicated local Firestore and Auth emulators for `demo-stream-split` on 127.0.0.1 ports 18887 and 19099 with this repository's rules. The test clears that demo Firestore project. Run these in separate shells.

```sh
VITE_FIREBASE_LOCAL_PROJECT_ID=demo-stream-split VITE_ENABLE_TEST_HOOKS=true \
VITE_EMULATOR_FIRESTORE_HOST=127.0.0.1 VITE_EMULATOR_FIRESTORE_PORT=18887 \
VITE_EMULATOR_AUTH_HOST=127.0.0.1 VITE_EMULATOR_AUTH_PORT=19099 \
node_modules/.bin/vite dev --mode emulator --host 127.0.0.1 --port 15175 --strictPort
```

```sh
node scripts/test-event-streams.mjs
```

**Operational sequence for a separately approved migration**

1. Deploy compatible rules, functions and clients in legacy mode. Keep the daily European audit paused. Drain old clients, jobs, triggers and Admin SDK writers. Preserve inbound orders for later reconciliation. Set `event_stream_config/current` to `mode: paused` and verify the writers are quiet. An invocation reads mode once before it starts work.
2. Run `bun scripts/event-streams.ts export-legacy PROJECT NEW_FILE` for the frozen log. Run the split check with that file and the deployed baseline commit. Review counts, new event types, errors and field comparisons.
3. Run `bun scripts/event-streams.ts copy PROJECT MANIFEST` followed by `verify PROJECT MANIFEST` using the same script. A retry copies only missing IDs. Keep the output digests. Run `export-split PROJECT NEW_FILE` and verify the merged replay. The JSON export is for analysis. The typed Firestore collections remain the authoritative backup for exact restoration.
4. Only after verification set the control document to `{mode: "split", version: 1, generation: "<unique generation>"}`. Reload tabs, resume writers, reconcile orders and verify each tail. Leave `broadcast` frozen. The tools never activate a layout.
5. To roll back after new writes, drain and pause again. Export the split history and verify its replay. Run `bun scripts/event-streams.ts restore-broadcast PROJECT VERIFIED_SPLIT_DIGEST`. Verify the restored export before selecting legacy mode. No external requests are replayed.
