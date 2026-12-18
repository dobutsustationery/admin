# Product editor and approval

[Admin design](README.md) · Proposed for review · Listing detail · `/listing-detail`

Drafts and saved products share one editor. Details, Variants & stock and Photos operate on the same product. There is one place to allocate units, with each editable name beside its actual photo and item key.

![Product editor and approval — Drafts and saved products share one editor](images/product.png)

## What I need to do

- I can change the title, handle, category, price, status and description. I can compare generated copy before replacing my text, regenerate it with instructions or keep my own version.
- I can add, split, remove and reorder variants. I can rename a customer-facing label without accidentally changing its inventory identity. If a name such as Collection returns, I can see which field supplied it. A possible Gray/Grey identity conflict requires a visible choice.
- For the draft with two lots of twelve available, I can see 24 available across the JAN and enter 8 Blue, 8 Grey and 8 Pink. I see the remaining count with every edit. Units already sold or assigned elsewhere cannot be allocated again.
- I can reorder gallery photos and pick, upload, replace or remove a variant image. Every picker and summary shows that variant’s own image. Changing Grey leaves the Blue and Pink associations intact.
- I can save an unfinished draft, discard it explicitly, approve a complete draft or save an existing product. If another listing already owns a variant, I see both handles and the exact items that would move. I can cancel without losing the draft. I can see which stores still need a separate sync. I can return to my batch or catalog row.

## Screen review

Start with 4/4/4 out of 24 and a visible **12 unallocated** reason. Enter 8/8/8, verify approval becomes available, save and reopen. Verify distinct images, labels and keys. Check over-allocation and a failed save that preserves edits. Approval must leave 24 units in total, with no extra receipt.

[Review batch](create.md) · [Product catalog](catalog.md) · [Item history](history.md)
