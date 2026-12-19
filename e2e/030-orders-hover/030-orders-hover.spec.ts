import { test, expect, waitForAdmin } from "../fixtures/admin";

test("Customer orders waits for a click across deployments", async ({
  page,
  steps,
}) => {
  steps.setMetadata(
    "Opening customer orders",
    "As shop staff I can move the pointer across Today without leaving it, even after a deployment.",
  );
  await page.goto("/");
  await waitForAdmin(page);
  const orders = page
    .getByRole("main")
    .getByRole("link", { name: /Customer orders/ });
  // A new deployment removes the old Orders module. SvelteKit can respond
  // to the 404 by doing a full navigation, even during speculative loading.
  let moduleRequests = 0;
  let hovering = true;
  await page.route(
    "**/_app/immutable/nodes/*.js",
    (route) => {
      moduleRequests++;
      return hovering ? route.fulfill({ status: 404 }) : route.continue();
    },
    { times: 1 },
  );
  await page.route(
    "**/_app/version.json*",
    (route) => route.fulfill({ json: { version: "next-release" } }),
    { times: 1 },
  );

  await orders.hover();
  await steps.step("hover", {
    description: "Hover highlights Customer orders on Today",
    target: orders,
    verifications: [
      {
        spec: "The row points to Orders",
        check: () => expect(orders).toHaveAttribute("href", "/orders"),
      },
      {
        spec: "Today stays visible",
        check: () =>
          expect(page.getByRole("heading", { name: "Today" })).toBeVisible(),
      },
    ],
  });
  await expect(page).toHaveURL("/");
  expect(moduleRequests).toBe(0);
  // Serve the real Orders module on activation so this tests the link
  // independently of SvelteKit's recovery from a failed chunk request.
  hovering = false;
  await orders.click();
  await expect(page).toHaveURL(/\/orders\/?$/);
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Orders", exact: true }),
  ).toBeVisible();
  expect(moduleRequests).toBe(1);
  steps.generateDocs();
});
