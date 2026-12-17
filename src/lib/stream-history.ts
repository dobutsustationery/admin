import {
  collection,
  query,
  documentId,
  orderBy,
  limit,
  startAfter,
  getDocsFromServer,
  where,
  Timestamp,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { streams, mergeEvents, type Stream } from "./event-streams";
import { getAllCachedActions, type ActionWithId } from "./action-cache";
import { splitEnabled } from "./stream-config";

// Historical readers cannot infer completeness from the startup cache.
export async function readHistory(
  db: Firestore,
  names: readonly Stream[] = streams,
  range?: { start: Date; end: Date },
  type?: string,
) {
  if (!splitEnabled() && !range) return getAllCachedActions();
  const groups = await Promise.all(
    (splitEnabled() ? names : ["broadcast"]).map(async (name) => {
      const result: ActionWithId[] = [];
      let last: QueryDocumentSnapshot | undefined;
      for (;;) {
        const page = await getDocsFromServer(
          query(
            collection(db, name),
            ...(range
              ? [
                  where("timestamp", ">=", Timestamp.fromDate(range.start)),
                  where("timestamp", "<=", Timestamp.fromDate(range.end)),
                ]
              : []),
            ...(type ? [where("type", "==", type)] : []),
            ...(!type
              ? [orderBy("timestamp"), orderBy(documentId())]
              : [orderBy(documentId())]),
            ...(last ? [startAfter(last)] : []),
            limit(500),
          ),
        );
        for (const d of page.docs)
          if (!d.metadata.hasPendingWrites)
            result.push({ ...d.data(), id: d.id } as ActionWithId);
        if (page.size < 500) break;
        last = page.docs[page.docs.length - 1];
      }
      return result;
    }),
  );
  if (type) return groups.flat();
  return [...mergeEvents(groups)];
}
