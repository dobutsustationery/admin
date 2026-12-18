# Find an item

[Admin design](README.md) · Proposed for review · Tools → Item History · `/itemhistory`

The omnibox opens a short list directly under the input. Every result carries a thumbnail, variant, full item key and on-hand count. The page underneath stays in place.

![Find an item — The omnibox opens a short list directly under the input](images/search.png)

## What I need to do

- I can click the search field or press `/` outside an editor. At one or two characters I see **Type at least 3 characters**. From the third character I can match part of a JAN, item key or description, ignoring case.
- If I enter `4542804151619`, I can choose Blue with seven on hand or Green with six. A bare JAN record stays distinct from either variant. I can find a sold-out item too.
- I can use the arrow keys and Enter, or click a result to open its history. Escape closes the list. Back from history restores my previous work, including an unfinished edit.
- If I match 127 items, I see the first 100 and **27 more · Refine your search**. If nothing matches I see the query and a clear action. I can search a channel’s ASIN or an order number in its own screen.

## Screen review

Check the combobox role, expanded state, active option and full key of the opened item. Capture short query, shared JAN, truncated and empty results. Typing a slash in a description or scanning in Pack order must leave focus in that field.

[Item history](history.md) · [Inventory](inventory.md)
