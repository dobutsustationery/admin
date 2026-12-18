# Inventory

[Admin design](README.md) · Proposed for review · Inventory · `/inventory`

Stock opens on items on hand. One expandable JAN groups variants and shows their total. A row opens the exact item. A missing value has an issue link in place of a misleading zero.

![Inventory — Stock opens on items on hand](images/inventory.png)

## What I need to do

- I can expand the 13 Aquarium sets, see seven Blue and six Green and open either history. When the JAN also has unassigned stock, I see it on a separate line. The group total is never another stock record.
- I can edit description, HS code, pieces per pack and quantity, see the projected total and save or cancel. I can check received packs × pieces less shipped units before committing. A conflicting edit shows both versions.
- In **Variants**, I can browse shared JANs and filter to those mixing bare and named keys. I can inspect the quantities, pictures and listing links behind each name before deciding how to handle Gray and Grey.
- In **Saved names**, I can add or remove a reusable name or code for a particular field. Removing a suggestion leaves existing items alone.
- In **Export**, I can preview the inventory CSV, choose a name, save to Drive and reopen previous exports. I see the scope, file and result even when my current list is filtered.

## Screen review

Check grouped, expanded, filtered, editing and save-conflict states. For three packs of four with two shipped the row must explain ten units. Verify a missing cost links to the correct key, changing a saved name leaves quantities alone and canceling the CSV preview creates no file.

[SKU review](review.md) · [Item history](history.md) · [Cost issues](costs.md)
