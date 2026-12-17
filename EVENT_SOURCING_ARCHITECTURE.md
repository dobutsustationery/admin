# Event sourcing architecture

The [event stream split](docs/design/BROADCAST_SPLIT_DESIGN.md) is available for local testing. The default layout still uses `broadcast` until a separate cutover.

**`broadcast` records user decisions and the facts needed to reconstruct inventory.** A customer placing an order on Shopify changes our stock just as an operator receiving goods does. Both belong in the history, even when a background poller delivers the order. Each client applies that history in order and can replay it after a bug fix.

Record the decision and its inputs once. The [reducers](src/lib/root-reducer.ts) derive the consequences for every affected item. For orders, preserve each meaningful revision, including cancellations and refunds that affect stock. Repeated reads of an unchanged order, bulk processing steps and API diagnostics belong outside the log.

## Normal startup and recovery

**Normally the browser already has a snapshot.** It restores state from [IndexedDB](src/lib/action-cache.ts), [fetches](src/lib/redux-firestore.ts) only the actions after the saved timestamp and document ID, then listens for new ones. Catch-up work should scale with business activity since the last snapshot.

**Full replay is the recovery mechanism.** A new browser or one without a usable snapshot rebuilds state from the beginning of `broadcast` and saves a fresh snapshot. Replay runs the reducers without repeating external writes. The snapshot is disposable. The history must remain sufficient to rebuild the state it represents. [Change the schema version only when correctness requires a full replay](AGENTS.md).

## Where the collections have drifted

| Intended role | What happens today |
| --- | --- |
| `broadcast` records decisions and inventory facts | Earlier pollers repeatedly recorded unchanged orders. The [current Shopify and Etsy pollers](functions/index.js) use [order and revision IDs](functions/shared/reconcile-broadcast-id.cjs) to suppress repeats. Older copies remain in the history. |
| `request_*` and job collections carry work to the server. `sync` feeds Hedgehoggy and records diagnostics. | [Shopify](functions/shared/shopify-sync-worker.cjs) also writes API calls to `broadcast` as `shopify_api_log`. [Amazon](functions/shared/amazon-audit-worker.cjs) broadcasts job progress despite having `amazon_audit_jobs`. |
| Marketplace collections hold what each store last reported | [Etsy](src/lib/listing-sync/feeds.ts) reads `etsy_listing_catalog` directly. Amazon and Shopify rebuild catalogue views from `amazonAudit/*` and `shopifyCatalog/*` broadcasts, so old response fragments and observations remain in every replay. |

## Why growth matters

From November 23 to December 12, 2026, Amazon audits accounted for **43,885 of 45,146 new broadcasts (97.2%)**. Even a client with a valid snapshot must process every audit since its last visit. Full recovery pays for all past audits. In one offline test, the reducers alone took 150 seconds to replay 110,265 actions from the December 7 backup.

The daily European audit was paused in production on December 12. That slows growth while leaving the existing history and [scheduled function](functions/index.js) in place.
