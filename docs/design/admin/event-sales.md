# Import event sales

[Admin design](README.md) · Proposed for review · Live Event Import · `/live-event-import`

A paste area becomes a review list. The footer keeps approved rows and total units visible together. Each expandable row explains the stock calculation.

![Import event sales — A paste area becomes a review list](images/event-sales.png)

## What I need to do

- I can date an event and paste CSV or TSV with JAN, subtype, description, taken, returned and sold. I see the original text alongside any parse error and can correct the line.
- I can check the photo, office quantity, system quantity, available units and projected balance. If the counts disagree, the source is unknown or several variants share a JAN, I see the exact line to resolve.
- I can approve valid rows together or change one checkbox. Ten taken and seven returned means three sold. Adding one pair of scissors brings the footer to **2 rows approved · 4 units**.
- I can record the approved rows once, see what was recorded, and continue working through the other lines. Clearing an import never undoes recorded sales.

## Screen review

Compare pasted, partially approved, invalid, recorded and resumed states. Both selected rows should say **Approved**. The ambiguous row stays unapproved. Repeat the record step after reload and verify the original four units have only been deducted once.

[Inventory](inventory.md) · [Item history](history.md)
