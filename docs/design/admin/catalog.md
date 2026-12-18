# Product catalog

[Admin design](README.md) · Proposed for review · Product Catalog · `/shopify-products`

One row per product keeps the title, handle, category, variant count, selling price and catalog status together. A selection opens a bottom bar with the exact number of products affected.

![Product catalog — One row per product keeps the title, handle, category, variant count, selling price and catalog status together](images/catalog.png)

## What I need to do

- I can filter by title, handle or status, sort and adjust columns, and open an individual product. On return I keep the filter and position.
- I can edit a field inline or select two products and change just their category. I can tell when a price applies to several variants with different existing values. Selling prices use euros and cost has its own label.
- I can see when a local edit is saved, failed or changed by someone else. I can inspect differences in each store after saving. **Active** here describes the local catalog entry. Store availability belongs to Listing sync.
- I can export a product CSV and see which products it includes. Inventory CSV is a separate action in Inventory.

## Screen review

With two products selected, sort and edit one category. Verify exactly the two selected handles change and no marketplace write is queued. Check a mixed-price product, a save failure and a filter with zero results. Returning from an editor must restore the same product.

[Product editor](product.md) · [Create listings](create.md) · [Listing sync](sync.md)
