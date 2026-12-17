import routes from "../../functions/shared/event-routes.json";

export const routingVersion = routes.version;
export const channels = ["amazon_legacy", "shopify"] as const;
export type ChannelStream = (typeof channels)[number];
export const activeStreams = ["business", ...channels] as const;
export const streams = [
  ...activeStreams,
  "diagnostics",
  "business_inert",
  "shopify_inert",
] as const;
export type Stream = (typeof streams)[number];
const destinations = new Map<string, ChannelStream | "diagnostics">();
for (const stream of [...channels, "diagnostics"] as const)
  for (const type of routes[stream]) destinations.set(type, stream);

// Only the one-time historical classifier can send events to an inert collection.
export const routeEvent = (type: string) =>
  destinations.get(type) ?? "business";

export interface EventKey {
  id: string;
  timestamp: any;
}
export function parts(ts: any): [number, number] {
  const s = ts?.seconds ?? ts?._seconds,
    n = ts?.nanoseconds ?? ts?._nanoseconds;
  if (!Number.isSafeInteger(s) || !Number.isInteger(n) || n < 0 || n >= 1e9)
    throw Error("Invalid event timestamp");
  return [s, n];
}
const encoder = new TextEncoder();
export function compareIds(a: string, b: string) {
  if (a === b) return 0;
  const x = encoder.encode(a),
    y = encoder.encode(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++)
    if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}
export function compareEvents(a: EventKey, b: EventKey) {
  const [s, n] = parts(a.timestamp),
    [t, m] = parts(b.timestamp);
  return s - t || n - m || compareIds(a.id, b.id);
}
export function* mergeEvents<T extends EventKey>(
  groups: readonly (readonly T[])[],
) {
  const offsets = groups.map(() => 0);
  const seen = new Set<string>();
  let last: T | undefined;
  while (true) {
    let winner = -1,
      value: T | undefined;
    groups.forEach((list, i) => {
      const head = list[offsets[i]];
      if (head && (!value || compareEvents(head, value) < 0)) {
        value = head;
        winner = i;
      }
    });
    if (!value) return;
    parts(value.timestamp);
    if (
      !value.id ||
      seen.has(value.id) ||
      (last && compareEvents(last, value) >= 0)
    )
      throw Error("Invalid, duplicate or out-of-order event " + value.id);
    seen.add(value.id);
    offsets[winner]++;
    last = value;
    yield value;
  }
}
