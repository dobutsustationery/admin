# Customer orders

[Admin design](README.md) · Proposed for review · Customer Orders · `/orders`

Work queues sit above a chronological list. Each row ends in the action appropriate to the order’s channel and payment state.

![Customer orders — Work queues sit above a chronological list](images/orders.png)

## What I need to do

- I can find an order by its number, customer or channel and see when it last changed. I can distinguish ready to pack, unpaid, partially refunded, refunded and canceled orders. I can still find completed orders.
- I can open an unmatched line, see the source SKU, quantity and reason, and inspect the matching inventory record. I can trace a source correction without recording a second sale.
- I can refresh Amazon orders and see when the last refresh succeeded, what is running, or why it failed. I can open Seller Central for an Amazon shipment or cancellation.
- I can go back to the same filtered queue after packing. If an order changes while open, I see its new state before proceeding.

## Screen review

Check that two unmatched lines on one order lead to the same detail with both lines visible. Include a delayed refresh, a failure and an empty queue. Amazon rows lead to **Seller Central** even when ready. Check that their links carry the right order IDs.

[Order detail](packing.md) · [Activity](activity.md)
