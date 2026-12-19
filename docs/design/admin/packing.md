# Order detail and packing

[Admin design](README.md) · Proposed for review · Customer Orders → order · `/order`

The scan field sits above the pick list. The side panel keeps a shared barcode’s choices beside the line being packed. On a narrow screen the choices open below the scan field.

![Order detail and packing — The scan field sits above the pick list](images/packing.png)

## What I need to do

- I can check the source order, variant photo and requested count before scanning. For an unambiguous eligible line, one scan counts one unit and focus returns to the scanner.
- If a JAN identifies three colors, I can see all three and explicitly pick Grey. Showing a choice changes no quantity. A wrong variant, extra scan or unknown barcode explains what to do next.
- I can correct a local quantity or subtype, review unmatched lines and see when all units are accounted for. Finishing the local checklist has no implied shipping or customer notification.
- I can see why unpaid, canceled or refunded orders cannot be packed. A partial refund shows what needs checking. A separate cancellation action identifies the local order and its effect before I confirm.
- For Amazon I see quantities and status from Amazon with one Seller Central link. There are no local scan, edit or cancel controls.

## Screen review

Start with one of three packed. Scan the shared JAN, dismiss it and verify the count stays at one. Choose Grey and verify only that line changes. Capture ambiguous, mismatched, completed, canceled and read-only Amazon states. Verify each scan has only one inventory effect, including on returning to this page.

[Customer orders](orders.md) · [Item history](history.md)
