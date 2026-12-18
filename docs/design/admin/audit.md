# Audit log

[Admin design](README.md) · Proposed for review · Tools → Audit Log · `/audit`

A date and scope sit above a timeline. Opening one entry shows the human effect and links to the source. The original event stays folded until requested.

![Audit log — A date and scope sit above a timeline](images/audit.png)

## What I need to do

- I can pick a day, week or month, move through time, search an item key or order and see the time zone. Searching all history is a separate choice with visible progress.
- I can see business events on their own or inspect the combined history in its original order. I can tell which stream an entry came from, including historical entries that no longer affect stock.
- I can follow the Etsy order that took Green from seven to six. When an event lacks enough information to infer the change, I can inspect the recorded facts. Any derived explanation is labeled separately.
- I can export the selected history and see its range and scope. I can reach key-collision and old-key investigations in Legacy. For a running marketplace job I can switch to Activity.

## Screen review

Verify a matching search, no results, a failed read and a cross-stream timestamp tie. A search for Green must omit unrelated items. Expanding or exporting an event must leave inventory and job counts unchanged.

[Item history](history.md) · [Activity](activity.md)
