# Amazon UK source and EU offer issues

The Amazon listings screen audits participating UK and EU stores. UK remains
our source for ASIN creation, catalogue content, price and stock submissions.
An EU offer is inspected in its own marketplace, independently of UK health.
The dashboard includes Amazon-only seller SKUs that have no local mapping.

Amazon's Build International Listings can create eligible offers in connected
target stores from a source store. Our December 2 read-only review found the
same seller SKUs and ASINs buyable in the UK but suppressed in EU stores, with
EU creation dates later than their UK counterparts. This is consistent with
BIL. The account's actual source/target connection settings have not been
verified: inspect Inventory → Build International Listings in Seller Central.
We do not infer missing EU offers should be created, or overwrite Amazon's
international pricing rules.

## Operating the screen

- Refresh all stores discovers participating European marketplaces using
  `GET /sellers/v1/marketplaceParticipations`, then queues an independent
  paginated audit per store. These jobs continue when the browser closes.
- A daily background refresh keeps enforcement information current.
- Store coverage shows each store's last complete audit, current progress and
  errors. Unchecked, failed and partial coverage is not a clean result.
- Counts refer to listings. One local listing aggregates its variant SKUs and
  affected countries. Expand a row for exact codes, timestamps, suppression
  status and store-specific Seller Central links.
- Select an issue category, then filter by store, brand or product/JAN/SKU/ASIN.
  UK change categories retain individual and bulk source-listing sync controls.
- GPSR manufacturer, Responsible Person and warning/safety categories have
  checkboxes, per-listing selection and bulk submissions. The button states
  the number of actual seller offers and stores being updated.
- Register full manufacturer and Responsible Person contact details in Seller
  Central first. Submit the email or URL reference registered for that contact.
- Submit a public direct safety-document URL with its actual language. The
  operator must choose a document applicable to the selected products and
  destination stores. A safety attestation is available only with explicit
  confirmation that every selected product needs no warning/safety information.
- Generic GPSR, brand approval, EPR and other Amazon errors retain their exact
  response and link to the affected store's Account Health/compliance page.
- Submission acceptance is not compliance clearance. Issues stay present until
  Amazon's subsequent GET no longer reports them. Recheck listing queues a
  fresh read of its affected stores. Failed submissions remain visible.

## Requests, jobs and durable facts

`request_amazon_audit` retains its existing fields and accepts optional
`scope: "europe"`. A selected-SKU request can specify any supported European
marketplace. The server discovers participation for the all-store scope; it
never treats discovery failure as successful UK-only coverage. UK pricing
checks retain their existing behavior; EU audit pages do not enqueue hundreds
of repeated pricing checks or non-buyable-offer polling jobs.

`amazon_audit_jobs` holds independent seller/marketplace cursors and leases.
`amazonAudit/marketplaces` records the raw participation response. UK job facts
retain `amazonAudit/job`; EU jobs use `amazonAudit/marketplaceJob` so older open
tabs do not accidentally select an EU marketplace as their source. Raw changed
pages use the existing chunk/response events. Identical EU pages produce
`amazonAudit/unchanged` with seller, marketplace, SKUs, check time, fingerprint,
source response reference and API request ID instead of copying the raw bytes
again. `amazon_audit_pages` stores page fingerprints; targeted reads invalidate
that marketplace's baseline via `amazon_audit_versions`, preventing an old
page fingerprint from freshening different targeted-read data.

`request_amazon_compliance` records creator, sellerId, targets (SKU and
marketplaceId), kind, value, language and noWarningsConfirmed. Requests contain
at most 100 targets; the UI splits larger selections. Supported kinds:

- `manufacturer` → `gpsr_manufacturer_reference`.
- `responsible_person` → `dsa_responsible_party_address`.
- `safety_document` → `compliance_media` safety_information in the chosen
  language, with `gpsr_safety_attestation=false`.
- `safety_attestation` → `gpsr_safety_attestation=true`, explicitly confirmed.

`amazon_compliance_jobs` stores one durable job per request/SKU/marketplace.
The server reads the existing offer and its product type before PATCH. It does
not create a missing offer. Unrelated document types, languages and marketplace
values are preserved. Leases and idempotent enqueueing handle duplicate
triggers; retryable transport/API failures retry at bounded intervals.

`amazonAudit/compliance` records job identity, intent, revisions, timestamps,
status, failures, the pre-update API response, exact PATCH body and Amazon's
response/request ID. State stores these under optional `amazonAudit.compliance`.
Queue lifecycle events in `sync` drive Hedgehoggy. The accepted PATCH queues a
marketplace-specific audit readback. Rejected updates do not report success.

The audit slice retains the UK source scope. Marketplace issue projections run
only on the route after initial synchronization, never during replay. An older
tab's missed new EU fact types are recovered by a targeted type query when the
new dashboard opens. No schema-version change or forced full replay is needed.

## Validation

- Focused audit, compliance, marketplace projection and UK sync tests cover
  country isolation, unknown SKUs, warning categories, rejected updates,
  missing offers, document preservation, attestation confirmation, unchanged
  page fingerprints and invalidation after targeted reads.
- Browser tests cover UK source sync, missing product facts and a four-offer
  two-country GPSR example, selecting only its two German manufacturer updates.
- Production replay backup:
  `data-export/production-2026-12-02-review/replay-backup.json` (88,332 events).
  Baseline `96f5b8da081b82ae418861e64a4c7c374196b01f`; exploratory working tree.
  Run `.blastradius/runs/2026-12-02-european-amazon-audit` reported zero replay
  errors on both sides and zero full Redux state leaf differences. Inventory,
  listing labels, cost ledger and history were identical. Later new-event-only
  deduplication paths are covered by focused tests; no such events occur in
  this historical backup. Schema version remains 30.

## Amazon references

- [Build International Listings](https://sellercentral.amazon.com/help/hub/reference/external/G202121570?locale=en-us)
- [GPSR Listings Items attributes](https://developer-docs.amazon/sp-api/changelog/developers-can-use-attributes-in-their-programmatic-listings-submissions-to-comply-with-gpsr)
- [GPSR Account Health process](https://developer-docs.amazon/sp-api/changelog/sellers-can-prove-their-gpsr-compliance-on-their-account-health-page)

The December 2 live product-type definition for German SELF_STICK_NOTE was also
checked to verify the actual contact-reference, compliance-media and safety
attestation field shapes.

## View subscriptions (December 10, 2026)

Listing comparisons subscribe through `selectStore` and memoized selectors in
`listing-view-selectors.ts`, rather than the whole application store. Svelte's
normal object-valued derived-store notifications are insufficient: unchanged
references must be filtered before notifying subscribers.

UK comparisons depend on inventory items, listing maps, UK observations and
SKU readbacks, preparation facts and catalogue data. EU issues and coverage
have separate subscriptions. Queue updates, catalogue-page progress, response
chunks and compliance-job status do not rebuild unrelated product comparisons.
Shopify comparisons similarly select local listing inputs and the remote
listing map; catalogue progress is separate. Hedgehoggy selects queue state.
Amazon reducers preserve unchanged map references to support these selectors.

Validation: 100 pairs of queue-history updates against production-derived data
caused zero UK, EU or Shopify listing-input invalidations. Quantity changes and
completed Amazon observations still update the comparisons. Nine subscription
regression cases, the full unit suite (888 passed, one skipped), four browser
workflows and type/format checks passed.

Replay comparison used
`data-export/production-2026-12-10-ui-performance/replay-backup-dec7.json`
(110,265 production events through December 7), baseline
`b2b906f24bf0ac4b797eb6fb37cb23ee0d525a1f` and exploratory `working-tree`.
Artifacts: `.blastradius/runs/2026-12-10-view-subscriptions/metadata.json` and
`report.md`. Both sides had zero replay errors; the complete Redux state had
zero leaf differences. Inventory, listing labels, cost ledger and history
were unchanged. Schema version remains 30.
