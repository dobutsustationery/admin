# Activity

[Admin design](README.md) · Proposed for review · Sync Status · `/sync-status`

Hedgehoggy opens Activity. A list of jobs stays beside the selected result. Names identify what is being read or changed, which store is involved and how much work remains.

![Activity — Hedgehoggy opens Activity](images/activity.png)

## What I need to do

- I can tell whether someone is checking the UK catalog, sending quantities, importing orders or processing photos. I can see who started a job when known, when it started and the latest update. Unmeasured progress has no made-up percentage.
- I can keep editing inventory while a job runs. The small indicator has a fixed space in the header. It can signal work or a failure without moving controls, stealing focus or interrupting typing.
- I can reopen a job from a row or saved link after a reload. A check that found nothing still shows what was checked. A queued job is distinct from a running job and from a marketplace still processing a submission.
- If eight Etsy updates succeed and one fails, I can go directly to the Grey scissors, inspect the failure and return. I can find order import exceptions here too. Request details show identifiers, timings, steps and relevant service responses.

## Screen review

Follow a named request through queued, running, delayed, partial failure and completed states. Verify **Running** excludes completed work. While progress changes, the focused field, selection, scroll and content on another page stay intact. Opening another tab must not enqueue the job again.

[Listing sync](sync.md) · [Audit log](audit.md) · [Customer orders](orders.md)
