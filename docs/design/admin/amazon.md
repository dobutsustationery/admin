# Amazon listings

[Admin design](README.md) · Proposed for review · Amazon Listings · `/listing-sync?channel=amazon`

Store and brand come first. The next line explains any store-wide limit. The expanded product keeps the last observation, local stock, job outcome and next available action together.

![Amazon listings — Store and brand come first](images/amazon.png)

## What I need to do

- I can see why the Pilot pen still has no usable stock action. Under today’s rule a UK catalog check older than 24 hours, incomplete or failed blocks stock sync. A recent check of one listing does not refresh that catalog.
- I can distinguish **Check this listing** from **Check UK catalog** before I click. If a full check is necessary, the button says so. The result names the scope, time and outcome. **Listing checked · No stock sent** stays visible.
- After a complete check I can see whether the difference remains. I can send 3 → 2 for one eligible UK offer or select several for stock only. If Amazon already reports 2, I see **Up to date**. If Amazon has no quantity, I see **Unknown** with a reason.
- I can filter by store, brand and issue. I can inspect price, images, missing product facts, variant structure, offers and visibility separately. Empty issue groups stay out of the way. I can distinguish an existing offer, a purchasable offer and featured placement when the evidence is available.
- I can expand a European compliance issue to see the affected countries, SKU, known ASIN, Amazon’s wording and the next step for each store. Where a direct correction is unavailable I can open the relevant Seller Central context. I can see which stores have yet to be checked.

## Screen review

Walk through stale UK coverage, a successful single-item check, a running full check, failure, then current coverage with and without a difference. Assert the status, reason, enabled action and market each time. No check should cause a later write. A UK success alone cannot turn an unchecked EU store green.

[Offers and new listings](offers.md) · [Category and price defaults](mapping.md) · [Activity](activity.md)
