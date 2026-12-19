import { execFileSync } from "node:child_process";
import type { APIRequestContext } from "@playwright/test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

// Earlier workflows add products and orders to the shared emulator. Replay
// a small, known history so the screen is independent of the selected specs.
function emulatorHost() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host || !/^(localhost|127\.0\.0\.1):\d+$/.test(host))
    throw Error("Admin scenarios require the local Firestore emulator");
  if (process.env.E2E_FIREBASE_PROJECT_ID !== "demo-test-project")
    throw Error("Use the E2E runner with demo-test-project");
  return host;
}

export async function seedAdmin(
  request: APIRequestContext,
  sampleOrders = true,
) {
  const host = emulatorHost();
  const projectId = "demo-test-project";
  await request.delete(
    `http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { failOnStatusCode: true, timeout: 2000 },
  );
  const app = initializeApp({ projectId }, "admin-fixture");
  try {
    const db = getFirestore(app);
    const batch = db.batch();
    const start = Date.parse("2025-01-01T10:00:00Z");
    let index = 0;
    function record(type: string, payload: object) {
      const timestamp = Timestamp.fromMillis(start + index++);
      batch.set(db.collection("broadcast").doc(`admin-${index}`), {
        type,
        payload,
        timestamp,
        creator: "test",
      });
    }
    // Receive 60 units and pack one per order, leaving 39 on hand.
    for (let i = 0; i < 6; i++) {
      const id = `490000000000${i}`;
      record("update_item", {
        id,
        item: {
          janCode: id,
          description: `Pencil ${i + 1}`,
          pieces: 1,
          qty: 10,
          shipped: 0,
        },
      });
    }
    for (let i = 0; i < (sampleOrders ? 21 : 0); i++)
      record("package_item", {
        orderID: `order-${i + 1}`,
        itemKey: `490000000000${i % 6}`,
        qty: 1,
      });
    await batch.commit();
  } finally {
    await deleteApp(app);
  }
}

export function restoreSharedData() {
  emulatorHost();
  execFileSync(process.execPath, [
    "e2e/helpers/load-test-data-with-local-images.js",
    "--match-jancodes=10",
  ]);
}
