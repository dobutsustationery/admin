# Etsy listings

[Admin design](README.md) · Proposed for review · Etsy Listings · `/listing-sync?channel=etsy`

Stock and deactivation have separate queues. A listing about to go off sale shows both the quantity Etsy will retain and the quantity buyers can purchase.

![Etsy listings — Stock and deactivation have separate queues](images/etsy.png)

## What I need to do

- I can inspect each Etsy variation against its inventory key and send eligible stock changes individually or as a counted batch. A variant with no match has an explanation and a **Match variant** action.
- When the whole notepad listing runs out, I can see why the proposed change is **Deactivate on Etsy**. After confirmation from Etsy, the result reads **Inactive · 0 for sale · 40 saved**. I can still open the store record.
- When only one color sells out I can tell what will happen to that color and to the remaining ones. When stock returns to an inactive listing I see a separate decision about returning it to sale.
- I can review price, title and description changes separately. If Etsy returns an inventory error I can see the failed listing, variant, original message and a specific correction. The other eight successes stay complete.

## Screen review

Check a zero-stock listing, a mixed-stock listing and an inactive item with a positive saved count. Verify that a stock command cannot silently reactivate it. Follow the one failed listing to matching, return and retry only that item. Refresh the page and check both saved and sellable amounts.

[All channels](sync.md) · [Inventory](inventory.md) · [Activity](activity.md)
