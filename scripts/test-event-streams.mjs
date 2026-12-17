// Run against dedicated local Firestore, Auth and Vite emulators (see design).
import { chromium } from "playwright";
import { createRequire } from "node:module";
const { Firestore, FieldValue, Timestamp } = createRequire(
  new URL("../functions/package.json", import.meta.url),
)("firebase-admin/firestore");
import { strict as assert } from "node:assert";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import server from "../functions/shared/event-streams.cjs";
const host = "127.0.0.1:18887",
  projectId = "demo-stream-split",
  url = "http://127.0.0.1:15175";
process.env.FIRESTORE_EMULATOR_HOST = host;
const db = new Firestore({ projectId, host, ssl: false });
const tmp = mkdtempSync(join(tmpdir(), "stream-test-"));
const config = db.doc("event_stream_config/current");
const ts = new Timestamp(1794000000, 123456000);
const sellerId = "test-seller",
  marketplaceId = "A1F83G8C2ARO7P";
const job = {
  id: "run",
  mode: "catalogue",
  sellerId,
  marketplaceId,
  startedAt: 10,
  updatedAt: 11,
  status: "complete",
};
const data = (type, payload) => ({
  type,
  payload,
  creator: "fixture",
  timestamp: ts,
});
function bun(...args) {
  return execFileSync("bun", args, { encoding: "utf8", env: process.env });
}
async function reset() {
  const res = await fetch(
    "http://" +
      host +
      "/emulator/v1/projects/" +
      projectId +
      "/databases/(default)/documents",
    { method: "DELETE" },
  );
  assert.ok(res.ok);
}
async function seed() {
  await reset();
  const rows = [
    data("amazonAudit/job", job),
    data("amazonPrepare/decision", {
      sellerId,
      itemKey: "x",
      decision: { priceGBP: "15" },
    }),
    data("amazonAudit/chunk", {
      responseId: "r",
      index: 0,
      json: JSON.stringify({ items: [{ sku: "x" }] }),
    }),
    data("amazonAudit/response", {
      sellerId,
      marketplaceId,
      responseId: "r",
      chunks: 1,
      at: 15,
      status: 200,
    }),
    data("shopifyCatalog/begin_sync", {
      requestId: "s",
      mode: "full",
      requestedAtMs: 6,
    }),
    data("shopifyCatalog/apply_sync_chunk", {
      requestId: "s",
      mode: "full",
      listings: [],
    }),
    data("shopifyCatalog/complete_sync", {
      requestId: "s",
      mode: "full",
      syncedAtMs: 7,
      maxUpdatedAtMs: 6,
    }),
    data("photos/end_categorize", {}),
    data("shopify_api_log", {
      nested: [null, 2.5, ts, Buffer.from("test"), db.doc("demo/ref")],
    }),
    data("history/add", { field: "price", from: "1", to: "2" }),
  ];
  // Exercise both REST and SDK page boundaries inside a timestamp tie.
  for (let n = 0; n < 510; n++) {
    const a = data("amazonAudit/job", { ...job, id: "job-" + n });
    rows.push(a);
  }
  for (let offset = 0; offset < rows.length; offset += 300) {
    const batch = db.batch();
    rows
      .slice(offset, offset + 300)
      .forEach((a, i) =>
        batch.create(db.doc("broadcast/test" + (offset + i)), a),
      );
    await batch.commit();
  }
}
async function migrate() {
  const legacy = join(tmp, "legacy.json"),
    merged = join(tmp, "merged.json");
  await config.set({ mode: "paused" });
  bun("scripts/event-streams.ts", "export-legacy", projectId, legacy);
  const check = bun(
    "scripts/blast-radius.ts",
    "split",
    "--base",
    process.env.SPLIT_BASE || "HEAD",
    "--head",
    "working-tree",
    "--backup",
    legacy,
  );
  const manifest = check.match(/All checks passed (.*manifest.json)/)[1];
  for (const cmd of ["copy", "copy", "verify"])
    bun("scripts/event-streams.ts", cmd, projectId, manifest);
  bun("scripts/event-streams.ts", "export-split", projectId, merged);
  const read = (p) => JSON.parse(readFileSync(p, "utf8"));
  assert.equal(read(legacy).sha256, read(merged).sha256);
  assert.deepEqual(read(legacy).collections, read(merged).collections);
  console.log("Typed copy, retry, verify and ordered export passed");
  await config.set({ mode: "split", generation: "test", version: 1 });
}
async function signIn(page) {
  page.on("console", (m) => {
    if (m.type() === "error" && m.text().includes("Listener startup failed"))
      console.log(m.text());
  });
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto(url + "/");
  await page.waitForFunction(() => window.__firebaseAuth);
  await page.evaluate(async () => {
    const auth = window.__firebaseAuth;
    if (
      auth.app.options.projectId !== "demo-stream-split" ||
      auth.emulatorConfig?.port !== 19099
    )
      throw Error("Wrong emulator");
    const { createUserWithEmailAndPassword } =
      await import("/node_modules/firebase/auth/dist/esm/index.esm.js");
    await createUserWithEmailAndPassword(
      auth,
      crypto.randomUUID() + "@example.test",
      "demo-password",
    );
  });
}
async function snapshotID(page, name) {
  return page.evaluate(async (dbName) => {
    if (!(await indexedDB.databases()).some((d) => d.name === dbName))
      return null;
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(dbName);
      r.onerror = () => reject(r.error);
      r.onsuccess = () => {
        const read = r.result
          .transaction("snapshot")
          .objectStore("snapshot")
          .get("delta-metadata-v1");
        read.onsuccess = () => {
          resolve(read.result?.lastAction?.id);
          r.result.close();
        };
        read.onerror = () => reject(read.error);
      };
    });
  }, name);
}
async function check(page) {
  await page.waitForFunction(
    () => window.__store?.getState().history.past.length === 1,
  );
  await page.goto(url + "/listing-sync");
  await page.waitForFunction(
    () =>
      window.__store?.getState().shopifyCatalog.lastSyncCompletedAtMs === 7 &&
      window.__store.getState().amazonAudit.sellerId === "test-seller" &&
      window.__store.getState().history.past.length === 1 &&
      Object.keys(window.__store.getState().amazonAudit.runs).length === 511,
  );
  const result = await page.evaluate(() => {
    const s = window.__store.getState();
    return [
      s.history.past.length,
      Object.values(s.amazonPreparation.decisions)[0]?.priceGBP,
      Object.keys(s.amazonAudit.observations).length,
      Object.keys(s.amazonAudit.runs).length,
    ];
  });
  assert.deepEqual(result, [1, "15", 1, 511]);
}
await seed();
const browser = await chromium.launch({ headless: true });
try {
  const warm = await browser.newPage();
  await signIn(warm);
  await check(warm);
  await warm.waitForTimeout(350);
  assert.equal(await snapshotID(warm, "dobutsu_actions_db"), "test99");
  await migrate();
  await warm.reload();
  await check(warm);
  assert.equal(
    await snapshotID(
      warm,
      "dobutsu_actions_db:demo-stream-split:test:business",
    ),
    "test99",
  );
  const context = await browser.newContext();
  const cold = await context.newPage();
  await signIn(cold);
  await cold.waitForFunction(
    () => window.__store?.getState().history.past.length === 1,
  );
  assert.equal(
    await cold.evaluate(() => window.__store.getState().amazonAudit.sellerId),
    "",
  );
  await check(cold);
  const other = await context.newPage();
  await other.goto(url + "/listing-sync");
  await check(other);
  await server.withStreams(db, async () => {
    const tx = db.batch();
    server.append(
      tx,
      db,
      "second",
      data("amazonAudit/job", { ...job, id: "second", updatedAt: 17 }),
    );
    await tx.commit();
    await server.createBusinessOnce(db, "tail", {
      ...data("history/add", { field: "qty", from: 1, to: 3 }),
      timestamp: FieldValue.serverTimestamp(),
    });
  });
  for (const page of [warm, cold, other]) {
    await page.waitForFunction(
      () =>
        window.__store.getState().amazonAudit.runs.second &&
        window.__store.getState().history.past.length === 2,
    );
  }
  await cold.waitForTimeout(500);
  await cold.reload();
  await cold.waitForFunction(
    () =>
      window.__store?.getState().amazonAudit.runs.second &&
      window.__store?.getState().history.past.length === 2,
  );
  const outcomes = await cold.evaluate(async () => {
    const { firestore, auth } = await import("/src/lib/firebase.ts");
    const { doc, setDoc, serverTimestamp } =
      await import("/node_modules/firebase/firestore/dist/esm/index.esm.js");
    const event = {
      type: "history/add",
      payload: { field: "price", from: 2, to: 3 },
      timestamp: serverTimestamp(),
      creator: auth.currentUser.uid,
    };
    const tests = [
      ["broadcast", event],
      ["business_inert", event],
      ["diagnostics", event],
      ["amazon_legacy", event],
      ["shopify", event],
      ["business", { ...event, type: "amazonAudit/job" }],
      [
        "business",
        {
          ...event,
          type: "amazonPrepare/draftViewChanged",
          payload: { owner: "wrong" },
        },
      ],
      ["business", { ...event, creator: "wrong" }],
      ["business", event],
    ];
    const outcomes = [];
    for (const [name, fields] of tests) {
      try {
        await setDoc(doc(firestore, name, crypto.randomUUID()), fields);
        outcomes.push("saved");
      } catch (e) {
        outcomes.push(e.code);
      }
    }
    return outcomes;
  });
  assert.deepEqual(outcomes, [...Array(8).fill("permission-denied"), "saved"]);
  for (const page of [warm, cold, other])
    await page.waitForFunction(
      () => window.__store.getState().history.past.length === 3,
    );
  await cold.reload();
  await cold.waitForFunction(
    () =>
      window.__store?.getState().history.past.length === 3 &&
      window.__store.getState().amazonAudit.runs.second &&
      document.querySelector(".sync-status")?.textContent.trim() === "Sync: 0",
  );
  await cold.evaluate(async () => {
    const { firestore, auth } = await import("/src/lib/firebase.ts");
    const { addDoc, collection, disableNetwork, serverTimestamp } =
      await import("/node_modules/firebase/firestore/dist/esm/index.esm.js");
    await disableNetwork(firestore);
    window.pending = addDoc(collection(firestore, "business"), {
      creator: auth.currentUser.uid,
      type: "history/add",
      payload: { field: "price", from: 3, to: 4 },
      timestamp: serverTimestamp(),
    });
  });
  await cold.waitForFunction(
    () =>
      document.querySelector(".sync-status")?.textContent.trim() === "Sync: 1",
  );
  assert.equal(
    await cold.evaluate(() => window.__store.getState().history.past.length),
    3,
  );
  await cold.evaluate(async () => {
    const { firestore } = await import("/src/lib/firebase.ts");
    const { enableNetwork } =
      await import("/node_modules/firebase/firestore/dist/esm/index.esm.js");
    await enableNetwork(firestore);
    await window.pending;
  });
  await cold.waitForFunction(
    () =>
      document.querySelector(".sync-status")?.textContent.trim() ===
        "Sync: 0" && window.__store.getState().history.past.length === 4,
  );
  console.log("Offline write confirmed once after reconnect");
  assert.equal((await db.collection("broadcast").get()).size, 520);
  console.log("Timestamp tie across pages and authorized client writes passed");
  console.log(
    "Legacy conversion, cold and warm starts, concurrent tabs, live tails and reload passed",
  );
  await context.close();
  await warm.close();
  await config.set({ mode: "paused" });
  const splitTail = join(tmp, "split-tail.json");
  const restored = join(tmp, "restored.json");
  bun("scripts/event-streams.ts", "export-split", projectId, splitTail);
  const expected = JSON.parse(readFileSync(splitTail, "utf8"));
  for (let i = 0; i < 2; i++)
    bun(
      "scripts/event-streams.ts",
      "restore-broadcast",
      projectId,
      expected.sha256,
    );
  bun("scripts/event-streams.ts", "export-legacy", projectId, restored);
  assert.deepEqual(
    JSON.parse(readFileSync(restored, "utf8")).collections,
    expected.collections,
  );
  console.log("Rollback, retry and post-cutover tail passed");
} finally {
  await browser.close();
  await db.terminate();
}
