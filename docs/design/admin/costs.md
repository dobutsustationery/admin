# Cost and receipt issues

[Admin design](README.md) · Proposed for review · Cost Issues · `/unpriced` and Order Exceptions · `/order-exceptions`

Two entry points share a receipt investigation. Inventory value opens the issue list. Receive stock opens the relevant supplier order. Customer order matching lives on Customer orders.

![Cost and receipt issues — Two entry points share a receipt investigation](images/costs.png)

## What I need to do

- I can filter by missing unit cost or exchange rate, unmatched stock order, oversold item or adjustment. I can see the affected value, recounts and zero-cost merges and copy the breakdown as TSV.
- For a supplier order I can compare invoice quantities with a specific scan window. If 12 of 24 scissors matched, I can inspect the other 12, including late scans, extra scans and scans belonging to other orders.
- I can paste missing invoice costs in yen, correct receipt and payment facts, identify an unreceived quantity or create the missing inventory record when appropriate. A dated preview distinguishes a correction to cost from a change to units.
- I can review the net effect before recording one correction and follow it to the ledger. If another person has already resolved the issue, I see the new result.

## Screen review

Open the same receipt from both entry points. Verify the matched and remaining units, the before and after amounts and the date. Cancel the preview and compare the untouched ledger. Show the completed case and a failed correction. Keep advanced ledger surgery in Legacy.

[Inventory value](value.md) · [Receive stock](receiving.md) · [Item history](history.md)
