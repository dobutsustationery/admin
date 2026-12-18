import type { Item } from "$lib/inventory";

export function searchItems(items: Record<string, Item> = {}, term: string) {
  const q = term.toLowerCase();
  const results: [string, Item][] = [];
  let more = 0;
  if (q.length >= 3) {
    for (const key in items) {
      const item = items[key];
      if (
        key.toLowerCase().includes(q) ||
        item.janCode?.includes(q) ||
        item.description?.toLowerCase().includes(q)
      ) {
        if (results.length < 100) results.push([key, item]);
        else more++;
      }
    }
  }
  return { results, more };
}

// Match the Inventory page, which tracks received packs and shipped pieces.
export function units(item: Item) {
  return (
    (item.pieces > 0 ? item.pieces : 1) * (item.qty || 0) - (item.shipped || 0)
  );
}

export function inventorySummary(items: Record<string, Item>) {
  let skus = 0,
    stock = 0;
  for (const item of Object.values(items)) {
    const count = units(item);
    if (count > 0) {
      skus++;
      stock += count;
    }
  }
  return { skus, stock };
}
