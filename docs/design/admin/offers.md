# Amazon offers and new listings

[Admin design](README.md) · Proposed for review · Amazon → Add offers or New listings · `/amazon-listings`

Show the inventory item above the possible ASINs. The offer summary stays visible while comparing pack size, color and identity. New product creation has a separate action.

![Amazon offers and new listings — Show the inventory item above the possible ASINs](images/offers.png)

## What I need to do

- For Pilot, Uni or Zebra I can open **One match** and add an eligible offer without having to resolve the other products. I can also select several unambiguous offers and see the count and UK prices.
- In **Multiple matches** I can compare one pen against a pack of ten, open the ASIN and choose the correct one or reject both. **No match** explains that a new product would be needed and whether this brand is eligible.
- For an eligible Amifa item I can inspect the category, price, images and facts before **Create listing**. A shared JAN shows one family, its parent and the children with their own SKUs and GTIN exemption status. I can see which child lacks data.
- If Amazon rejects the product type, I see the submitted type, returned type, issue code and any ASIN Amazon supplied. If none was supplied the page says so. I can correct a fact or copy the evidence for support.
- I can distinguish queued, submitted, processing, rejected and confirmed results. I can return to the same submission after reload without sending it again.

## Screen review

Exercise one match, several candidates with no preselection, no match and a family with one rejected child. Verify that adding an offer names the selected ASIN and creates no new product. Check the saved price survives navigation. The ASINs and pen pairing shown are examples only.

[Amazon listings](amazon.md) · [Amazon categories](mapping.md) · [Product editor](product.md)
