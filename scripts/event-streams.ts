// Firestore REST preserves integer vs double, timestamps, references and bytes.
// The decoded export is for Redux. Only typed fields are ever copied.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import {
  compareEvents,
  mergeEvents,
  routeEvent,
  streams,
  routingVersion,
  type Stream,
} from "../src/lib/event-streams";

function timestamp(value: string) {
  const ms = Date.parse(value);
  const fraction = value.match(/\.(\d+)/)?.[1] || "";
  if (!Number.isFinite(ms) || !value.endsWith("Z"))
    throw Error("Malformed Firestore timestamp");
  return {
    _seconds: Math.floor(ms / 1000),
    _nanoseconds: Number(fraction.padEnd(9, "0")),
  };
}
function decode(value: any): any {
  if (value.mapValue) return decodeMap(value.mapValue.fields || {});
  if (value.arrayValue) return (value.arrayValue.values || []).map(decode);
  if (value.timestampValue) return timestamp(value.timestampValue);
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("nullValue" in value) return null;
  return Object.values(value)[0];
}
function decodeMap(fields: any) {
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, decode(v)]),
  );
}
function canonical(x: any): any {
  if (Array.isArray(x)) return x.map(canonical);
  if (x && typeof x === "object")
    return Object.fromEntries(
      Object.keys(x)
        .sort()
        .map((k) => [k, canonical(x[k])]),
    );
  return x;
}
export type RecordDoc = {
  id: string;
  timestamp: any;
  type: string;
  fields: any;
};
// Firestore preserves the sign of a zero double. Plain JSON.stringify turns
// a -0 rotation into 0 in both the replay backup and the REST commit body.
export function stringifyEvents(value: unknown) {
  return JSON.stringify(value, (_, v) => {
    if (Object.is(v, -0))
      return (JSON as JSON & { rawJSON(text: string): unknown }).rawJSON(
        "-0.0",
      );
    if (typeof v === "number" && !Number.isFinite(v))
      throw Error("Cannot export a non-finite number in a JSON replay");
    return v;
  });
}
export function fingerprint(rows: RecordDoc[]) {
  const hash = createHash("sha256");
  for (const { id, fields } of rows) {
    const data = Buffer.from(stringifyEvents([id, canonical(fields)]));
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    hash.update(length).update(data);
  }
  return hash.digest("hex");
}
function verifyDestination(doc: RecordDoc, stream: Stream) {
  const route = routeEvent(doc.type);
  if (stream !== route && stream !== route + "_inert")
    throw Error("Misrouted event " + doc.id);
}
export function verifyCopy(
  source: RecordDoc[],
  groups: Map<Stream, RecordDoc[]>,
  destinations: Map<string, Stream>,
) {
  for (const [s, docs] of groups)
    for (const d of docs) {
      verifyDestination(d, s);
      if (destinations.get(d.id) !== s)
        throw Error("Unexpected destination for " + d.id);
    }
  let index = 0;
  for (const row of mergeEvents([...groups.values()])) {
    const expected = source[index++];
    if (
      !expected ||
      expected.id !== row.id ||
      !isDeepStrictEqual(expected.fields, row.fields)
    )
      throw Error("Copy mismatch at " + row.id);
  }
  if (index !== source.length) throw Error("Incomplete event copy");
}
export function connect(project: string) {
  if (!/^[a-z][a-z0-9-]+$/.test(project)) throw Error("Supply a project ID");
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const url = host ? "http://" + host : "https://firestore.googleapis.com";
  const root = "projects/" + project + "/databases/(default)/documents";
  const configName = root + "/event_stream_config/current";
  const auth = host
    ? null
    : import("googleapis").then(
        ({ google }) =>
          new google.auth.GoogleAuth({
            scopes: ["https://www.googleapis.com/auth/datastore"],
          }),
      );
  async function api(path: string, body?: any) {
    const token = auth ? await (await auth).getAccessToken() : "owner";
    const res = await fetch(url + "/v1/" + root + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? stringifyEvents(body) : undefined,
    });
    if (!res.ok)
      throw Error("Firestore " + res.status + " on " + path.split("?")[0]);
    return res.json() as Promise<any>;
  }
  async function boundary() {
    const [config] = await api(":batchGet", { documents: [configName] });
    if (!config.readTime) throw Error("Missing read boundary");
    return {
      time: config.readTime,
      mode: config.found ? decodeMap(config.found.fields).mode : "legacy",
      update: config.found?.updateTime,
    };
  }
  async function read(stream: Stream | "broadcast", time: string) {
    const rows: RecordDoc[] = [];
    let last = "";
    for (;;) {
      const page = await api(":runQuery", {
        readTime: time,
        structuredQuery: {
          from: [{ collectionId: stream }],
          orderBy: [
            { field: { fieldPath: "__name__" }, direction: "ASCENDING" },
          ],
          ...(last
            ? { startAt: { values: [{ referenceValue: last }], before: false } }
            : {}),
          limit: 400,
        },
      });
      const batch = page.filter((v: any) => v.document);
      for (const { document: doc } of batch) {
        const id = doc.name.split("/").pop(),
          fields = doc.fields;
        if (!fields?.type?.stringValue || !fields.timestamp?.timestampValue)
          throw Error("Invalid event " + id);
        rows.push({
          id,
          type: fields.type.stringValue,
          timestamp: timestamp(fields.timestamp.timestampValue),
          fields,
        });
      }
      if (batch.length < 400) break;
      last = batch[batch.length - 1].document.name;
    }
    return rows.sort(compareEvents);
  }
  async function readSplit(time: string) {
    const result = new Map<Stream, RecordDoc[]>();
    for (const s of streams) {
      const rows = await read(s, time);
      for (const row of rows) verifyDestination(row, s);
      result.set(s, rows);
    }
    return result;
  }
  async function copy(
    rows: RecordDoc[],
    destination: (row: RecordDoc) => string,
    update: string,
  ) {
    let writes: any[] = [],
      bytes = 0;
    async function flush() {
      if (!writes.length) return;
      const check = await boundary();
      if (check.mode !== "paused" || check.update !== update)
        throw Error("Pause changed during copy");
      await api(":commit", { writes });
      writes = [];
      bytes = 0;
    }
    for (const row of rows) {
      const write = {
        update: {
          name: root + "/" + destination(row) + "/" + row.id,
          fields: row.fields,
        },
        currentDocument: { exists: false },
      };
      const size = Buffer.byteLength(stringifyEvents(write));
      if (writes.length >= 200 || bytes + size > 5_000_000) await flush();
      writes.push(write);
      bytes += size;
    }
    await flush();
  }
  return { boundary, read, readSplit, copy };
}
function matchManifest(source: RecordDoc[], manifest: any, backup: Buffer) {
  if (
    manifest.routingVersion !== routingVersion ||
    manifest.errors !== 0 ||
    createHash("sha256").update(backup).digest("hex") !== manifest.backupSha256
  )
    throw Error("Use a verified split manifest and matching backup");
  const rows = JSON.parse(backup.toString()).collections.broadcast.documents;
  const docs = new Map(rows.map((d: any) => [d.id, d.data]));
  if (rows.length !== source.length || docs.size !== source.length)
    throw Error("Source count changed");
  const target = new Map<string, Stream>();
  const inert = {
    business: new Set(manifest.inert.business),
    shopify: new Set(manifest.inert.shopify),
  };
  for (const row of source) {
    if (!isDeepStrictEqual(docs.get(row.id), decodeMap(row.fields)))
      throw Error("Source changed at " + row.id);
    const name = routeEvent(row.type);
    target.set(
      row.id,
      (name === "business" || name === "shopify") && inert[name].has(row.id)
        ? name === "business"
          ? "business_inert"
          : "shopify_inert"
        : name,
    );
  }
  for (const s of streams)
    if (
      [...target.values()].filter((v) => v === s).length !== manifest.counts[s]
    )
      throw Error("Manifest count mismatch for " + s);
  return target;
}
export async function migrate(
  db: ReturnType<typeof connect>,
  manifest: any,
  backup: Buffer,
  write: boolean,
) {
  const b = await db.boundary();
  if (b.mode !== "paused")
    throw Error("Migration requires paused mode and drained writers");
  const source = await db.read("broadcast", b.time);
  const target = matchManifest(source, manifest, backup);
  let groups = await db.readSplit(b.time);
  if (write) {
    const existing = new Map<string, RecordDoc>();
    for (const [s, list] of groups)
      for (const row of list) {
        if (target.get(row.id) !== s || existing.has(row.id))
          throw Error("Conflict at " + row.id);
        existing.set(row.id, row);
      }
    const missing = source.filter((d) => {
      const old = existing.get(d.id);
      if (old && !isDeepStrictEqual(old.fields, d.fields))
        throw Error("Conflict at " + d.id);
      return !old;
    });
    await db.copy(missing, (d) => target.get(d.id)!, b.update);
    const end = await db.boundary();
    if (
      end.update !== b.update ||
      end.mode !== "paused" ||
      fingerprint(await db.read("broadcast", end.time)) !== fingerprint(source)
    )
      throw Error("Source changed during migration");
    groups = await db.readSplit(end.time);
  }
  verifyCopy(source, groups, target);
  return {
    merged: fingerprint(source),
    collections: Object.fromEntries(
      [...groups].map(([s, rows]) => [
        s,
        { count: rows.length, sha256: fingerprint(rows) },
      ]),
    ),
  };
}
// Restore only missing post-cutover documents. Neither layout is deleted,
// overwritten, or activated by this command.
export async function restoreBroadcast(
  db: ReturnType<typeof connect>,
  expectedDigest: string,
) {
  const b = await db.boundary();
  if (b.mode !== "paused") throw Error("Rollback requires paused mode");
  const current = await db.read("broadcast", b.time);
  const groups = await db.readSplit(b.time);
  const merged = [...mergeEvents([...groups.values()])];
  if (!merged.length || fingerprint(merged) !== expectedDigest)
    throw Error("Split history changed since export");
  const index = new Map(merged.map((row) => [row.id, row]));
  for (const old of current) {
    if (!isDeepStrictEqual(index.get(old.id)?.fields, old.fields))
      throw Error("Rollback conflict at " + old.id);
    index.delete(old.id);
  }
  await db.copy([...index.values()], () => "broadcast", b.update);
  const end = await db.boundary();
  if (end.update !== b.update || end.mode !== "paused")
    throw Error("Pause changed during rollback");
  const restored = await db.read("broadcast", end.time);
  if (
    fingerprint(restored) !== expectedDigest ||
    !isDeepStrictEqual(restored, merged)
  )
    throw Error("Rollback verification failed");
  const fresh = await db.readSplit(end.time);
  if (fingerprint([...mergeEvents([...fresh.values()])]) !== expectedDigest)
    throw Error("Split history changed during rollback");
  return {
    restored: index.size,
    count: restored.length,
    sha256: expectedDigest,
  };
}

export async function exportHistory(
  db: ReturnType<typeof connect>,
  split: boolean,
  path: string,
) {
  const b = await db.boundary();
  if (b.mode !== "paused" && b.mode !== (split ? "split" : "legacy"))
    throw Error("Wrong source for current mode");
  const groups = split
    ? await db.readSplit(b.time)
    : new Map([["broadcast", await db.read("broadcast", b.time)]]);
  const rows = [...mergeEvents([...groups.values()])];
  const output = {
    readTime: b.time,
    sha256: fingerprint(rows),
    collections: {
      broadcast: {
        documents: rows.map((row) => ({
          id: row.id,
          data: decodeMap(row.fields),
        })),
      },
    },
  };
  writeFileSync(path, stringifyEvents(output), { flag: "wx", mode: 0o600 });
  return { readTime: b.time, sha256: output.sha256, count: rows.length };
}
if (import.meta.main) {
  const [op, project, path, backup] = process.argv.slice(2);
  if (
    ![
      "export-legacy",
      "export-split",
      "copy",
      "verify",
      "restore-broadcast",
    ].includes(op) ||
    !project ||
    !path
  )
    throw Error(
      "Usage: export-legacy|export-split PROJECT NEW_FILE or copy|verify PROJECT MANIFEST [BACKUP] or restore-broadcast PROJECT VERIFIED_SPLIT_DIGEST",
    );
  const db = connect(project);
  if (op === "restore-broadcast") console.log(await restoreBroadcast(db, path));
  else if (op.startsWith("export-"))
    console.log(await exportHistory(db, op === "export-split", path));
  else {
    const manifest = JSON.parse(readFileSync(path, "utf8"));
    console.log(
      await migrate(
        db,
        manifest,
        readFileSync(backup || manifest.backup),
        op === "copy",
      ),
    );
  }
}
