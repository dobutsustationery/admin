# Loading history

[Admin design](README.md) · Proposed for review · Shared startup and recovery

The status names the work in progress. An unknown total gets a moving indicator and a count of actions loaded. On a fresh load I see how many actions have been applied out of the full business history, with a percentage. On a return visit the total covers only the actions since my last saved state. The stock list never appears empty just because it is still loading.

![Loading history — The status names the work in progress](images/loading.png)

## What I need to do

- Normally I return to my saved state and catch up with recent events. On a first visit or rebuild I can tell when the app is reading business history and when it is ready.
- I can read **12,460 actions loaded** without being told how many remain when the total is unknown. An error replaces the moving indicator with the failed step and a retry.
- If Amazon data is still loading, I can continue to work in customer orders or inventory. On a channel page the loading message belongs beside the affected store. An unrelated store never holds up the rest of my work.
- I can distinguish waiting for this browser to load history from a job running on the server. Switching interfaces or opening the menu should never ask me to clear the cache.

See the [rendered replay meter](../../../e2e/029-business-history/README.md) at 500 of 625 actions.

## Screen review

Compare a normal return, a cold start with unknown total, measured progress and failure. The indeterminate state has no percentage in its accessible value. Following a saved link still opens the requested record after the wait.

[Today](home.md) · [Activity](activity.md)
