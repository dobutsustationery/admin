import { test, expect } from "../fixtures/admin";
test("Today opens the existing workflows", async ({ page, steps }) => {
  steps.setMetadata(
    "Today",
    "As shop staff I can see stock and resume work from the landing page.",
  );
  await page.goto("/");
  const target = page.getByRole("main");
  await steps.step("work-queues", {
    description: "Today shows stock and entry points",
    target,
    verifications: [
      {
        spec: "The dated home page is ready",
        check: async () => {
          await expect(
            page.getByRole("heading", { name: "Today" }),
          ).toBeVisible();
          await expect(page.locator(".loading-overlay")).toHaveCount(0);
          await expect(target).toContainText("Wednesday 15 January");
        },
      },
      {
        spec: "Stocked items and units have loaded",
        check: () =>
          expect(target).toContainText("6 stocked SKUs · 39 units on hand"),
      },
      {
        spec: "Unmatched lines link to the filtered legacy queue",
        check: () =>
          expect(
            target.getByRole("link", { name: /Unmatched order lines/ }),
          ).toHaveAttribute("href", "/orders?unmatched=1"),
      },
      {
        spec: "Import photos opens the existing workflow",
        check: () =>
          expect(
            target.getByRole("link", { name: "Import photos" }),
          ).toHaveAttribute("href", "/photos"),
      },
    ],
  });
  await page.evaluate(() => {
    const { store, actions } = (window as any).testHelpers;
    store.dispatch(
      actions.add_proposals([
        {
          janCode: "9876543210123",
          title: "Aquarium Letter Set",
          inventoryItemIds: [],
          variants: [],
          status: "draft",
          photoGroupIds: [],
          bodyHtml: "",
          productCategory: "Stationery",
          option1Name: "Colour",
          vendor: "Amifa",
          tags: [],
        },
      ]),
    );
  });
  await steps.step("resume", {
    description: "A draft can be resumed directly from Today",
    verifications: [
      {
        spec: "The draft link identifies the product",
        check: () =>
          expect(
            target.getByRole("link", { name: /Edit draft/ }),
          ).toHaveAttribute(
            "href",
            "/listing-detail?mode=create&jan=9876543210123",
          ),
      },
      {
        spec: "The empty state has been replaced",
        check: () =>
          expect(target.getByText("No open drafts or receipts")).toHaveCount(0),
      },
    ],
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await steps.step("phone", {
    description: "Narrow layout keeps the search and actions available",
    verifications: [
      {
        spec: "Search is visible",
        check: () => expect(page.getByRole("combobox")).toBeVisible(),
      },
      {
        spec: "All content fits horizontally",
        check: async () =>
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(390),
      },
    ],
  });
  await target.getByRole("link", { name: /Unmatched order lines/ }).click();
  await expect(page.getByText("Show all orders")).toBeVisible();
  steps.generateDocs();
});
