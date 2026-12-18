import { describe, expect, it } from "vitest";
import { searchItems, inventorySummary } from "../../src/lib/admin/items";
import type { Item } from "../../src/lib/inventory";

const item = (subtype: string, qty = 3): Item => ({
  janCode: "123456",
  subtype,
  description: "Letter Set",
  qty,
  pieces: 4,
  shipped: 2,
  creationDate: "",
  timestamp: 0,
  image: "",
  hsCode: "",
});
const stock = {
  "123456": item("", 0),
  "123456Blue": item("Blue"),
  "123456Green": item("Green", 2),
};
describe("Admin inventory lookup", () => {
  it("retains bare and variant keys, including sold out records", () => {
    expect(searchItems(stock, "12").results).toHaveLength(0);
    for (const query of ["234", "lETtEr"]) {
      expect(searchItems(stock, query).results.map(([key]) => key)).toEqual(
        Object.keys(stock),
      );
    }
    expect(searchItems(stock, "6green").results).toEqual([
      ["123456Green", stock["123456Green"]],
    ]);
  });
  it("counts omitted results without growing the menu", () => {
    const many = Object.fromEntries(
      Array.from({ length: 127 }, (_, i) => [String(i), item(String(i))]),
    );
    const { results, more } = searchItems(many, "123");
    expect(results).toHaveLength(100);
    expect(more).toBe(27);
  });
  it("counts stocked variants in individual units as on Inventory", () => {
    expect(inventorySummary(stock)).toEqual({ skus: 2, stock: 16 });
  });
});
