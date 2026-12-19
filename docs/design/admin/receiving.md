# Receive stock

[Admin design](README.md) · Proposed for review · Receive Order · `/order-receipt`

Three steps separate the invoice, the physical count and the decision to post. While counting I can move between lines without losing the receipt or the remaining count.

![Receive stock — Three steps separate the invoice, the physical count and the decision to post](images/receiving.png)

## What I need to do

- I can start from a saved customs order or resume an open receipt by supplier and date. I can record receipt date, invoice totals and payment, then come back to check the currency amounts.
- I can count a delivery of 24 and assign eight each to Blue, Grey and Pink. I can select an existing inventory key or enter a new variant. I see the units left to allocate as I type.
- If two units are damaged and one is for company use, the review shows 24 received, 2 rejected, 22 accepted, 21 for sale and 1 for company use. I can check the accepted value separately from the amount paid.
- I can see what a changed source would reset before refreshing it. Saving a line leaves stock unchanged. **Post accepted goods** shows the quantities and value once, then takes me to a completed receipt with links to stock history and the company-use register.
- If an old order has unmatched scans or missing costs I can open **Receipt issues** for that order.

## Screen review

Check save and resume, then a short delivery, a split allocation and a failed post. A double click or reload on the completed receipt must still show a single receipt and a single stock increase. Review that the three color names identify distinct keys.

[Customs summary](customs.md) · [Receipt issues](costs.md) · [Inventory](inventory.md)
