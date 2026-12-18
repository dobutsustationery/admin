# Today

[Admin design](README.md) · Proposed for review · Dashboard · `/`

The left column answers “What needs doing?” The right column takes me back to work I left unfinished. The strip underneath starts common tasks without opening the menu.

![Today — The left column answers “What needs doing?” The right column takes me back to work I left unfinished](images/home.png)

## First release

[Rendered screens](../../../e2e/027-today/README.md) show recorded orders and unmatched lines. The order records do not reliably indicate packing completion. Listing sync links to the current comparison page so opening Today does not require loading marketplace history. Continue working offers a draft and an unfinished receipt when available. The remaining stories describe the proposed design.

## What I need to do

- When I start work, I can open the six orders awaiting packing or go straight to the two unmatched lines. The destination carries the same filter. An order with two unmatched lines counts once in orders and twice in lines.
- When the catalog check is old, I can see which stores are missing from the stock count. If only Shopify and Etsy are current, label the 11 differences **Shopify and Etsy** and show **Check Amazon UK** separately.
- I can pick up the exact Senshu receipt or Aquarium draft I was editing. When nothing is resumable, I still have the start links.
- I can see units and distinct stocked SKUs and open the inventory behind them. While history loads I see progress, including an indeterminate state when the total is unknown.

## Screen review

Open the orders count and come back. The focus returns to that link. Compare populated, clear, partially checked and loading states. Never substitute sample activity or zero for an unknown count.

[Customer orders](orders.md) · [Receive stock](receiving.md) · [Listing sync](sync.md)
