import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { rootReducer } from "../src/lib/root-reducer";
import {
  businessSnapshot,
  channelSnapshot,
  initialChannel,
  reduceChannel,
  installChannel,
} from "../src/lib/channel-state";
import {
  channels,
  compareEvents,
  mergeEvents,
  routeEvent,
  routingVersion,
  streams,
  type Stream,
} from "../src/lib/event-streams";

// Equality is deliberately stricter for archival than for state comparison.
// A change in property order can affect subsequent Object.values() calls.
export function identical(a: any, b: any): boolean {
  if (Object.is(a, b)) return true;
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)
  )
    return false;
  if (a instanceof Date) return a.getTime() === b.getTime();
  if (!Array.isArray(a) && Object.getPrototypeOf(a) !== Object.prototype)
    return false;
  const keys = Object.keys(a),
    other = Object.keys(b);
  return (
    keys.length === other.length &&
    keys.every((k, i) => k === other[i] && identical(a[k], b[k]))
  );
}
const sha = (bytes: any) => createHash("sha256").update(bytes).digest("hex");
function assertState(label: string, expected: any, actual: any) {
  const keys = [
    ...new Set([...Object.keys(expected), ...Object.keys(actual)]),
  ].filter((k) => !isDeepStrictEqual(expected[k], actual[k]));
  if (keys.length || !isDeepStrictEqual(expected, actual))
    throw Error(label + " diverged in " + keys.join(", "));
}
export async function checkSplit(base: string, file: string, dir: string) {
  mkdirSync(dir, { recursive: true });
  const run = mkdtempSync(join(dir, "split-"));
  const commit = execFileSync(
    "git",
    ["rev-parse", "--verify", base + "^{commit}"],
    { encoding: "utf8" },
  ).trim();
  const archive = execFileSync(
    "git",
    ["archive", commit, "src/lib", "functions/shared"],
    { maxBuffer: 32 << 20 },
  );
  execFileSync("tar", ["-xf", "-", "-C", run], { input: archive });
  const original = (await import(join(run, "src/lib/root-reducer.ts")))
    .rootReducer;
  const report = console.log.bind(console),
    noop = () => {};
  const start = performance.now();
  const bytes = readFileSync(file);
  const documents = JSON.parse(bytes.toString()).collections.broadcast
    .documents;
  const events = documents
    .map(({ data, id }: any) => ({ ...data, id }))
    .sort(compareEvents);
  if (!events.length) throw Error("Empty backup");
  const groups = Object.fromEntries(streams.map((s) => [s, []])) as Record<
    Stream,
    any[]
  >;
  const histogram: Record<string, Record<string, number>> = {};
  const init = { type: "@@INIT" };
  let state = original(undefined, init, noop);
  report("Checking", run, events.length, "events");
  const old = { ...console };
  console.log =
    console.warn =
    console.error =
    console.info =
    console.debug =
      noop;
  let event: any;
  try {
    for (const a of events) {
      event = a;
      const before = state;
      state = original(state, a, noop);
      let destination: Stream = routeEvent(a.type);
      if (
        (destination === "business" || destination === "shopify") &&
        identical(before, state) &&
        isDeepStrictEqual(before, state)
      )
        destination =
          destination === "business" ? "business_inert" : "shopify_inert";
      if (destination === "diagnostics" && !identical(before, state))
        throw Error("Diagnostic affected state");
      groups[destination].push(a);
      const row = (histogram[a.type] ??= {});
      row[destination] = (row[destination] || 0) + 1;
    }
    let i = 0;
    for (const a of mergeEvents(Object.values(groups)))
      if (a !== events[i++]) throw Error("Merge mismatch at " + i);
    if (i !== events.length) throw Error("Incomplete merge");
    const counts = Object.fromEntries(
      streams.map((s) => [s, groups[s].length]),
    );
    report("Partition and merge passed", JSON.stringify(counts));
    function replay(input: any[], s = rootReducer(undefined, init, noop)) {
      for (const a of input) {
        event = a;
        s = rootReducer(s, a, noop);
      }
      return s;
    }
    assertState("full working tree", state, replay(events));
    report("Full working tree replay passed");
    const business = replay(groups.business);
    assertState(
      "business",
      businessSnapshot(state),
      businessSnapshot(business),
    );
    let combined = business,
      reverse = rootReducer(undefined, init, noop);
    for (const c of channels) {
      assertState(
        c + " empty",
        initialChannel(c),
        channelSnapshot(business, c),
      );
      let part = initialChannel(c);
      for (const a of groups[c]) {
        event = a;
        part = reduceChannel(part, c, a);
      }
      assertState(c, channelSnapshot(state, c), part);
      combined = installChannel(combined, c, part);
    }
    assertState("worker restore", state, combined);
    assertState(
      "business first",
      state,
      replay(groups.shopify, replay(groups.amazon_legacy, business)),
    );
    report("Isolated streams and business-first replay passed");
    reverse = replay(groups.amazon_legacy, replay(groups.shopify, reverse));
    assertState(
      "channel isolation",
      businessSnapshot(rootReducer(undefined, init, noop)),
      businessSnapshot(reverse),
    );
    assertState("business last", state, replay(groups.business, reverse));
    const manifest = {
      base: commit,
      head: "working-tree",
      backup: file,
      backupSha256: sha(bytes),
      routingVersion,
      counts,
      histogram,
      inert: {
        business: groups.business_inert.map((a) => a.id),
        shopify: groups.shopify_inert.map((a) => a.id),
      },
      keys: Object.keys(state),
      errors: 0,
      elapsedSeconds: (performance.now() - start) / 1000,
    };
    const path = join(run, "manifest.json");
    writeFileSync(path, JSON.stringify(manifest, null, 2), { mode: 0o600 });
    report("All checks passed", path, manifest.elapsedSeconds);
  } catch (e) {
    throw new Error(
      "Split check failed near " +
        event?.id +
        " (" +
        event?.type +
        "): " +
        String(e),
    );
  } finally {
    Object.assign(console, old);
  }
}
