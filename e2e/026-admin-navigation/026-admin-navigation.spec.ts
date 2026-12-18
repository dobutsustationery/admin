import { test, expect } from "../fixtures/admin";
test("Find a specific variant and return to Legacy", async ({
  page,
  steps,
}) => {
  steps.setMetadata(
    "Admin navigation",
    "As shop staff I can open the menu or search for an inventory item from either new page.",
  );
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu" });
  const search = page.getByRole("combobox");
  await steps.step("header", {
    target: page.getByRole("banner"),
    description: "Compact navigation",
    verifications: [
      {
        spec: "The signed-in shell has loaded",
        check: async () => {
          await expect(menu).toBeVisible();
          await expect(page.locator(".loading-overlay")).toHaveCount(0);
        },
      },
      {
        spec: "The menu starts closed",
        check: () => expect(menu).toHaveAttribute("aria-expanded", "false"),
      },
    ],
  });
  await menu.click();
  const nav = page.getByRole("navigation", { name: "Main menu" });
  await steps.step("menu", {
    target: nav,
    description: "Menu groups operational destinations",
    verifications: [
      {
        spec: "All 18 destinations are available",
        check: () => expect(nav.getByRole("link")).toHaveCount(18),
      },
      {
        spec: "Amazon opens directly",
        check: () =>
          expect(
            nav.getByRole("link", { name: "Amazon", exact: true }),
          ).toHaveAttribute("href", "/listing-sync?channel=amazon"),
      },
      {
        spec: "The original dashboard remains reachable",
        check: () =>
          expect(
            nav.getByRole("link", { name: "Legacy admin" }),
          ).toHaveAttribute("href", "/legacy"),
      },
    ],
  });
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.fill("45");
  await expect(page.getByRole("status")).toContainText("at least 3");
  await search.fill("no such pencil");
  await expect(page.getByRole("status")).toContainText("No matching items");
  await page.evaluate(() => {
    const { store, actions } = (window as any).testHelpers;
    store.dispatch(
      actions.bulk_import_items({
        items: ["Blue", "Green"].map((subtype) => ({
          type: "new",
          id: "9876543210123" + subtype,
          item: {
            janCode: "9876543210123",
            description: "Aquarium Letter Set",
            subtype,
            qty: 8,
            shipped: 0,
            pieces: 1,
            image: "",
            creationDate: "2025-01-15",
            timestamp: 1,
          },
        })),
      }),
    );
  });
  await search.fill("aQuaRium letter");
  await page.keyboard.press("ArrowDown");
  await steps.step("results", {
    target: page.locator(".results"),
    description: "Shared JAN results identify the selected variant",
    verifications: [
      {
        spec: "Both variants match a partial description",
        check: () => expect(page.getByRole("option")).toHaveCount(2),
      },
      {
        spec: "The active item key is Green",
        check: () =>
          expect(page.getByRole("option", { selected: true })).toContainText(
            "9876543210123Green",
          ),
      },
    ],
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/itemhistory\/?\?itemKey=9876543210123Green$/);
  await expect(
    page.getByRole("heading", { name: "Item History", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Dobutsu Admin" }).click();
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Account", exact: true }),
  ).toBeVisible();
  await search.fill("9876543210123");
  await page.getByRole("option", { name: /Blue/ }).click();
  await expect(page).toHaveURL(/itemKey=9876543210123Blue$/);
  steps.generateDocs();
});
