import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as base } from "./auth";
export { expect } from "./auth";

// Some specs initialise the Admin SDK as soon as the module is loaded.
const firestorePort = Number(process.env.E2E_FIRESTORE_EMULATOR_PORT || 8080);
process.env.FIRESTORE_EMULATOR_HOST ||= `127.0.0.1:${firestorePort}`;

// These specs assert the queued Firestore documents and supply their own
// responses. Browser mocks cannot intercept the Functions emulator's outbound
// requests. Give these specs a separate worker with background triggers paused.
export const test = base.extend<{}, { queuedRequests: void }>({
  queuedRequests: [
    async ({ playwright }, use, workerInfo) => {
      if (workerInfo.config.workers !== 1)
        throw Error("Pausing emulator triggers requires a single worker");
      const project =
        process.env.E2E_FIREBASE_PROJECT_ID || "demo-test-project";
      const hub = process.env.FIREBASE_EMULATOR_HUB
        ? `http://${process.env.FIREBASE_EMULATOR_HUB}`
        : JSON.parse(
            readFileSync(join(tmpdir(), `hub-${project}.json`), "utf8"),
          ).origins[0];
      const request = await playwright.request.newContext({
        baseURL: hub,
        failOnStatusCode: true,
        timeout: 70000,
      });
      try {
        const emulators = await (await request.get("/emulators")).json();
        if (emulators.firestore?.port !== firestorePort)
          throw Error("Firebase hub does not own the test Firestore emulator");
        if (!emulators.functions) return await use();
        try {
          await request.put("/functions/disableBackgroundTriggers");
          await use();
        } finally {
          await request.put("/functions/enableBackgroundTriggers");
        }
      } finally {
        await request.dispose();
      }
    },
    // The Firebase hub drains outstanding functions for up to 60s on disable.
    { auto: true, scope: "worker", timeout: 75000 },
  ],
});
