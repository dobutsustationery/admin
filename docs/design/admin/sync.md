# Listing sync

[Admin design](README.md) · Proposed for review · Listing sync · `/listing-sync`

Open All channels to decide which store needs attention. Each row reports its own coverage, last complete check and next step. Recent results stay visible after the progress indicator stops.

![Listing sync — Open All channels to decide which store needs attention](images/sync.png)

## What I need to do

- I can see six Shopify and five Etsy stock differences while Amazon UK is out of date. Other Amazon stores expand individually. Unknown, incomplete, failed and up to date have distinct text.
- I can **Check all stores** to read listings, or choose a single store. It tells me what was checked, when and whether anything changed. A check never sends stock. Opening this screen never starts a store check on its own.
- I can find a listing by product, JAN, SKU or ASIN across statuses, including excluded or unchanged items. If an exact code widens the search beyond my filters, I can see that scope and return to my old view.
- Within a channel I can choose a category of differences, inspect one listing or select the eligible set. I see both the listing count and the affected variants. The group action states its scope. A row action always affects just that listing.
- I can see what is pending, current, unchecked or needs action. One product can have several issues. Hidden rows from a previous filter cannot silently join my selection. Unrelated jobs leave the page, focus and scroll position alone.

## Screen review

From Today follow the 11 differences and check the 6 + 5 breakdown. Open an unchecked store and return. Verify each tab opens directly, **Check** performs no write and a failed store leaves other results usable. Show the all-clear state only when all relevant stores have been checked.

[Shopify](shopify.md) · [Etsy](etsy.md) · [Amazon](amazon.md) · [Activity](activity.md)
