# Shopify listings

[Admin design](README.md) · Proposed for review · Shopify Listings · `/listing-sync?channel=shopify`

The active issue sits above a list of products. Compare the store’s current quantity with the proposed Shopify value. Selection, quantity change and the reason a row cannot sync are visible together.

![Shopify listings — The active issue sits above a list of products](images/shopify.png)

## What I need to do

- I can open Stock and select two eligible products, including one dropping to zero. **Sync stock (2 selected)** sends only the changed, matched quantities. A row’s **Sync stock** sends that row alone even with other boxes checked.
- I can see which location and SKU are involved, and distinguish a missing match from zero stock. I can resolve a mismatch before including it. If the selection becomes stale I see exactly which line changed.
- I can open Images to compare current and proposed gallery positions and variant thumbnails, inspect dimensions at full size and see a clear missing-image state. I can inspect changed copy, price, status and variants in product details.
- I can distinguish **Only in Shopify**, **Missing on Shopify** and a failed update. A failed update leaves the product link, error and retry on screen. Creating a product always has its own explicit action.
- I can review the complete set of changes before a full listing update. If that operation also changes images, the preview names them.

## Screen review

Check one row and two selected rows separately. Verify that stock sent to Shopify changes no price or image. A missing target or server error must never create a product. Compare product photo, variant photo and remote-only cases. Preserve a partial result after reload.

[All channels](sync.md) · [Product editor](product.md) · [Activity](activity.md)
