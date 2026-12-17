import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { rootReducer } from "$lib/root-reducer";
import {
  compareEvents,
  mergeEvents,
  routeEvent,
  streams,
  type Stream,
} from "$lib/event-streams";
import {
  businessSnapshot,
  channelSnapshot,
  initialChannel,
  installChannel,
  reduceChannel,
} from "$lib/channel-state";
import { parseLayout } from "$lib/stream-config";
import {
  verifyCopy,
  fingerprint,
  stringifyEvents,
  type RecordDoc,
} from "../../scripts/event-streams";
import routes from "../../functions/shared/event-routes.json";
const server = createRequire(import.meta.url)(
  "../../functions/shared/event-streams.cjs",
);
const db = (mode: string) => ({
  doc: () => ({
    get: async () => ({
      data: () => ({ mode, generation: "test", version: 1 }),
    }),
  }),
});
const row = (id: string, nanoseconds = 0, type = "history/add"): RecordDoc => ({
  id,
  timestamp: { _seconds: 1790000000, _nanoseconds: nanoseconds },
  type,
  fields: { a: { integerValue: "7" } },
});
const init = () => rootReducer(undefined, { type: "@@INIT" }, () => {});
describe("split event history", () => {
  it("preserves signed zero in Firestore writes, replay exports and digests", () => {
    const data = { payload: { steps: [{ rotate: -0 }] } };
    const fields = { rotate: { doubleValue: -0 } };
    const request = { writes: [{ update: { fields } }] };
    expect(JSON.parse(stringifyEvents(request))).toStrictEqual(request);
    expect(JSON.parse(stringifyEvents(data))).toStrictEqual(data);
    expect(fingerprint([{ ...row("a"), fields }])).not.toBe(
      fingerprint([{ ...row("a"), fields: { rotate: { doubleValue: 0 } } }]),
    );
    expect(() => stringifyEvents({ value: NaN })).toThrow(/non-finite/);
  });
  it("uses the same routes in concurrent worker invocations and clients", async () => {
    const business = [
      "amazon_order_reconciled",
      "shopify_order_reconciled",
      "etsy_order_reconciled",
      "amazonAudit/map",
      "amazonAudit/imageBaselines",
      "amazonPrepare/decision",
      "amazonPrepare/categoryMapping",
      "amazonPrepare/draftApplied",
      "photoRepair/approved",
      "future/event",
    ];
    await Promise.all(
      ["legacy", "split"].map((mode) =>
        server.withStreams(db(mode), async () => {
          await Promise.resolve();
          for (const [s, types] of Object.entries({ ...routes, business })) {
            if (!Array.isArray(types)) continue;
            for (const t of types) {
              expect(routeEvent(t)).toBe(s);
              expect(server.collectionFor(t)).toBe(
                mode === "legacy" ? "broadcast" : s,
              );
            }
          }
        }),
      ),
    );
    expect(parseLayout(undefined, "p").mode).toBe("legacy");
    expect(() => parseLayout({ mode: "paused" }, "p")).toThrow();
    await expect(
      server.withStreams(db("paused"), () => true),
    ).rejects.toThrow();
  });
  it("orders tied timestamps by UTF-8 including differences smaller than a millisecond", () => {
    const rows = [
      row("a", 9),
      row("Z", 9),
      row("A", 10),
      row("💌", 9),
      row("\uE000", 9),
    ];
    expect(rows.sort(compareEvents).map((r) => r.id)).toEqual([
      "Z",
      "a",
      "\uE000",
      "💌",
      "A",
    ]);
    expect([
      ...mergeEvents([
        [rows[0], rows[3]],
        [rows[1], rows[2], rows[4]],
      ]),
    ]).toEqual(rows);
    expect(() => [...mergeEvents([[row("a"), row("a", 3)]])]).toThrow();
    expect(() => [...mergeEvents([[row("z"), row("a")]])]).toThrow();
    expect(() => [...mergeEvents([[row("a", -1)]])]).toThrow();
  });
  it("detects omission, mutation, reversal, duplication, and a wrong destination", () => {
    const a = row("a"),
      b = row("b");
    const dest = new Map<string, Stream>([
      ["a", "business"],
      ["b", "business"],
    ]);
    const check = (items: RecordDoc[], stream: Stream = "business") =>
      verifyCopy([a, b], new Map([[stream, items]]), dest);
    check([a, b]);
    const changed = { ...a, fields: { a: { doubleValue: 7 } } };
    expect(fingerprint([a])).not.toBe(fingerprint([changed]));
    for (const bad of [[a], [b, a], [a, b, b], [changed, b]])
      expect(() => check(bad)).toThrow();
    expect(() => check([a, b], "business_inert")).toThrow();
    expect(() => check([a, b], "amazon_legacy")).toThrow();
    expect(new Set(streams).size).toBe(streams.length);
  });
  it("keeps user choices during an Amazon restore and never advances inventory for a channel event", () => {
    const start = init(),
      sellerId = "one",
      marketplaceId = "A1F83G8C2ARO7P";
    const decision = {
      type: "amazonPrepare/decision",
      payload: { sellerId, itemKey: "a", decision: { priceGBP: "9" } },
    };
    const job = {
      type: "amazonPrepare/job",
      payload: { sellerId, id: "job", revision: 1, updatedAt: 1 },
    };
    const chunks = [
      {
        type: "amazonAudit/response",
        payload: {
          responseId: "r",
          sellerId,
          marketplaceId,
          chunks: 1,
          at: 123,
          status: 200,
        },
      },
      {
        type: "amazonAudit/chunk",
        payload: {
          responseId: "r",
          index: 0,
          json: JSON.stringify({ items: [{ sku: "a" }] }),
        },
      },
      job,
    ];
    const changed = rootReducer(start, decision);
    const part = chunks.reduce(
      (s, a) => reduceChannel(s, "amazon_legacy", a),
      initialChannel("amazon_legacy"),
    );
    const complete = installChannel(changed, "amazon_legacy", part);
    expect(complete.amazonPreparation.decisions).toBe(
      changed.amazonPreparation.decisions,
    );
    expect(complete.inventory).toBe(changed.inventory);
    expect(Object.keys(complete.amazonAudit.observations)).toHaveLength(1);
    expect(businessSnapshot(complete)).toEqual(businessSnapshot(changed));
    expect(channelSnapshot(complete, "amazon_legacy")).toEqual(part);
    expect(complete).toEqual(
      [...chunks, decision].reduce((s, a) => rootReducer(s, a), start),
    );
    expect(rootReducer(complete, { type: "shopify_api_log" })).toBe(complete);
    expect(() => reduceChannel(part, "amazon_legacy", decision)).toThrow();
  });
});
