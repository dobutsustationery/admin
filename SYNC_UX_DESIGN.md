# Listing sync for Shopify, Etsy and Amazon

**11 December 2026 · First implementation on the Listing sync branch**

The design below describes the intended workflow. The first PR implements the shared inbox, scoped store checks, search across statuses, grouped differences, variant details, selection and server queues. Stock sync works across Shopify, Etsy and Amazon UK. Etsy also supports title, description, EUR price and explicit deactivation. UK offer prices use their own Amazon patch. The workspace shows European issues and links to the existing channel tools for publication, offer matching, compliance, image updates and other edits.

This first version uses a 24-hour freshness window and explicit store checks. Opening the page queues nothing. Request references for writes made here are saved per user in this browser. Shopify needs a fresh catalogue read after a stock write. Etsy and Amazon use the existing workers’ readbacks. Continue to use Activity and channel tools for detailed history.

Follow-up work includes automatic stock propagation, scheduled checks of stale data, durable cross-device receipts and verification, combined edits and inline publication and compliance forms. No cache reset or schema change is required for this screen.

After an Etsy sale, I want to know whether the last yellow refill can still be bought on Shopify or Amazon. I should be able to look up its JAN, see the available stock in each store, and fix the outstanding differences from there. If the work is already underway, show me when the system will check again. If Amazon refused it, tell me why and give me the next useful action.

## 1. One place to start

Use **Listing sync** as the single destination. Open it on **All channels → Needs action**. Keep Shopify, Etsy and Amazon as tabs and make today's three links open the corresponding tab. Keep the existing app navigation around this workspace. The simplified top bar in the drawings only shows context.

![All channels with stock and price differences, plus two Amazon issues requiring input](docs/design/sync-ux/01-inbox.png)

**Read this screen from top to bottom.** Which stores have we checked? What can I fix together? Which listings need me? The examples use illustrative counts and thumbnails. They are independent snapshots, not live reports.

| What I want to do | Shortest path |
| --- | --- |
| Correct all ready stock differences | Read the destination counts under **Stock** and click **Sync stock for 5 listings** once. |
| Fix just one | Click **Sync stock** on its row. No need to select it or open a review page. |
| Find out what happened to a JAN | Paste it into search. See every matching variant, store, latest outcome and next action, including completed work. |
| Fix an incomplete listing | Click **Enter dimensions**, **Match variant** or the other named action. Complete the missing information in place. |
| Leave during a run | Come back via **In progress**, **Activity** or the same search. The server continues the work. |

**My review of the overview.** Keep the compact groups, visible single-row buttons and plain reasons. The arrow needs a heading, **Store now → After sync**. The bulk button is too easy to misread when three rows are collapsed. Immediately beside it show **Shopify 3 · Etsy 2 · Amazon 0**, with **Show all 5**. With partial coverage, replace the reassuring global timestamp with a specific line such as **Shopify and Etsy checked 4 min ago · Amazon Germany check failed · Check Germany**. Put an actionable failure above routine differences when it leaves an item for sale with no stock.

### The rules behind the counts

- Count one listing per channel, with its variants underneath. A Shopify product and an Etsy listing count as two listings even if they sell the same item. An Amazon family has one row, with affected SKUs and countries inside. A listing that exists only in the store still gets a row. Never group unrelated listings by title or shared JAN.
- Count distinct listings in each status or field filter. A listing with both stock and price changes appears once in each relevant group and once in the overall count. Show its other differences as links on the row. Search merges the groups into one result per listing. Never sum overlapping group counts as a total.
- Each group and its full list use the same scope. **Stock · 5 ready · 1 needs matching** means the button can update five listings. **Show all 6** includes the blocked one with its repair action. Independent price or image issues cannot hide an eligible stock update. Within a group show any overselling risk first.
- A listing may have one change in progress and another requiring action. Show both on the row. **Up to date** requires all managed changes to be verified and the relevant stores checked. **Unchecked** includes stale, missing or failed reads. Coverage separately counts stores, including stores where we cannot yet count the listings. Hide empty issue groups. Always keep search and the four status views available.
- Search matches title, JAN, variant SKU, listing ID, handle and ASIN. An exact code search spans all statuses and channels, shows which filters were broadened, and focuses the matching variant. Never auto-select a match for writing. A shared JAN can return several colours. Clearing search or going Back restores filters, expanded rows and scroll position.
- Channel tabs constrain every write. Amazon adds store and brand filters at the top. **Check now** reads the displayed stores. **Recheck** reads the displayed item. Neither publishes. Use the latest stored observations immediately and refresh stale data in the background. Show last successful check per store, check failures and next check time when known. Never show an all-clear based on an incomplete scan.

## 2. Make the button say what will change

![Etsy stock comparison showing a two-listing selection, a yellow refill change and a blocked variant](docs/design/sync-ux/02-stock.png)

The comparison is the review. **Etsy now** is what the shop reports. **Inventory** is what we intend to make available. Yellow goes from 5 to 4. Blue stays at 7. A total of 12 → 11 is a summary only. The system writes the changed variant, even when two variants' differences cancel out in the total.

| Control | Exact scope |
| --- | --- |
| **Sync stock** on a row | Only the differing eligible quantities in this listing, even if other rows are selected. No photos, prices, publishing or product creation. |
| **Sync stock for 5 listings** | All eligible stock differences matching the current filters, including collapsed rows and later pages. Show destination counts and exclusions before the click. |
| **Sync stock for 2 selected listings** | Explicit selection replaces the group scope. Never add rows when new differences arrive. Show **Clear selection**. |
| **Sync 3 changes** on a listing detail | Optional way to fix stock, price and title together. Name the included fields and any remaining blockers directly above it. Available only when those changes can be made together. |
| **Create 3 listings** or **Add 4 offers** | A separate, deliberate publication action, scoped to one channel. Show store, product, variants, prices, quantities and intended on-sale status inline. |

The header checkbox selects eligible rows on this page. Offer **Select all 54 matching listings** explicitly when paginated. A filter, store or category change clears the selection. During live updates keep selected identities stable, show anything that became ineligible, and let the user see the remaining count. Freeze the displayed targets at click time. Split large runs on the server, preserving families and presenting one result.

If an operation would also change other fields, name them and offer **Sync listing** with the complete difference list. Do not put that operation behind a field-only button. Never replace a failed update with a create. A failed price update need not stop an independent stock correction.

### When the system can do the work itself

**Proposed default after a channel is connected for stock sync** — automatically propagate confirmed inventory changes to its linked, managed offers. Make this a single choice per channel in settings, initially off for existing stores until enabled. Then an imported order, receipt or correction needs no visit to this screen. The stock group is for catching up, fixing drift and handling exceptions. Keep other publishing actions operator-initiated. This automation is a proposed change to current behaviour.

For example, if an Etsy order takes Yellow from 5 to 4, use the inventory system's new available quantity of 4. Check Etsy's own deduction, then send 4 only to linked destinations that still differ. Never subtract again. Combine rapid changes to the same variant and verify the latest value. When a store reports a newer sale that inventory may not yet include, reconcile orders before raising stock. If that cannot be established, show **Check recent orders** and the competing values. Never infer available stock from a failed read.

No extra approval for a routine sync, automatic recheck, saved price rule, technical validation, or a repeat of a verified match. Ask for a decision only where information or intent is missing. A button such as **Match and add offer** or **Deactivate on Etsy** is itself the decision. Offer **Save only** for unfinished work. Never submit a compliance declaration on someone's behalf without their explicit attestation.

**My review of the stock screen.** The first drawing gave the blocked row a checkbox. The revised one removes it and correctly selects both eligible rows. Keep the side-by-side numbers and **No change**. Add an explicit expand control and **1 of 2 variants changing** to the refill row. The product names and photos alone cannot distinguish similar packs. Put the JAN or SKU beside each variant. Maintain keyboard access to detail and image previews.

## 3. Use the same workflow, respect each store

Three existing behaviours make a shared **Sync** label misleading. Shopify has a dedicated inventory operation, but several other categories invoke a full listing update. Etsy has an extra review step and can retain a quantity on an inactive listing. Amazon combines supported changes even from some individual issue views, and a new offer can require leaving the match screen to publish. The proposed labels below are promises the underlying operations must be able to keep.

| Situation | Shopify | Etsy | Amazon |
| --- | --- | --- | --- |
| Stock | Update matched inventory items only. A missing product or changed SKU opens **Find product** or **Match variant**. | Preserve the complete variation structure and unrelated values. Show shared quantity constraints on the affected variations. Handle all-zero stock separately below. | Update linked UK seller offers only. Show submitted and sellable quantities separately while they differ. |
| Price | Show store currency and the exact proposed variant prices. Use the full-listing action if a narrower write is unavailable. | Only supported EUR changes. Explain currency or shared-price conflicts inline. | Show the EUR basis, saved GBP rate (initially 1.0) and any override. An override wins. Keep the calculated amount visible when the override is blank. |
| Photos and text | Compare galleries in order and show variant assignments. Put **Store now** and **After sync** thumbnails together with hover, focus and tap enlargement. | Update title or description independently for a single known source. For mixed listings, photos or unsupported edits, open the exact Etsy listing. | Compare owned product content. Use submitted image identity and actual image errors to avoid flagging changed CDN links. Supplier offers leave catalogue content alone. |
| Missing or extra listing | **Create on Shopify** for a confirmed absence with a local source. **Only on Shopify** offers **Link listing** or **Open Shopify**. A failed lookup never implies absence. | **Match existing listing** or **Open Etsy** for manual creation. Distinguish inactive from missing. | Separate **Create on Amazon UK**, **Add offer**, **Link seller SKU** and **Creation blocked**. No automatic creation in other countries. |
| Visibility | Show the intended draft, active or archived state. Use a named action if it changes. | Show whether customers can buy it and whether Etsy retained a saved quantity. | Show whether an offer is buyable by store. A buyable offer that is not featured is a separate advisory. |

**Etsy at zero.** If every offering would be zero, show **Deactivate on Etsy** as a separate action outside quantity-only batches. Explain before the click that Etsy may retain the saved number. After verification show **Off sale · 0 available · Etsy saved 40**. This satisfies the out-of-stock goal. If automatic stock is enabled, include a clear choice for this behaviour in Etsy settings. Until authorised, flag this case urgently. After restocking, update the saved quantity and show **Activate in Etsy** while it remains inactive.

**Identity and exclusions.** Use saved links and unambiguous SKU mappings. A missing SKU, a changed colour or a shared barcode with several plausible variants opens the exact comparison that needs a decision. Remember the answer at variant level. Never guess a title for an Etsy listing spanning multiple local products. Keep intentional **No Sync** exclusions searchable with a reason and a link to settings. They do not authorise deactivation or deletion.

## 4. Amazon should explain what happened

### Creation failed, even though Amazon accepted the request

![Amifa paper with the conflicting product types, undisclosed ASIN and support actions](docs/design/sync-ux/03-conflict.png)

Search **4542804119787**. Show **Creation blocked** immediately. In the 10 December investigation, four full submissions used the real barcode and SHEET_PAPER. Amazon reported TOYS_AND_GAMES (101067) and no catalogue offer (13013), returned no ASIN, and a UK barcode search found no match. A missing ASIN alone cannot establish that a new product should be created. The existing [creation branch](src/lib/amazon-sync-plan.ts#L640) can offer the same submission again before surfacing those errors.

**Decision order for each SKU and store**

1. Show any current, specific rejection or suppression and its remedy. A newer submission awaiting a result shows the old error as history. A successful request receipt or finished polling job cannot override a later rejection.
2. If the current attempt is still being checked, show what was sent, the last check and the next check. A failed or incomplete lookup gets **Recheck**. Neither condition warrants another creation.
3. If a linked ASIN exists, show its link, SKU, buyability and what differs. Use **Add offer** only for an identified product without our offer. Reject a conflicting or uncertain identity before publishing.
4. If a successful search found no match, the item has no unresolved creation errors and we manage the brand's catalogue, propose **Create on Amazon UK**. When a prior conflict clears, reassess the evidence before offering a fresh attempt.

**Copy support details** prepares the product name, store, seller, SKU, JAN, ASIN or explicit absence, submitted values, response codes, dates, submission IDs and the specific question for Amazon. **Open Seller Central** takes the operator to the affected marketplace. **Recheck** looks for a change. No support case is sent automatically. If support identifies a product, **Check ASIN** lets the operator compare it before linking. A justified product-type exception belongs to that item, without changing every paper product.

**My review of the conflict screen.** Keep the explicit unknown ASIN and the absence of a retry button. Add the last check time, latest attempt date and error 101067 beside the explanation. Keep 13013 and the request history expandable. The generated packaging is illustrative. The real screen must use the listing photo.

### Adding an offer to someone else's catalogue product

![One Amazon UK candidate compared with the exact local yellow refill, price and pack size](docs/design/sync-ux/05-offer.png)

Search automatically for eligible Uni, Pilot and Zebra variants. A search in progress, a failed search and a completed search with no matches are different results. One sibling with no match must never hold up another sibling's independent offer.

| Lookup result | What the operator sees and does |
| --- | --- |
| Known, verified match | **Add offer** with the calculated price, available units, fulfilment and linked ASIN. Include it in **Add N offers**. Reuse the decision while the product identity holds. |
| One new candidate | Compare brand, identifier, model, colour, pack size and photos. **Match and add offer** records the decision and starts publication. For a group, compare rows inline and use **Match and add N selected offers** once. |
| Several candidates | **Choose ASIN** opens the alternatives side by side. Highlight material differences. Allow **None match** and direct ASIN lookup. |
| No match for a supplier product | **No matching ASIN found** with **Check ASIN** and **Search again**. Keep separate from products we are authorised to create. |
| Amazon refuses the offer | Show the actual reason and store. For Pilot JAN **4902505664847**, the observed UK result was **Brand approval required · 18299** on ASIN **B0CP24KW7S**. Show **16 sent at £22.95 · No active offer** and **View approval**. Avoid implying all Pilot offers are blocked. |

**My review of the offer screen.** The single decision is clear. The example ASIN is fictional and the two generated photos look nearly identical. Real comparisons must show each source independently, mark absent evidence as **Unknown**, and surface the barcode on both sides. **Different product** dismisses that candidate for this variant and reveals alternatives. **Decide later** leaves the unresolved item findable.

### Creating Amifa products and managing EU stores

- Derive the UK product type from the saved category mapping, calculate prices, populate known facts and build the family automatically. For a shared JAN use the applicable approved exemption path. Show a parent with its children, colours, prices, quantities and images. **Create 1 listing · 3 variants** enqueues the family in dependency order. Record a partial result by child and reuse an existing parent on recovery.
- If a product fact is missing, ask for exactly that value and unit. **Save and create** continues the original task. Offer **Apply to these 3 variants** only where they share that fact. Show a missing category as **Choose product type**, with suggested mapping and affected listing count. A single-item exception and a shared rule have different scopes.
- An Amazon row can simultaneously show **UK buyable · Germany and France suppressed**. Open the affected offers directly. Group GPSR by what is missing, reuse registered contacts and applicable documents, and show the exact products, countries and languages covered. For example, **Submit manufacturer for 8 offers in 2 stores**. Keep checking until those stores clear the issue. External actions such as registration or brand approval link to the right store with the identifiers ready to copy.
- UK is the source for our catalogue writes. EU coverage comes from observed participating stores. Do not assume automatic EU offer propagation or treat a missing EU offer as an instruction to create it. Never overwrite international pricing rules through a UK bulk action.

## 5. Show the result until it is resolved

![Shopify stock activity with three verified listings, one waiting for verification and one changed SKU](docs/design/sync-ux/04-results.png)

Clicking a write button replaces it in place with **Queuing…**. Once the server acknowledges the request, show **Queued · View activity**. Keep the current screen and scroll position. If the request never reaches the server, keep the changes visible with **Couldn’t queue · Try again**. Never leave someone wondering whether a click did anything.

Hedgehoggy shows what is happening across the app. For example, **Checking Amazon Germany · scheduled refresh** or **Updating Shopify stock · 3 of 5 verified**. Clicking opens that run. Include who or what started it, start time, last progress and affected stores. A periodic check and a write must look different. Navigating away, another tab, or reloading must neither cancel nor repeat the work.

| State shown on the listing | Meaning | Next action |
| --- | --- | --- |
| **Queued** or **Sending** | The server owns the request. | None. The same change cannot be queued again while pending. |
| **Sent · Checking** | The channel received the request. Show the requested value and latest observed value. | Recheck automatically. Show the next check time or a specific delay reason. |
| **Verified** | A fresh channel response confirms the intended result for that target. | Move it out of outstanding work. Leave a searchable receipt in Activity. |
| **Needs action** | A known rejection, bad match or conflicting value prevents the change. | Show the exact repair, such as **Match Yellow** or **Enter width in cm**. |
| **Couldn’t verify** | The write may have succeeded, but a read failed or the checking window expired. | **Recheck** before considering another write. Keep the last known state and attempt visible. |

For a new Amazon offer, verification includes a linked ASIN and the expected sale state. For a stock update it means the intended quantity is confirmed. A separate suppression stays visible even if the quantity was accepted. For an Etsy deactivation, verify that the listing is off sale. A completed job alone never earns a green result.

**Mixed results.** The five-listing run above has three verified listings, one still checking and one that needs a mapping. Keep successful rows collapsed and the problem first. A family with a failed child counts once under **Needs action** and shows its child outcomes, including any still pending. Resolve or retry only the affected targets. The batch totals always add up. Keep the results available after the progress meter disappears.

**Useful errors.** Replace “Review the refreshed listing” with **Pink changed on Etsy from 7 to 5 while we were working. Inventory says 4.** Show **Check orders** if the change may be a sale. Otherwise show **Set Pink to 4** once the current numbers are known. A temporary rate limit displays the next automatic attempt. A permanent rejection stops identical submissions. A timeout after sending triggers a read first. Preserve full channel responses, request IDs and timestamps under **Details**.

**My review of the results screen.** Keep the failed item first and the direct repair action. The full-width coloured bar can look finished even while a check is outstanding. Lead with **3 of 5 verified** and the remaining counts in text. Add the next check time to the pending row and show **Yellow · 5 → 4** beside the changed SKU. Colour and animation should never carry the only explanation.

## 6. What to review before implementation

The main design choices are a shared **All channels** starting point, one-click field-specific writes across the displayed destinations, optional automatic stock updates per channel, and a single decision for a new offer match. A channel-specific tab remains the fastest way to constrain a batch to one shop. Publishing, deactivation and compliance have their own named actions.

Use these walkthroughs to judge the design with a real operator.

| Starting point | Passing result |
| --- | --- |
| An Etsy order for the last yellow refill | Find the JAN once. See the deduction, which stores still sell it, and whether automatic corrections are pending. No quantity update touches an image. |
| A Shopify product has both stock and image differences | **Sync stock** leaves the image difference visible. **Sync 2 changes** explains both edits. A missing product during update never creates a duplicate. |
| Two Etsy listings are ready and a third is ambiguous | Sync the two in one click. The third has a named match action. No other variations change. |
| One Pilot colour has a good match and two have none | Compare and publish that one offer without dealing with its siblings or finding a second screen. |
| The paper JAN has four accepted submissions and no ASIN | Search finds the conflict, both product types and support details. The identical creation is absent from every batch. |
| UK is healthy, France has a GPSR issue and Germany's audit failed | See three distinct outcomes. Submit only applicable French information and retry the German read. |
| A run finishes while the browser is closed | Reopen the same listing or run. See verified results, unresolved work and any later changes. No duplicate submission. |

**Implementation boundary.** This document proposes behaviour. Automatic cross-channel stock propagation, consistent per-field writes and shared verification are not available uniformly today. The existing [Shopify page](src/routes/shopify-listings/+page.svelte), [Etsy worker](functions/shared/etsy-listing-sync.cjs), [Amazon sync actions](src/lib/components/AmazonSyncIssues.svelte) and [European store audit](docs/ops/amazon-european-sync.md) establish the starting point. Keep server work independent of the open page. Progress updates should update the meter and affected rows only. No full catalogue calculation during replay or for a progress tick. This design requires no cache reset or schema version change.

The five images were generated with the built-in image generator and reviewed against the flows above. The written behaviour and review notes take precedence over illustrative artwork. [Image prompts and revisions](docs/design/sync-ux/prompts.md)
