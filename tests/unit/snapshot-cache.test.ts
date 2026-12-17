import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import {
  snapshotChanges,
  snapshotState,
  applySnapshotChanges,
} from "$lib/snapshot-delta";
const cursor = (n: number) => ({
  id: String(n),
  timestamp: { seconds: n, nanoseconds: 0 },
});
const fixture = () => ({
  schemaVersion: 30,
  inventory: {
    idToItem: { a: { qty: 8 }, b: { qty: 9 } },
    orders: { o: { date: new Date("2026-01-01") } },
  },
  amazonAudit: { runs: {}, chunks: {}, observations: { a: { qty: 8 } } },
  syncQueue: { queuedCount: 9 },
  shopifySync: { eventsById: { x: {} } },
});
let cache: typeof import("$lib/action-cache");
beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  vi.stubGlobal("window", { indexedDB: new IDBFactory() });
  cache = await import("$lib/action-cache");
});
async function records() {
  return new Promise<any[]>((resolve, reject) => {
    const r = window.indexedDB.open("dobutsu_actions_db", 12);
    r.onsuccess = () => {
      const db = r.result;
      const req = db.transaction("snapshot").objectStore("snapshot").getAll();
      req.onsuccess = () => {
        resolve(req.result);
        db.close();
      };
      req.onerror = () => reject(req.error);
    };
  });
}
async function legacy(state: any, lastAction: any) {
  return new Promise<void>((resolve, reject) => {
    const r = window.indexedDB.open("dobutsu_actions_db", 12);
    r.onsuccess = () => {
      const db = r.result;
      const t = db.transaction("snapshot", "readwrite");
      t.objectStore("snapshot").put({ key: "current", state, lastAction });
      t.oncomplete = () => {
        resolve();
        db.close();
      };
      t.onerror = () => reject(t.error);
    };
  });
}
describe("incremental snapshot cache", () => {
  it("stores a base once and writes only a changed entity on subsequent saves", async () => {
    const initial = fixture();
    await cache.saveSnapshot(initial, cursor(1));
    const next = {
      ...initial,
      amazonAudit: {
        ...initial.amazonAudit,
        observations: { ...initial.amazonAudit.observations, a: { qty: 7 } },
      },
    };
    await cache.saveSnapshot(next, cursor(2));
    const rows = await records();
    expect(rows.filter((r) => r.key === "current")).toHaveLength(1);
    expect(rows.find((r) => r.key === "current").lastAction.id).toBe("1");
    const deltas = rows.filter((r) => r.path);
    expect(deltas).toHaveLength(1);
    expect(deltas[0].path).toEqual(["amazonAudit", "observations", "a"]);
    expect((await cache.loadSnapshot())?.state).toEqual(snapshotState(next));
    expect((await cache.loadSnapshot())?.lastAction.id).toBe("2");
  });
  it("preserves timestamps, removals and array replacements through hydration", async () => {
    const first = fixture();
    await cache.saveSnapshot(first, cursor(1));
    const second = {
      ...first,
      inventory: {
        ...first.inventory,
        idToItem: { b: first.inventory.idToItem.b },
        orders: { o: { date: new Date("2026-02-01") } },
      },
      amazonAudit: { ...first.amazonAudit, chunks: { r: { 0: "json" } } },
      photos: { selected: ["photo"] },
    };
    await cache.saveSnapshot(second, cursor(2));
    const last = {
      ...second,
      amazonAudit: { ...second.amazonAudit, chunks: {} },
    };
    await cache.saveSnapshot(last, cursor(3));
    const loaded = await cache.loadSnapshot();
    expect(loaded?.state).toEqual(snapshotState(last));
    expect(loaded?.state.inventory.orders.o.date).toBeInstanceOf(Date);
  });
  it("reconciles another tab’s changed paths without cloning the base", async () => {
    const first = fixture();
    await cache.saveSnapshot(first, cursor(1));
    vi.resetModules();
    const otherTab = await import("$lib/action-cache");
    await otherTab.loadSnapshot();
    const second = { ...first, marker: "from-other-tab", foreignOnly: true };
    await otherTab.saveSnapshot(second, cursor(2));
    const third = { ...first, marker: "from-this-tab", more: true };
    await cache.saveSnapshot(third, cursor(3));
    expect((await cache.loadSnapshot())?.state).toEqual(snapshotState(third));
    expect((await cache.loadSnapshot())?.lastAction.id).toBe("3");
    expect(
      (await records()).find((row) => row.key === "current").lastAction.id,
    ).toBe("1");
  });
  it("serializes concurrent saves and never rewinds the checkpoint for an older cursor", async () => {
    const a = fixture();
    await cache.saveSnapshot(a, cursor(1));
    const b = {
        ...a,
        schemaVersion: 30,
        amazonAudit: { ...a.amazonAudit, runs: { x: { count: 1 } } },
      },
      c = {
        ...b,
        amazonAudit: { ...b.amazonAudit, runs: { x: { count: 2 } } },
      };
    await Promise.all([
      cache.saveSnapshot(b, cursor(2)),
      cache.saveSnapshot(c, cursor(3)),
    ]);
    await cache.saveSnapshot(b, cursor(2));
    expect((await cache.loadSnapshot())?.state).toEqual(snapshotState(c));
    expect((await cache.loadSnapshot())?.lastAction.id).toBe("3");
  });
  it("loads and extends an existing legacy snapshot without clearing events or changing versions", async () => {
    const a = fixture();
    await cache.saveSnapshot(a, cursor(1));
    await legacy(a, cursor(10));
    vi.resetModules();
    cache = await import("$lib/action-cache");
    expect((await cache.loadSnapshot())?.lastAction.id).toBe("10");
    const b = {
      ...a,
      amazonAudit: { ...a.amazonAudit, runs: { x: { count: 2 } } },
    };
    await cache.saveSnapshot(b, cursor(11));
    expect((await cache.loadSnapshot())?.state).toEqual(snapshotState(b));
    expect((await cache.loadSnapshot())?.lastAction.id).toBe("11");
  });
  it("ignores incompatible deltas if an older tab replaces the full snapshot", async () => {
    const a = fixture();
    await cache.saveSnapshot(a, cursor(1));
    await cache.saveSnapshot(
      { ...a, inventory: { ...a.inventory, idToItem: { a: { qty: 1 } } } },
      cursor(2),
    );
    const newer = {
      ...a,
      inventory: { ...a.inventory, idToItem: { a: { qty: 20 } } },
    };
    await legacy(newer, cursor(3));
    vi.resetModules();
    cache = await import("$lib/action-cache");
    expect((await cache.loadSnapshot())?.state).toEqual(snapshotState(newer));
    expect((await cache.loadSnapshot())?.lastAction.id).toBe("3");
  });
  it("atomically rolls back a failed write and leaves the previous checkpoint usable", async () => {
    const a = fixture();
    await cache.saveSnapshot(a, cursor(1));
    await expect(
      cache.saveSnapshot({ ...a, bad: () => {} }, cursor(2)),
    ).rejects.toBeDefined();
    expect((await cache.loadSnapshot())?.state).toEqual(snapshotState(a));
    expect((await cache.loadSnapshot())?.lastAction.id).toBe("1");
    await cache.saveSnapshot({ ...a, test: "ok" }, cursor(3));
    expect((await cache.loadSnapshot())?.state.test).toBe("ok");
  });
  it("does not persist transient queue rebuilds", async () => {
    const a = fixture();
    await cache.saveSnapshot(a, cursor(1));
    await cache.saveSnapshot(
      { ...a, syncQueue: { queuedCount: 5 } },
      cursor(2),
    );
    expect((await records()).filter((r) => r.path)).toHaveLength(0);
    expect((await cache.loadSnapshot())?.state.syncQueue).toBeUndefined();
  });
  it("handles parent replacement after earlier child patches", async () => {
    const a = fixture();
    await cache.saveSnapshot(a, cursor(1));
    await cache.saveSnapshot(
      {
        ...a,
        amazonAudit: { ...a.amazonAudit, observations: { a: { qty: 1 } } },
      },
      cursor(2),
    );
    await cache.saveSnapshot({ ...a, amazonAudit: null }, cursor(3));
    expect((await cache.loadSnapshot())?.state.amazonAudit).toBeNull();
  });
  it("plans one changed map entry without serializing untouched data", () => {
    const state = fixture();
    const b = {
      ...state,
      inventory: {
        ...state.inventory,
        idToItem: { ...state.inventory.idToItem, a: { qty: 7 } },
      },
    };
    const patches = snapshotChanges(state, b);
    expect(patches.map((p) => p.path)).toEqual([
      ["inventory", "idToItem", "a"],
    ]);
    expect(
      applySnapshotChanges(structuredClone(snapshotState(state)), patches),
    ).toEqual(snapshotState(b));
  });
});

it("isolates cursors and rejects older saves across tabs even one nanosecond apart", async () => {
  const scope = "project:cutover:business";
  const first = cache.createActionCache(scope),
    other = cache.createActionCache(scope);
  const channel = cache.createActionCache("project:cutover:amazon_legacy");
  const event = (id: string, nanoseconds: number) => ({
    id,
    timestamp: { seconds: 1790000000, nanoseconds },
  });
  await first.saveSnapshot({ value: 1 }, event("z", 10));
  await other.loadSnapshot();
  await first.saveSnapshot({ value: 2 }, event("A", 11));
  await other.saveSnapshot({ value: 3 }, event("z", 10));
  await channel.saveSnapshot({ value: 4 }, event("a", 99));
  expect((await first.loadSnapshot())?.state.value).toBe(2);
  expect((await other.loadSnapshot())?.lastAction.id).toBe("A");
  expect((await channel.loadSnapshot())?.state.value).toBe(4);
});
