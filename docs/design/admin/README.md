# Dobutsu admin

**Design proposal · first screens available for review.** Start with [Today](home.md), then try following a shared barcode through [search](search.md) to [item history](history.md). These are visual studies and user stories. Dates, codes, quantities and service responses are examples. The stories specify the behavior to review where generated details vary.

![Today with four work queues and two tasks to resume](images/home.png)

## Moving around

I land on **Today** at `/`. Clicking **Dobutsu** always brings me back. The top bar has four other controls.

- **Menu** opens over the current page. I can tab through the groups, follow a link or press Escape to return focus to Menu. It takes up no space when closed.
- **Find an item** opens [item history search](search.md) from any signed-in page. The first version searches JAN, item key and description. Order numbers, SKUs and ASINs have local filters where relevant.
- **Activity** shows Hedgehoggy in a fixed space. I can see why work is running and reopen a result without losing my current task.
- **My avatar** opens [Account](account.md). On a [narrow screen](compact.md) the search field gets a second row.

![Menu open over Today with three groups, keyboard focus and Legacy admin](images/menu.png)

**Legacy admin** opens the existing dashboard at `/legacy`. My old menu, Tools, Obsolete and detail screens stay together under the same prefix. A saved legacy link retains its query and selection. For example, following an old order from the legacy list keeps me in the old order view, with its order ID. I can return to the new admin deliberately. Both views show the same shop. Switching views, opening a link or reloading a result must never resubmit work.

## Screen reviews

Each link opens a single review. The route printed there identifies the current experience it replaces. Review the picture, walk through the first-person stories, then use **Screen review** to agree on visible results and edge cases. Approval applies only to that screen. The first implementation covers Today, Account, Customer orders and the omnibox. Item history and other destinations still use their existing routes. The original dashboard, account and orders list are available at `/legacy`, `/legacy/account` and `/legacy/orders`.

### Getting started

- [Sign in](welcome.md) → [Loading history](loading.md) → [Today](home.md)
- [Find an item](search.md) → [Item history](history.md)
- [Using a narrow screen](compact.md)

### Orders & stock

- [Customer orders](orders.md) → [Order detail and packing](packing.md)
- [Receive stock](receiving.md) and [Customs summary](customs.md)
- [Import event sales](event-sales.md)
- [Inventory](inventory.md) → [SKU review](review.md)
- [Inventory value](value.md) → [Cost and receipt issues](costs.md)

### Products

- [Photos](photos.md) → [Repair photos and inspect history](repair.md)
- [Create listings](create.md) → [Product editor and approval](product.md)
- [Product catalog](catalog.md) and [Amazon categories](mapping.md)

### Listing sync

- [All channels](sync.md) → [Shopify](shopify.md), [Etsy](etsy.md) or [Amazon](amazon.md)
- [Amazon offers and new listings](offers.md)

### Account and investigation

- [Activity](activity.md) replaces Sync Status. [Audit log](audit.md) explains recorded history.
- [Account](account.md) covers identity, Google access and recovery.

## Where the old Tools go

The [current menu](../../../src/lib/components/Navigation.svelte) has 17 main links and 12 Tools. The proposal keeps all 17 destinations and distributes 11 Tools by task. Placement reflects a review of the routes. Usage frequency still needs your judgment.

- **Inventory** groups Subtypes and Subtype Exceptions under Variants. Saved Names and Codes, SKU Review and Export CSV stay within reach of the items they affect.
- **Search** opens Item History. **Photos** includes Photo History and Repair Imported Photos.
- **Receive stock** opens Order Exceptions for supplier receipts. **Inventory value** opens Cost Issues. Both reach the same investigation with a different starting filter.
- **Menu** includes Audit Log. Activity links to it for deeper investigation.
- **Legacy** retains DevTools, detailed key diagnostics, rekeying, direct ledger editing and all eight Obsolete entries. The old channel-specific screens and detailed comparisons remain accessible there while each replacement is reviewed.

## What should stay consistent

Use warm paper behind white work areas, ink text, aligned numbers and real product thumbnails. Vermilion marks the main action and active section. Green and amber always have a word or icon beside them. A thumbnail offers the same enlarged view on hover, focus and tap. A disabled action has a visible reason and a way forward.

I can follow a link to a specific item, filter or job and get back to my place. A routine action states its scope on the button. A check reads data. A sync changes the named store. A selected batch has a count. A failed operation leaves its reason and a next step beside the affected record. When a number is unavailable, show why.

## How we will judge a screen

Before approving a replacement, compare the old route and its detail links against the stories. Identify what happens on entry, what changes when I act, what survives Back or reload, and how I recover from a failure. Verify which work belongs to a store, a local edit or a background task. Record any deliberate behavior change on that screen before building it.

For the future end-to-end suite, **every page and each reviewed state gets a zero-pixel-difference screenshot and TestStepHelper DOM checks in the same step**. Check names and roles, current selection, values, focus, disabled reasons, affected records and outcome. A screenshot alone cannot establish that only one order was posted.

- Compare the entire page body below the header, including long content. Give the shared header, open menu, search results, progress states and dialogs their own exact comparisons. Include a composed page at each supported width to catch gaps, clipping and overlay placement.
- A new menu link should change only the open-menu baseline. Changing the allocation editor should affect its own states. Keep real visual changes visible, with zero differing pixels and zero color tolerance. No broad masks.
- Use repeatable data, fonts, browser, viewport, clock, locale and local images. Hold animation at a known frame. Review loading, empty, error and completed results separately. The generated pictures guide design. Approved rendered screens will supply the test baselines.

See the [E2E guide](../../../E2E_GUIDE.md) for the TestStepHelper contract and the generated screen reviews.

[Image generation prompts and references](prompts.md)
