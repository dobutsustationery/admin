import { compareEvents } from "./event-streams";

// Upgrade only the new channel's facts, preserving the full-log resume cursor.
// Old builds can consume unknown events and save a snapshot past them.
export function recoverAmazonOrderEvents(
  store: { dispatch: (action: any) => any },
  events: { id: string; [key: string]: any }[],
) {
  const ordered = [...events].sort((a, b) =>
    compareEvents(
      { id: a.id, timestamp: a.timestamp },
      { id: b.id, timestamp: b.timestamp },
    ),
  );
  for (const event of ordered) {
    if (event.type !== "amazon_order_reconciled") continue;
    const { id, ...action } = event;
    // Never move snapshotMetadata backwards to a recovered event's ID.
    store.dispatch({ ...action, recoveredEventId: id });
  }
  store.dispatch({ type: "amazon_orders_recovered" });
}
