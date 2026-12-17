import type { Firestore } from "firebase/firestore";
import { streamCache } from "./action-cache";
import { cacheScope } from "./stream-config";
import { CURRENT_SCHEMA_VERSION } from "./schema-version";
import { channelSnapshot } from "./channel-state";
import type { ChannelStream } from "./event-streams";
import { listenStream } from "./stream-listener";
import { store } from "./store";

export function requiredChannels(path: string): ChannelStream[] {
  if (path === "/listing-sync") return ["shopify", "amazon_legacy"];
  if (/^\/shopify-listings(\/|$)/.test(path)) return ["shopify"];
  if (/^\/amazon-(listings|categories)(\/|$)/.test(path))
    return ["amazon_legacy"];
  return [];
}
export async function loadChannel(
  db: Firestore,
  channel: ChannelStream,
  signal: AbortSignal,
  ready: () => void,
  failed: (e: Error) => void,
) {
  const cache = streamCache(cacheScope(channel));
  const snapshot = (window as any).__SKIP_IDB_HYDRATION__
    ? undefined
    : await cache.loadSnapshot();
  if (signal.aborted) return;
  const valid =
    snapshot?.state?.schemaVersion === CURRENT_SCHEMA_VERSION &&
    snapshot?.lastAction;
  let cursor = valid ? snapshot?.lastAction : null;
  const worker = new Worker(new URL("./channel-worker.ts", import.meta.url), {
    type: "module",
  });
  let timer: ReturnType<typeof setTimeout>;
  signal.addEventListener(
    "abort",
    () => {
      worker.terminate();
      clearTimeout(timer);
    },
    { once: true },
  );
  // One request at a time, with backpressure between Firestore pages.
  function send(data: Record<string, unknown>) {
    return new Promise<any>((resolve, reject) => {
      worker.onmessage = (e) => resolve(e.data);
      worker.onerror = (e) =>
        reject(Error(e.message || "Channel worker failed"));
      worker.postMessage({ channel, ...data });
    });
  }
  function save() {
    const part = channelSnapshot(store.getState(), channel);
    cache
      .saveSnapshot({ part, schemaVersion: CURRENT_SCHEMA_VERSION }, cursor)
      .catch(console.warn);
  }
  await send({ snapshot: valid ? snapshot?.state.part : null });
  await listenStream(db, channel, {
    signal,
    cursor,
    failed,
    async apply(events, live) {
      if (live) {
        for (const a of events) store.dispatch(a as any);
        clearTimeout(timer);
        timer = setTimeout(save, 300);
      } else await send({ events });
      const { id, timestamp } = events[events.length - 1];
      cursor = { id, timestamp };
    },
    async ready() {
      const { part } = await send({});
      worker.terminate();
      if (signal.aborted) return;
      store.dispatch({ type: "@@streams/restore", channel, payload: part });
      save();
      ready();
    },
  });
}
