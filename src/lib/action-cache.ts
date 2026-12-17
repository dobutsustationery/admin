import {
  snapshotState,
  snapshotChanges,
  applySnapshotChanges,
  snapshotPath,
  enclosingSnapshotChanges,
  type SnapshotPatch,
} from "./snapshot-delta";
import { compareEvents } from "./event-streams";
import { cacheScope } from "./stream-config";

const DB_VERSION = 12; // Force-clear snapshots poisoned by older local builds.
const ACTIONS_STORE = "actions";
const SNAPSHOT_STORE = "snapshot";

export interface ActionWithId {
  id: string;
  timestamp: any; // Firestore timestamp or similar
  [key: string]: any;
}

function searchableValue(value: any): any {
  if (value?.type === "document" && value.path && value.firestore)
    return { referencePath: value.path };
  if (Array.isArray(value)) return value.map(searchableValue);
  if (
    value &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  )
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, searchableValue(v)]),
    );
  return value;
}

export function createActionCache(scope = "") {
  const DB_NAME = "dobutsu_actions_db" + (scope ? ":" + scope : "");
  let dbPromise: Promise<IDBDatabase> | null = null;
  let savedState: any;
  let baseActionId = "";
  let savedRevision = 0;
  let snapshotWrites: Promise<void> = Promise.resolve();
  const DELTA_METADATA = "delta-metadata-v1";
  const DELTA_PREFIX = "delta-v1:";
  function openDB(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined" && typeof window === "undefined") {
        // SSR safety
        reject(new Error("IndexedDB not supported in SSR"));
        return;
      }

      const request = (
        typeof window === "undefined" ? indexedDB : window.indexedDB
      ).open(DB_NAME, DB_VERSION);

      request.onerror = (event) => {
        console.error("IDB open error:", event);
        reject(request.error);
      };

      request.onsuccess = (event) => {
        resolve(request.result);
      };

      request.onupgradeneeded = (event) => {
        const db = request.result;
        const tx = request.transaction!;

        // Clear stores on upgrade to ensure fresh replay
        if (db.objectStoreNames.contains(SNAPSHOT_STORE)) {
          tx.objectStore(SNAPSHOT_STORE).clear();
        }
        if (db.objectStoreNames.contains(ACTIONS_STORE)) {
          // Optional: clear actions if we want to re-fetch from source of truth?
          // The user said "cache erasure/refresh".
          // If 'actions' store is just a cache of firestore events, clearing it forces re-fetch if implemented that way.
          // Or if it IS the source of truth for offline...
          // Let's safe side: Just clear Snapshot. The Actions store might be needed if it's the only copy?
          // User: "Replaying the actions is the migration..."
          // If actions are in IDB, we should probably keep them but re-process them.
          // But clearing Snapshot forces reducer to run from initial state + actions.
        }

        // Actions Store
        if (!db.objectStoreNames.contains(ACTIONS_STORE)) {
          const s = db.createObjectStore(ACTIONS_STORE, { keyPath: "id" });
          s.createIndex("timestamp_millis", "_timestamp_millis", {
            unique: false,
          });
        } else {
          const s = tx.objectStore(ACTIONS_STORE);
          if (s.indexNames.contains("timestamp")) {
            s.deleteIndex("timestamp");
          }
          if (!s.indexNames.contains("timestamp_millis")) {
            s.createIndex("timestamp_millis", "_timestamp_millis", {
              unique: false,
            });
          }
        }

        // Snapshot Store (Singleton)
        if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
          db.createObjectStore(SNAPSHOT_STORE, { keyPath: "key" });
        }
      };
    });
    return dbPromise;
  }

  async function getAllCachedActions(): Promise<ActionWithId[]> {
    try {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(ACTIONS_STORE, "readonly");
        const store = tx.objectStore(ACTIONS_STORE);

        // Use the numeric index
        const index = store.index("timestamp_millis");
        const request = index.getAll();

        request.onsuccess = () => {
          resolve(request.result as ActionWithId[]);
        };
        request.onerror = () => {
          reject(request.error);
        };
      });
    } catch (e) {
      console.warn("Failed to get cached actions", e);
      return [];
    }
  }

  async function cacheActions(actions: ActionWithId[]): Promise<void> {
    if (actions.length === 0) return;
    try {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(ACTIONS_STORE, "readwrite");
        const store = tx.objectStore(ACTIONS_STORE);

        actions.forEach((action) => {
          const record = {
            ...action,
            _timestamp_millis: action.timestamp?.seconds
              ? action.timestamp.seconds * 1000 +
                action.timestamp.nanoseconds / 1000000
              : 0,
          };

          try {
            store.put(record);
          } catch (error: any) {
            // Firestore references contain the SDK instance. Store their path
            // in the browser's search index. The event itself stays untouched.
            if (error?.name !== "DataCloneError") throw error;
            store.put(searchableValue(record));
          }
        });

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      console.warn("Failed to cache actions", e);
    }
  }

  async function saveSnapshot(state: any, lastAction: any): Promise<void> {
    const write = async () => {
      const db = await openDB();
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SNAPSHOT_STORE, "readwrite");
        const store = tx.objectStore(SNAPSHOT_STORE);
        const next = snapshotState(state);
        let committed = false;
        let nextBaseId = baseActionId;
        let nextRevision = savedRevision;
        const metadata = store.get(DELTA_METADATA);
        metadata.onsuccess = () => {
          const old = metadata.result;
          if (
            old?.lastAction?.timestamp &&
            (!lastAction?.timestamp ||
              compareEvents(old.lastAction, lastAction) > 0)
          )
            return;
          const fresh =
            !savedState || (old && old.baseActionId !== baseActionId);
          const revision = (old?.revision || 0) + 1;
          nextRevision = revision;
          const patches = fresh ? [] : snapshotChanges(savedState, next);
          const persist = (changed: SnapshotPatch[] = patches) => {
            try {
              if (fresh) {
                nextBaseId = lastAction?.id || "";
                store.put({ key: "current", state: next, lastAction });
              } else {
                for (const patch of changed)
                  store.put({
                    key: DELTA_PREFIX + JSON.stringify(patch.path),
                    ...patch,
                    revision,
                  });
              }
              store.put({
                key: DELTA_METADATA,
                baseActionId: nextBaseId,
                revision,
                lastAction,
              });
              committed = true;
            } catch (error) {
              reject(error);
              tx.abort();
            }
          };
          if (fresh) {
            const keys = store.getAllKeys();
            keys.onsuccess = () => {
              for (const key of keys.result)
                if (typeof key === "string" && key.startsWith(DELTA_PREFIX))
                  store.delete(key);
              persist();
            };
          } else if (old && old.revision !== savedRevision) {
            // Reconcile only entries written by another tab, never reread/clone
            // the full base just because both tabs receive the same broadcast.
            const deltas = store.getAll(
              IDBKeyRange.bound(DELTA_PREFIX, DELTA_PREFIX + "\uffff"),
            );
            deltas.onsuccess = () =>
              persist(
                enclosingSnapshotChanges([
                  ...patches,
                  ...deltas.result
                    .filter(
                      (record: any) =>
                        record.path && record.revision > savedRevision,
                    )
                    .map((record: any) => snapshotPath(next, record.path)),
                ]),
              );
          } else persist();
        };
        tx.oncomplete = () => {
          if (committed) {
            savedState = next;
            baseActionId = nextBaseId;
            savedRevision = nextRevision;
          }
          resolve();
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () =>
          reject(tx.error || new Error("Snapshot transaction aborted"));
      });
    };
    const pending = snapshotWrites.catch(() => {}).then(write);
    snapshotWrites = pending;
    return pending;
  }

  async function loadSnapshot(): Promise<
    { state: any; lastAction: any } | undefined
  > {
    try {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(SNAPSHOT_STORE, "readonly");
        const store = tx.objectStore(SNAPSHOT_STORE);
        const req = store.getAll();
        req.onsuccess = () => {
          const base = req.result.find((r: any) => r.key === "current");
          if (!base?.state) {
            savedState = undefined;
            resolve(undefined);
            return;
          }
          const metadata = req.result.find(
            (r: any) => r.key === DELTA_METADATA,
          );
          // Older tabs can still write full snapshots. Deltas from another base
          // must never be applied to those snapshots.
          const valid =
            metadata && metadata.baseActionId === (base.lastAction?.id || "");
          if (valid)
            applySnapshotChanges(
              base.state,
              req.result
                .filter(
                  (r: any) =>
                    typeof r.key === "string" && r.key.startsWith(DELTA_PREFIX),
                )
                .sort((a: any, b: any) => a.revision - b.revision),
            );
          savedState = snapshotState(base.state);
          baseActionId = base.lastAction?.id || "";
          savedRevision = valid ? metadata.revision : 0;
          resolve({
            ...base,
            state: savedState,
            lastAction: valid ? metadata.lastAction : base.lastAction,
          });
        };
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn("Failed to load snapshot from IDB", e);
      return undefined;
    }
  }
  async function clearActionCache(): Promise<void> {
    try {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction([ACTIONS_STORE, SNAPSHOT_STORE], "readwrite");

        const actionsStore = tx.objectStore(ACTIONS_STORE);
        actionsStore.clear();

        const snapshotStore = tx.objectStore(SNAPSHOT_STORE);
        snapshotStore.clear();

        tx.oncomplete = () => {
          savedState = undefined;
          baseActionId = "";
          savedRevision = 0;
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      console.warn("Failed to clear action cache", e);
    }
  }
  return {
    saveSnapshot,
    loadSnapshot,
    clearActionCache,
    getAllCachedActions,
    cacheActions,
  };
}
const caches = new Map<string, ReturnType<typeof createActionCache>>();
export function streamCache(scope: string) {
  let cache = caches.get(scope);
  if (!cache) {
    cache = createActionCache(scope);
    caches.set(scope, cache);
  }
  return cache;
}
const current = () => streamCache(cacheScope("business"));
export const saveSnapshot = (state: any, lastAction: any) =>
  current().saveSnapshot(state, lastAction);
export const loadSnapshot = () => current().loadSnapshot();
export const cacheActions = (actions: ActionWithId[]) =>
  current().cacheActions(actions);
export const getAllCachedActions = () => current().getAllCachedActions();
export async function clearActionCache() {
  const scopes = new Set([
    "",
    cacheScope("business"),
    cacheScope("shopify"),
    cacheScope("amazon_legacy"),
  ]);
  await Promise.all([...scopes].map((s) => streamCache(s).clearActionCache()));
}
export function getLatestTimestamp(actions: ActionWithId[]): any | null {
  if (actions.length === 0) return null;
  // Assuming sorted
  return actions[actions.length - 1].timestamp;
}
