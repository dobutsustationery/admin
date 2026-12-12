import { test, expect } from "../fixtures/auth";
import { waitForAppReady } from "../helpers/loading-helper";
import crypto from "crypto";

// Increase timeout for this specific test
test.setTimeout(120000);

test("Shopify CLI Webhook Flow", async ({
  authenticatedPage: page,
  request,
}) => {
  await page.goto("/sync-status");
  await waitForAppReady(page);

  const topics = [
    "orders/create",
    "orders/updated",
    "orders/cancelled",
    "refunds/create",
  ];
  const webhookUrl =
    "http://localhost:15001/demo-test-project/us-central1/shopifyOrderWebhook";
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET || "test_secret";
  const orderID = `mock-order-${Date.now()}`;

  for (const topic of topics) {
    console.log(`Triggering ${topic} webhook for ${orderID}...`);

    // Construct mock payload
    const payloadObj = {
      id: orderID,
      order_id: orderID, // For refunds
      topic,
      line_items: [
        { id: `li-${topic.replace("/", "-")}`, sku: "", quantity: 1 },
      ],
      refund_line_items: [{ line_item_id: `li-orders-create`, quantity: 1 }], // For refunds
    };
    const payloadStr = JSON.stringify(payloadObj);
    const hmac = crypto
      .createHmac("sha256", clientSecret)
      .update(payloadStr)
      .digest("base64");

    const response = await request.post(webhookUrl, {
      data: payloadStr,
      headers: {
        "X-Shopify-Topic": topic,
        "X-Shopify-Hmac-SHA256": hmac,
        "X-Shopify-Webhook-Id": `mock-id-${topic.replace("/", "-")}-${Date.now()}`,
        "Content-Type": "application/json",
      },
    });

    if (response.ok()) {
      console.log(`✓ Triggered ${topic} successfully`);
    } else {
      console.log(
        `✗ Failed to trigger ${topic}: ${response.status()} ${await response.text()}`,
      );
    }
    expect(response.ok()).toBe(true);
  }

  const exceptions = page.locator(".exceptions-section");
  await expect(exceptions).toContainText(`shopify:${orderID}`, {
    timeout: 60000,
  });
  await expect(exceptions).toContainText("Unknown SKU");
});
