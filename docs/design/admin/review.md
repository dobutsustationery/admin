# SKU review

[Admin design](README.md) · Proposed for review · Inventory → SKU review · `/sku-review`

Issue filters narrow the stock list. Opening a Drive import puts the matching preview beside the affected items, with the field and the number of actual changes on the action.

![SKU review — Issue filters narrow the stock list](images/review.png)

## What I need to do

- I can find missing descriptions, all-capital text, missing price, cost, weight, image, HS code, origin, listing copy or category. I can include out-of-stock records and show previously hidden items.
- I can open a single item to fix it or hide an exception and later restore it. Hiding an issue does not mark the underlying field complete.
- For a supported bulk field I can choose a Drive CSV, identify the JAN and value columns and inspect old and proposed values. I can tell which variants each row would affect and why unmatched or conflicting values were skipped.
- I can apply only the named field to the matched set. Failed rows stay in view with their original values.

## Screen review

Check 8 matches and 2 unresolved rows. Change the filter or selected column and check that the preview and action count agree before applying. Include disconnected Drive, duplicate JAN and hidden-item states.

[Inventory](inventory.md) · [Google access](account.md)
