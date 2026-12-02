import { test, expect } from "../fixtures/auth";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

test("group EU GPSR issues by listing and queue only selected marketplace compliance fields", async ({
  authenticatedPage: page,
}) => {
  test.setTimeout(90000);
  process.env.FIRESTORE_EMULATOR_HOST ||= "localhost:18080";
  const at = Date.now(),
    sellerId = `gpsr-${at}`,
    handle = sellerId,
    title = `Amifa GPSR notes ${at}`;
  const UK = "A1F83G8C2ARO7P",
    DE = "A1PA6795UKMFR9",
    FR = "A13V1IB3VIYZZH";
  const jan = String(8600000000000 + (at % 1000000000));
  const app = initializeApp({ projectId: "demo-test-project" }, sellerId),
    db = getFirestore(app);
  const events: any[] = [
    {
      type: "create_listing",
      payload: {
        listing: {
          handle,
          title,
          vendor: "Amifa",
          productCategory: "Office Supplies > Sticky Notes",
          status: "active",
          images: [],
          lastUpdated: at,
        },
      },
    },
    ...["Blue", "Pink"].map((subtype) => ({
      type: "update_item",
      payload: {
        id: jan + subtype,
        item: {
          janCode: jan,
          subtype,
          handle,
          description: title,
          qty: 8,
          shipped: 0,
          price: 4,
          pieces: 1,
        },
      },
    })),
    {
      type: "amazonAudit/job",
      payload: {
        id: sellerId,
        sellerId,
        marketplaceId: UK,
        mode: "catalogue",
        status: "complete",
        startedAt: at,
        updatedAt: at,
        pages: 1,
        count: 0,
      },
    },
  ];
  for (const marketplaceId of [DE, FR])
    for (const subtype of ["Blue", "Pink"]) {
      const sku = jan + subtype,
        responseId = `${sellerId}:${marketplaceId}:${sku}`;
      const raw = {
        sku,
        summaries: [
          {
            marketplaceId,
            asin: "B0TESTASIN",
            itemName: title,
            productType: "SELF_STICK_NOTE",
            status: ["DISCOVERABLE"],
          },
        ],
        issues: [
          {
            code: "100632",
            severity: "ERROR",
            message: "GPSR compliance required",
            enforcements: { actions: [{ action: "LISTING_SUPPRESSED" }] },
          },
          {
            code: "100526",
            severity: "WARNING",
            message: "Warning and safety information missing",
          },
          ...(marketplaceId === DE
            ? [
                {
                  code: "100527",
                  severity: "WARNING",
                  message: "Manufacturer missing",
                },
              ]
            : []),
        ],
      };
      events.push(
        {
          type: "amazonAudit/chunk",
          payload: { responseId, index: 0, json: JSON.stringify(raw) },
        },
        {
          type: "amazonAudit/response",
          payload: {
            responseId,
            sellerId,
            marketplaceId,
            sku,
            status: 200,
            chunks: 1,
            at,
          },
        },
      );
    }
  const batch = db.batch();
  events.forEach((event, i) =>
    batch.set(db.collection("broadcast").doc(`${sellerId}-${i}`), {
      ...event,
      creator: "browser-fixture",
      timestamp: Timestamp.fromMillis(at + i),
    }),
  );
  await batch.commit();
  try {
    await page.goto("/amazon-listings");
    const dashboard = page.getByRole("region", {
      name: "Amazon sync dashboard",
    });
    await dashboard.getByLabel("Search", { exact: true }).fill(jan);
    const categories = dashboard.getByRole("navigation", {
      name: "Amazon issue categories",
    });
    await expect(dashboard.getByText(title, { exact: true })).toHaveCount(1);
    await categories
      .getByRole("button", {
        name: "GPSR: warning and safety information (1)",
        exact: true,
      })
      .click();
    await expect(
      dashboard.getByText("DE · FR · 4 affected offers", { exact: true }),
    ).toBeVisible();
    await categories
      .getByRole("button", {
        name: "GPSR: manufacturer contact (1)",
        exact: true,
      })
      .click();
    await dashboard
      .getByRole("button", { name: "Update this listing", exact: true })
      .click();
    await dashboard
      .getByLabel("Manufacturer email or URL", { exact: true })
      .fill("manufacturer@example.com");
    await dashboard
      .getByRole("button", {
        name: "Submit GPSR update (2 offers · 1 stores)",
        exact: true,
      })
      .click();
    await expect(dashboard.getByRole("status")).toContainText(
      "GPSR update queued for 2 offers",
    );
    const requests = await db
      .collection("request_amazon_compliance")
      .where("sellerId", "==", sellerId)
      .get();
    expect(requests.size).toBe(1);
    const request = requests.docs[0].data();
    expect(request.kind).toBe("manufacturer");
    expect(request.targets).toEqual(
      expect.arrayContaining([
        { sku: jan + "Blue", marketplaceId: DE },
        { sku: jan + "Pink", marketplaceId: DE },
      ]),
    );
    expect(request.targets).toHaveLength(2);
    await page.reload();
    await dashboard.getByLabel("Search", { exact: true }).fill(jan);
    await expect(
      categories.getByRole("button", {
        name: "GPSR: manufacturer contact (1)",
        exact: true,
      }),
    ).toBeVisible();
    await dashboard
      .getByRole("combobox", { name: "Store", exact: true })
      .selectOption(FR);
    await expect(
      categories.getByRole("button", { name: /GPSR: manufacturer/ }),
    ).toHaveCount(0);
    await expect(
      categories.getByRole("button", {
        name: "GPSR: warning and safety information (1)",
        exact: true,
      }),
    ).toBeVisible();
    await dashboard.screenshot({
      path: test.info().outputPath("european-compliance.png"),
    });
  } finally {
    await deleteApp(app);
  }
});
