import {
  collection,
  query,
  documentId,
  orderBy,
  startAfter,
  startAt,
  limit,
  getCountFromServer,
  getDocsFromServer,
  onSnapshot,
  Timestamp,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import {
  compareEvents,
  parts,
  routeEvent,
  type EventKey,
  type ChannelStream,
} from "./event-streams";
import type { ActionWithId } from "./action-cache";

type Input = "business" | ChannelStream;
export interface Listener {
  cursor?: EventKey | null;
  signal: AbortSignal;
  apply: (actions: ActionWithId[], live: boolean) => Promise<void> | void;
  ready: () => Promise<void> | void;
  failed: (error: Error) => void;
  progress?: (loaded: number, total?: number) => void;
  pending?: (count: number) => void;
}
// Resume inside a timestamp tie. The checkpoint document may belong to a
// different stream when the cursor was converted from a broadcast snapshot.
export async function listenStream(
  db: Firestore,
  stream: Input,
  listener: Listener,
) {
  const { signal } = listener;
  const ref = collection(db, stream);
  let cursor = listener.cursor;
  let loaded = 0,
    ready = false;
  let total: number | undefined;
  const ordered = (after = cursor, boundary = false) =>
    query(
      ref,
      orderBy("timestamp"),
      orderBy(documentId()),
      ...(after
        ? [
            boundary
              ? startAt(new Timestamp(...parts(after.timestamp)))
              : startAfter(new Timestamp(...parts(after.timestamp)), after.id),
          ]
        : []),
    );
  function reportProgress() {
    if (signal.aborted || ready) return;
    // Writes can arrive between the count and the live handoff.
    listener.progress?.(loaded, total ? Math.max(loaded, total) : undefined);
  }
  if (listener.progress && !signal.aborted) {
    // Count the uncapped query strictly after the original checkpoint. The
    // first page rereads timestamp ties, but only newer IDs are applied.
    void getCountFromServer(ordered()).then(
      (result) => {
        total = result.data().count;
        reportProgress();
      },
      (error) => {
        if (!signal.aborted && !ready)
          console.warn("Could not count history for " + stream, error);
      },
    );
  }
  async function apply(docs: QueryDocumentSnapshot[]) {
    if (signal.aborted) return;
    const actions = docs.map(
      (d) => ({ ...d.data(), id: d.id }) as ActionWithId,
    );
    let last = cursor;
    for (const a of actions) {
      if (
        !a.timestamp ||
        routeEvent(a.type) !== stream ||
        !a.type ||
        a.type.startsWith("@@") ||
        a.type === "HYDRATE"
      )
        throw Error("Invalid event " + a.id + " in " + stream);
      if (last && compareEvents(last, a) >= 0)
        throw Error("Out of order event " + a.id + " in " + stream);
      last = a;
    }
    if (actions.length) {
      await listener.apply(actions, ready);
      cursor = last;
      loaded += actions.length;
      reportProgress();
    }
  }
  // A server page can include local pending writes. Stop before the first
  // pending item. The listener below will pick it up after confirmation.
  // Re-read the boundary timestamp when resuming. The other stream's last
  // document is a valid fence even when that ID is absent from this stream.
  let after = cursor,
    boundary = true;
  while (!signal.aborted) {
    const page = await getDocsFromServer(
      query(ordered(after, boundary), limit(500)),
    );
    boundary = false;
    const pending = page.docs.findIndex((d) => d.metadata.hasPendingWrites);
    const committed = pending < 0 ? page.docs : page.docs.slice(0, pending);
    await apply(
      committed.filter(
        (d) =>
          !cursor ||
          compareEvents({ id: d.id, timestamp: d.data().timestamp }, cursor) >
            0,
      ),
    );
    if (page.size < 500 || pending >= 0) break;
    const last = page.docs[page.docs.length - 1];
    after = { id: last.id, timestamp: last.data().timestamp };
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (signal.aborted) return;
  // The query starts after the final committed page. Reconnects may emit
  // metadata changes for previously applied documents in that live tail.
  const seen = new Set<string>();
  const pendingIds = new Set<string>();
  let chain = Promise.resolve(),
    rescan = true;
  const stop = onSnapshot(
    ordered(),
    { includeMetadataChanges: true },
    (snap) => {
      if (signal.aborted) return;
      if (listener.pending) {
        for (const c of snap.docChanges({ includeMetadataChanges: true })) {
          if (c.type !== "removed" && c.doc.metadata.hasPendingWrites)
            pendingIds.add(c.doc.id);
          else pendingIds.delete(c.doc.id);
        }
        listener.pending(pendingIds.size);
      }
      if (snap.metadata.fromCache) {
        rescan = true;
        return;
      }
      const all = rescan;
      rescan = false;
      chain = chain
        .then(async () => {
          if (signal.aborted) return;
          if (!ready && snap.metadata.hasPendingWrites) return;
          const incoming = (
            !ready || all
              ? snap.docs
              : snap
                  .docChanges({ includeMetadataChanges: true })
                  .filter((c) => c.type !== "removed")
                  .map((c) => c.doc)
          ).filter((d) => !d.metadata.hasPendingWrites && !seen.has(d.id));
          await apply(incoming);
          for (const d of incoming) seen.add(d.id);
          if (!ready && !signal.aborted) {
            await listener.ready();
            ready = true;
          }
        })
        .catch(listener.failed);
    },
    listener.failed,
  );
  signal.addEventListener("abort", stop, { once: true });
}
