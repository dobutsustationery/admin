import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const { createWorker, needsReadback, validateRequest, JOBS, REQUESTS } =
  createRequire(import.meta.url)(
    "../../functions/shared/amazon-audit-worker.cjs",
  );
// Transactional in-memory adapter: writes commit together, and transaction reads
// are serialized. This permits deterministic crash and overlapping-worker tests.
function database() {
  const docs = new Map<string, any>();
  let gate = Promise.resolve(),
    rejectCommit = false;
  const ref = (path: string): any => ({
    path,
    id: path.split("/").at(-1),
    get: async () => snap(path),
  });
  const snap = (path: string): any => ({
    exists: docs.has(path),
    data: () => structuredClone(docs.get(path)),
    ref: ref(path),
    id: path.split("/").at(-1),
  });
  const db: any = {
    collection: (name: string) => ({
      doc: (id: string) => ref(`${name}/${id}`),
      where: (_field: string, _op: string, value: number) => ({
        limit: (n: number) => ({
          get: async () => ({
            docs: [...docs.entries()]
              .filter(([p, d]) => p.startsWith(name + "/") && d.dueAt <= value)
              .slice(0, n)
              .map(([p]) => snap(p)),
          }),
        }),
      }),
    }),
    runTransaction: async (fn: any) => {
      const previous = gate;
      let release: any;
      gate = new Promise((r) => (release = r));
      await previous;
      const writes: any[] = [];
      try {
        const result = await fn({
          get: async (r: any) => snap(r.path),
          create: (r: any, d: any) => {
            if (docs.has(r.path)) throw Error("exists");
            writes.push([r.path, d]);
          },
          set: (r: any, d: any) => writes.push([r.path, d]),
          update: (r: any, d: any) =>
            writes.push([r.path, { ...docs.get(r.path), ...d }]),
        });
        if (rejectCommit) {
          rejectCommit = false;
          throw Error("crash before commit");
        }
        for (const [p, d] of writes) docs.set(p, structuredClone(d));
        return result;
      } finally {
        release();
      }
    },
  };
  return { db, docs, failNextCommit: () => (rejectCommit = true), ref };
}
const config = { sellerId: "seller", marketplaceId: "A1F83G8C2ARO7P" };
const accepted = { sku: "sku", summaries: [{ status: ["BUYABLE"] }] };
const ok = (data: any) => ({ ok: true, status: 200, data });
function setup(read: any) {
  const mem = database();
  let time = 1000;
  const w = createWorker({
    db: mem.db,
    getConfig: () => config,
    getToken: async () => "token",
    read,
    now: () => time,
  });
  return { ...mem, w, setTime: (t: number) => (time = t) };
}
describe("durable Amazon audit worker", () => {
  it("validates scope and bounded read requests", () => {
    expect(() =>
      validateRequest({ creator: "x", marketplaceId: "US", mode: "catalogue" }),
    ).toThrow();
    expect(() =>
      validateRequest({
        creator: "x",
        marketplaceId: config.marketplaceId,
        mode: "selected",
        skus: Array(101).fill("x"),
      }),
    ).toThrow();
    expect(
      validateRequest({
        creator: "x",
        marketplaceId: config.marketplaceId,
        mode: "selected",
        skus: ["x", "x"],
      }),
    ).toEqual(["x"]);
  });
  it("continues pagination after restart, and duplicate triggers do not restart work", async () => {
    const cursors: string[] = [];
    const s = setup(async ({ cursor }: any) => {
      cursors.push(cursor);
      return cursor
        ? ok({ items: [{ ...accepted, sku: "second" }] })
        : ok({ items: [accepted], pagination: { nextToken: "next" } });
    });
    const request = {
      creator: "u",
      marketplaceId: config.marketplaceId,
      mode: "catalogue",
      skus: [],
    };
    s.docs.set(`${REQUESTS}/req`, request);
    await s.w.enqueue("req", request);
    await s.w.tick();
    await s.w.enqueue("req", request);
    s.setTime(3000);
    await s.w.tick();
    expect(cursors).toEqual(["", "next"]);
    const job = [...s.docs.entries()].find(([p]) =>
      p.startsWith(JOBS + "/"),
    )![1];
    expect(job).toMatchObject({ status: "complete", page: 2, count: 2 });
    expect(
      [...s.docs.values()].filter((d) => d.type === "amazonAudit/response"),
    ).toHaveLength(2);
  });
  it("leases prevent concurrent duplicate reads, and retries recover an interrupted atomic commit", async () => {
    let calls = 0;
    let finish: any;
    const s = setup(async () => {
      calls++;
      await new Promise((r) => (finish = r));
      return ok(accepted);
    });
    await s.w.enqueueSku("write", "u", "sku");
    const path = [...s.docs.keys()].find((p) => p.startsWith(JOBS + "/"))!;
    const first = s.w.step(s.ref(path));
    while (!finish) await new Promise((r) => setTimeout(r, 0));
    await s.w.step(s.ref(path));
    expect(calls).toBe(1);
    s.failNextCommit();
    finish();
    await expect(first).rejects.toThrow("crash");
    expect(
      [...s.docs.values()].filter((d) => d.type === "amazonAudit/response"),
    ).toHaveLength(0);
    s.setTime(250000);
    const second = s.w.step(s.ref(path));
    finish = undefined;
    while (!finish) await new Promise((r) => setTimeout(r, 0));
    finish();
    await second;
    expect(calls).toBe(2);
    expect(s.docs.get(path).status).toBe("complete");
  });
  it("backs off 429 and stops after persistent errors without marking coverage complete", async () => {
    const s = setup(async () => ({
      status: 429,
      ok: false,
      data: { errors: [] },
      retryAfter: "300",
    }));
    await s.w.enqueueSku("write", "u", "sku");
    await s.w.tick();
    let j = [...s.docs.entries()].find(([p]) => p.startsWith(JOBS + "/"))![1];
    expect(j.dueAt).toBe(301000);
    for (let n = 0; n < 5; n++) {
      s.setTime(j.dueAt);
      await s.w.tick();
      j = [...s.docs.entries()].find(([p]) => p.startsWith(JOBS + "/"))![1];
    }
    expect(j.status).toBe("failed");
  });
  it("keeps partial coverage explicit at the search limit", async () => {
    const s = setup(async () =>
      ok({ items: [accepted], numberOfResults: 1001 }),
    );
    const r = {
      creator: "u",
      marketplaceId: config.marketplaceId,
      mode: "catalogue",
      skus: [],
    };
    s.docs.set(`${REQUESTS}/r`, r);
    await s.w.enqueue("r", r);
    await s.w.tick();
    expect(
      [...s.docs.values()].find((d) => d.status === "partial"),
    ).toBeTruthy();
  });
  it("checks processing and 404 but stops for blocking errors, parents, buyable or zero-stock offers", () => {
    expect(needsReadback({}, 404)).toBe(true);
    expect(needsReadback({}, 200)).toBe(true);
    expect(needsReadback(accepted, 200)).toBe(false);
    expect(needsReadback({ issues: [{ severity: "ERROR" }] }, 200)).toBe(false);
    expect(
      needsReadback(
        { attributes: { parentage_level: [{ value: "parent" }] } },
        200,
      ),
    ).toBe(false);
    expect(
      needsReadback(
        {
          fulfillmentAvailability: [
            { fulfillmentChannelCode: "DEFAULT", quantity: 0 },
          ],
        },
        200,
      ),
    ).toBe(false);
  });
  it("expires unresolved processing after 24 hours without resubmitting", async () => {
    let calls = 0;
    const s = setup(async () => {
      calls++;
      return ok({ sku: "sku", summaries: [] });
    });
    await s.w.enqueueSku("write", "u", "sku");
    await s.w.tick();
    s.setTime(86_402_000);
    await s.w.tick();
    expect(
      [...s.docs.values()].find((d) => d.status === "expired"),
    ).toBeTruthy();
    await s.w.tick();
    expect(calls).toBe(2);
  });
  it("does not mark malformed successful catalogue responses complete", async () => {
    const s = setup(async () => ok({ raw: "unexpected body" }));
    const request = {
      creator: "u",
      marketplaceId: config.marketplaceId,
      mode: "catalogue",
      skus: [],
    };
    s.docs.set(`${REQUESTS}/malformed`, request);
    await s.w.enqueue("malformed", request);
    await s.w.tick();
    expect(
      [...s.docs.values()].find((d) => d.status === "failed"),
    ).toBeTruthy();
  });
});

it("keeps reading a buyable offer until the explicitly submitted stock and GBP price appear", () => {
  const raw = {
    summaries: [{ status: ["BUYABLE"] }],
    offers: [{ price: { currencyCode: "GBP", amount: 4 } }],
    fulfillmentAvailability: [
      { fulfillmentChannelCode: "DEFAULT", quantity: 2 },
    ],
  };
  expect(needsReadback(raw, 200, { quantity: 3 })).toBe(true);
  expect(needsReadback(raw, 200, { priceGBP: 5 })).toBe(true);
  expect(needsReadback(raw, 200, { quantity: 2, priceGBP: 4 })).toBe(false);
});

it("keeps reading until the submitted child-parent relationship and variation theme are observed", () => {
  const raw: any = { summaries: [{ status: ["BUYABLE"] }], attributes: {} };
  const expected = {
    parentage: "child",
    parentSku: "P-letters",
    variationTheme: "COLOR",
  };
  expect(needsReadback(raw, 200, expected)).toBe(true);
  raw.attributes = {
    parentage_level: [{ value: "child" }],
    variation_theme: [{ name: "COLOR" }],
    child_parent_sku_relationship: [
      { parent_sku: "P-letters", child_relationship_type: "variation" },
    ],
  };
  expect(needsReadback(raw, 200, expected)).toBe(false);
  raw.attributes.child_parent_sku_relationship[0].parent_sku = "wrong";
  expect(needsReadback(raw, 200, expected)).toBe(true);
});

it("records Featured Offer responses and discovers failed children omitted by catalogue search", async () => {
  const s = database();
  const w = createWorker({
    db: s.db,
    getConfig: () => config,
    getToken: async () => "token",
    now: () => 1000,
    pause: async () => {},
    read: async () =>
      ok({
        items: [
          {
            sku: "parent",
            summaries: [{ status: ["DISCOVERABLE"] }],
            relationships: [
              { relationships: [{ childSkus: ["hidden-child"] }] },
            ],
          },
          { sku: "visible", summaries: [{ status: ["BUYABLE"] }] },
        ],
      }),
    readPricing: async () =>
      ok({ payload: { Offers: [{ MyOffer: true, IsBuyBoxWinner: false }] } }),
  });
  const request = {
    creator: "u",
    marketplaceId: config.marketplaceId,
    mode: "catalogue",
    skus: [],
    knownSkus: ["orphan"],
  };
  s.docs.set(`${REQUESTS}/pricing`, request);
  await w.enqueue("pricing", request);
  await w.tick();
  const pricing = [...s.docs.values()].find(
    (d: any) => d.type === "amazonAudit/pricing",
  );
  expect(pricing.payload.raw.payload.Offers[0].IsBuyBoxWinner).toBe(false);
  const jobs = [...s.docs.entries()]
    .filter(([p]) => p.startsWith(JOBS + "/"))
    .map(([, d]) => d.sku);
  expect(jobs).toContain("hidden-child");
  expect(jobs).toContain("orphan");
});

const compliance = createRequire(import.meta.url)(
  "../../functions/shared/amazon-compliance-worker.cjs",
);
const DE = "A1PA6795UKMFR9";
describe("European marketplace audit and GPSR repairs", () => {
  it("discovers participating EU stores, keeps cursors separate and never requests UK pricing for EU offers", async () => {
    const mem = database();
    const reads: string[] = [],
      prices: string[] = [];
    const w = createWorker({
      db: mem.db,
      getConfig: () => config,
      getToken: async () => "token",
      now: () => 1000,
      readMarketplaces: async () =>
        ok({
          payload: [config.marketplaceId, DE, "US"].map((id) => ({
            marketplace: { id },
            participation: { isParticipating: true },
          })),
        }),
      read: async ({ config: c }: any) => {
        reads.push(c.marketplaceId);
        return ok({ items: [accepted] });
      },
      readPricing: async ({ config: c }: any) => {
        prices.push(c.marketplaceId);
        return ok({});
      },
    });
    const request = {
      creator: "u",
      marketplaceId: config.marketplaceId,
      scope: "europe",
      mode: "catalogue",
    };
    mem.docs.set(`${REQUESTS}/eu`, request);
    await w.enqueue("eu", request);
    await w.enqueue("eu", request);
    expect(
      [...mem.docs.keys()].filter((k) => k.startsWith(JOBS + "/")),
    ).toHaveLength(2);
    await w.tick();
    expect(reads.sort()).toEqual([config.marketplaceId, DE].sort());
    expect(prices).toEqual([config.marketplaceId]);
    expect(
      [...mem.docs.values()].filter(
        (d) => d.type === "amazonAudit/marketplaces",
      ),
    ).toHaveLength(1);
  });
  it("does not turn failed marketplace discovery into an apparently complete UK-only audit", async () => {
    const mem = database();
    const w = createWorker({
      db: mem.db,
      getConfig: () => config,
      getToken: async () => "token",
      read: async () => ok({}),
      readMarketplaces: async () => ({ status: 403, data: {} }),
    });
    await expect(
      w.enqueue("eu", {
        creator: "u",
        marketplaceId: config.marketplaceId,
        scope: "europe",
        mode: "catalogue",
      }),
    ).rejects.toThrow("discover");
    expect(mem.docs.size).toBe(0);
  });
  const request = {
    creator: "u",
    sellerId: "seller",
    kind: "manufacturer",
    value: "maker@example.com",
    targets: [{ sku: "sku", marketplaceId: DE }],
  };
  function repairSetup(read: any, write: any) {
    const mem = database();
    const readbacks: any[] = [];
    const w = compliance.createWorker({
      db: mem.db,
      getConfig: () => config,
      getToken: async () => "token",
      read,
      write,
      enqueueReadback: async (...args: any[]) => readbacks.push(args),
      now: () => 1000,
    });
    mem.docs.set(`${compliance.REQUESTS}/fix`, request);
    return { ...mem, w, readbacks };
  }
  it("records accepted partial updates and rechecks the same EU offer without claiming clearance", async () => {
    let sent: any;
    const raw = {
      summaries: [{ marketplaceId: DE, productType: "SELF_STICK_NOTE" }],
      attributes: { purchasable_offer: [{ price: 8 }] },
      issues: [{ code: "100632", severity: "ERROR" }],
    };
    const s = repairSetup(
      async () => ok(raw),
      async (v: any) => {
        sent = v;
        return ok({ status: "ACCEPTED" });
      },
    );
    await s.w.enqueue("fix", request);
    await s.w.enqueue("fix", request);
    await s.w.tick();
    expect(sent.config.marketplaceId).toBe(DE);
    expect(sent.body.patches.map((p: any) => p.path)).toEqual([
      "/attributes/gpsr_manufacturer_reference",
    ]);
    expect(sent.body.patches[0].value[0]).toEqual({
      marketplace_id: DE,
      gpsr_manufacturer_email_address: request.value,
    });
    expect(s.readbacks[0].slice(1)).toEqual(["u", "sku", {}, DE]);
    const job = [...s.docs.entries()].find(([p]) =>
      p.startsWith(compliance.JOBS + "/"),
    )![1];
    expect(job.status).toBe("submitted");
    expect(job.before.raw).toEqual(raw);
    expect(job.request.body).toEqual(sent.body);
  });
  it("never creates an offer when the existing EU SKU cannot be read", async () => {
    let writes = 0;
    const s = repairSetup(
      async () => ({ status: 404, data: {} }),
      async () => {
        writes++;
      },
    );
    await s.w.enqueue("fix", request);
    await s.w.tick();
    expect(writes).toBe(0);
    expect(s.readbacks).toHaveLength(0);
    expect(
      [...s.docs.values()].some(
        (d) => d.status === "failed" && d.error?.includes("404"),
      ),
    ).toBe(true);
  });
  it("shows synchronous Amazon validation failures and does not claim success", async () => {
    const s = repairSetup(
      async () =>
        ok({ summaries: [{ marketplaceId: DE, productType: "PRODUCT" }] }),
      async () =>
        ok({
          status: "INVALID",
          issues: [
            {
              code: "BAD",
              severity: "ERROR",
              message: "Contact not registered",
            },
          ],
        }),
    );
    await s.w.enqueue("fix", request);
    await s.w.tick();
    expect(s.readbacks).toHaveLength(0);
    expect(
      [...s.docs.values()].some(
        (d) =>
          d.status === "failed" && d.error?.includes("Contact not registered"),
      ),
    ).toBe(true);
  });
  it("preserves other documents, other languages and other marketplaces when replacing safety information", () => {
    const other = {
      marketplace_id: DE,
      content_type: "user_manual",
      content_language: "de_DE",
      source_location: "https://example.com/manual.pdf",
    };
    const french = {
      marketplace_id: DE,
      content_type: "safety_information",
      content_language: "fr_FR",
      source_location: "https://example.com/fr.pdf",
    };
    const foreign = {
      marketplace_id: "FR",
      content_type: "safety_information",
      content_language: "de_DE",
      source_location: "https://example.com/other.pdf",
    };
    const old = {
      marketplace_id: DE,
      content_type: "safety_information",
      content_language: "de_DE",
      source_location: "https://example.com/old.pdf",
    };
    const body = compliance.buildPatch(
      {
        kind: "safety_document",
        marketplaceId: DE,
        language: "de_DE",
        value: "https://example.com/new.pdf",
      },
      { attributes: { compliance_media: [other, french, foreign, old] } },
    );
    expect(body.patches[0].value.slice(0, 3)).toEqual([other, french, foreign]);
    expect(body.patches[0].value).toHaveLength(4);
    expect(body.patches[1]).toMatchObject({
      path: "/attributes/gpsr_safety_attestation",
      value: [{ marketplace_id: DE, value: false }],
    });
  });
  it("requires an explicit safety attestation and rejects unsupported targets and document links", () => {
    expect(() =>
      compliance.validateRequest({ ...request, kind: "safety_attestation" }),
    ).toThrow("Confirm");
    expect(() =>
      compliance.validateRequest({
        ...request,
        targets: [{ sku: "x", marketplaceId: config.marketplaceId }],
      }),
    ).toThrow("EU offers");
    expect(() =>
      compliance.validateRequest({
        ...request,
        kind: "safety_document",
        value: "https://drive.google.com/file/x",
        language: "de_DE",
      }),
    ).toThrow("direct document");
    expect(() =>
      compliance.validateRequest({
        ...request,
        kind: "safety_attestation",
        noWarningsConfirmed: true,
      }),
    ).not.toThrow();
  });
});

it("stores unchanged EU checks compactly and invalidates the page baseline after a targeted read", async () => {
  const mem = database();
  let at = 1000;
  const raw = {
    sku: "sku",
    summaries: [{ marketplaceId: DE }],
    issues: [{ code: "100632", severity: "ERROR" }],
  };
  const w = createWorker({
    db: mem.db,
    getConfig: () => config,
    getToken: async () => "token",
    now: () => at,
    read: async ({ sku }: any) => ok(sku ? raw : { items: [raw] }),
  });
  async function run(id: string, mode = "catalogue") {
    at += 1000;
    const request = {
      creator: "u",
      marketplaceId: DE,
      mode,
      skus: mode === "selected" ? ["sku"] : [],
    };
    mem.docs.set(`${REQUESTS}/${id}`, request);
    await w.enqueue(id, request);
    await w.tick();
  }
  await run("first");
  await run("unchanged");
  expect(
    [...mem.docs.values()].filter((d) => d.type === "amazonAudit/response"),
  ).toHaveLength(1);
  expect(
    [...mem.docs.values()].filter((d) => d.type === "amazonAudit/unchanged"),
  ).toHaveLength(1);
  expect(
    [...mem.docs.values()].some(
      (d) =>
        d.type === "amazonAudit/marketplaceJob" &&
        d.payload.marketplaceId === DE,
    ),
  ).toBe(true);
  await run("targeted", "selected");
  await run("after-targeted");
  expect(
    [...mem.docs.values()].filter((d) => d.type === "amazonAudit/response"),
  ).toHaveLength(3);
});
