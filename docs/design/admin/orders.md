# Customer orders

[Admin design](README.md) · Available for review · Customer Orders · `/orders`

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

## First implementation

[Rendered orders and checklist](../../../e2e/031-customer-orders/README.md) · [Amazon refresh states](../../../e2e/032-amazon-refresh/README.md)

- Today and the new menu open `/orders`. The earlier list stays at `/legacy/orders`. The existing scanner stays on `/order` for its separate review. Legacy orders and local sales still use it.
- Entering the new list reads the current inventory orders, the original Shopify and Etsy order updates, PayPal payments and Amazon sync status. Opening a row or inspecting a SKU records no sales. The old list dispatched a local order when it read a payment. Here a payment only supplies display information.
- All orders is the default. To pack requires evidence of payment and outstanding fulfillment. A local scan or payment alone cannot tell us whether a parcel shipped. Missing information stays visible under All orders. Completed means the channel reported completion or shipment.
- Search, channel and queue travel in the URL. An order expands to show its current lines, matching issues and links to inventory history. Check corrections at the source and wait for the updated order. Never scan a replacement to clear a source mismatch.
- Pack order opens a temporary checklist for recorded Shopify and Etsy orders. Checks reset when the checklist closes or the order changes. They never change stock or confirm shipment. Amazon always opens Seller Central for fulfillment.
- Only an explicit refresh submits an Amazon request. The status follows the worker through completion or failure. Staging shows the copied data with live refresh disabled.
