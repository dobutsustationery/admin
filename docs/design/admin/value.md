# Inventory value

[Admin design](README.md) · Proposed for review · Inventory Value · `/inventory-value`

A dated value in euros and yen leads into the figures behind it. The period controls switch between month ends, quarter ends and receipt dates. The current partial period is labeled.

![Inventory value — A dated value in euros and yen leads into the figures behind it](images/value.png)

## What I need to do

- I can see inventory remaining at cost for a specific date. I can compare the latest partial period with the last completed one without treating them as equivalent.
- I can trace a stock order to its receipt, distinguish the event value from cumulative inventory and cumulative sold cost, and inspect missing cost data that affects the total.
- I can copy the report as TSV or download it with the reporting date. If clipboard access fails, Download stays available. I can see whether I’m exporting all periods or only the selected view.

## Screen review

Compare month, quarter, receipt and no-ledger states. Verify a month and quarter ending on the same day remain identifiable. Read the report date and both currencies from the page and compare the copied values with the selected report. With no ledger activity, show an empty explanation and disable export.

[Cost issues](costs.md) · [Receive stock](receiving.md)
