const streams = require("./event-streams.cjs");
// Read-only, restartable Amazon catalogue audit. Operational jobs carry cursors;
// raw API bytes and operator intent are the durable replay inputs.
const { createHash, randomUUID } = require("node:crypto");
const { comparable } = require("./amazon-sync-fields.cjs");
const JOBS = "amazon_audit_jobs";
const REQUESTS = "request_amazon_audit";
const UK = "A1F83G8C2ARO7P";
const marketplaces = require("./amazon-marketplaces.json");
const supported = new Set(marketplaces.map((m) => m.id));
const digest = (value) => createHash("sha256").update(value).digest("hex");
const delays = [60_000, 180_000, 600_000, 1_800_000, 3_600_000];
const array = (v) => (Array.isArray(v) ? v : []);
function needsReadback(raw, status, expected = {}) {
  if (status === 404) return true;
  if (status !== 200) return false;
  if (array(raw?.issues).some((i) => i.severity === "ERROR")) return false;
  if (
    expected.parentage &&
    !array(raw?.attributes?.parentage_level).some(
      (v) => v.value === expected.parentage,
    )
  )
    return true;
  if (
    expected.variationTheme &&
    !array(raw?.attributes?.variation_theme).some(
      (v) => v.name === expected.variationTheme,
    )
  )
    return true;
  if (
    expected.parentSku &&
    !array(raw?.attributes?.child_parent_sku_relationship).some(
      (v) =>
        v.parent_sku === expected.parentSku &&
        v.child_relationship_type === "variation",
    )
  )
    return true;
  if (
    expected.productType &&
    !(raw.productTypes || raw.summaries || []).some(
      (p) => p.productType === expected.productType,
    )
  )
    return true;
  for (const [field, value] of Object.entries(expected.attributes || {}))
    if (/^(main|other)_product_image_locator/.test(field)) {
      // Amazon replaces source URLs with CDN locators. Compare slot presence;
      // source identity is retained in the accepted preparation job facts.
      if (array(raw?.attributes?.[field]).length !== array(value).length)
        return true;
    } else if (comparable(raw?.attributes?.[field]) !== comparable(value))
      return true;
  if (array(raw?.attributes?.parentage_level).some((v) => v.value === "parent"))
    return false;
  if (
    expected.quantity !== undefined &&
    !array(raw?.fulfillmentAvailability).some(
      (a) =>
        a.fulfillmentChannelCode === "DEFAULT" &&
        a.quantity === expected.quantity,
    )
  )
    return true;
  if (
    expected.priceGBP !== undefined &&
    !array(raw?.offers).some(
      (o) =>
        (o.price?.currencyCode || o.price?.currency) === "GBP" &&
        Number(o.price?.amount) === expected.priceGBP,
    )
  )
    return true;
  if (array(raw?.summaries).some((s) => array(s.status).includes("BUYABLE")))
    return false;
  if (
    array(raw?.fulfillmentAvailability).some(
      (a) => a.fulfillmentChannelCode === "DEFAULT" && a.quantity === 0,
    )
  )
    return false;
  return true;
}
function validateRequest(data) {
  if (
    !data ||
    typeof data.creator !== "string" ||
    !data.creator ||
    !supported.has(data.marketplaceId)
  )
    throw Error("Sign in and select a supported European marketplace.");
  if (data.scope && data.scope !== "europe")
    throw Error("Choose the European catalogue scope.");
  if (!["catalogue", "selected"].includes(data.mode))
    throw Error("Choose a catalogue or selected-SKU audit.");
  if (
    data.mode === "selected" &&
    (!Array.isArray(data.skus) ||
      !data.skus.length ||
      data.skus.length > 100 ||
      data.skus.some(
        (s) => typeof s !== "string" || !s.trim() || s.length > 200,
      ))
  )
    throw Error("Select 1–100 valid seller SKUs.");
  if (
    data.knownSkus &&
    (!Array.isArray(data.knownSkus) ||
      data.knownSkus.length > 100 ||
      data.knownSkus.some(
        (s) => typeof s !== "string" || !s.trim() || s.length > 200,
      ))
  )
    throw Error("Refresh up to 100 known seller SKUs.");
  return data.mode === "selected"
    ? [...new Set(data.skus.map((s) => s.trim()))]
    : [];
}
function jobFact(id, j, status, at, error = "") {
  return {
    id,
    sellerId: j.sellerId,
    marketplaceId: j.marketplaceId,
    mode: j.sku ? `sku:${j.sku}` : "catalogue",
    startedAt: j.startedAt,
    updatedAt: at,
    status,
    error,
    pages: j.page || 0,
    count: j.count || 0,
    nextCheckAt: status === "waiting" ? j.dueAt : 0,
    expected: j.expected || {},
  };
}
function addEvent(batch, db, id, type, payload, at) {
  // Existing open tabs only understand UK catalogue jobs. A distinct EU fact
  // keeps their older reducer from selecting an EU store as the source scope.
  const recordedType =
    type === "amazonAudit/job" && payload.marketplaceId !== UK
      ? "amazonAudit/marketplaceJob"
      : type;
  streams.append(batch, db, `amazon-audit-${digest(id)}`, {
    type: recordedType,
    payload,
    creator: "amazon-audit-function",
    timestamp: new Date(at),
  });
  if (type === "amazonAudit/job" && payload.mode === "catalogue") {
    const phase =
      payload.status === "waiting"
        ? payload.pages
          ? "claimed"
          : "requested"
        : payload.status === "complete"
          ? "completed"
          : "failed";
    batch.set(db.collection("sync").doc(`amazon-audit-${digest(id)}`), {
      eventType: `amazon/sync_${phase}`,
      requestId: `audit:${payload.id}`,
      creator: "amazon-audit-function",
      processor: "amazon-audit-worker",
      timestamp: new Date(at),
      createdAtMs: at,
      payload: {
        marketplaceId: payload.marketplaceId,
        count: payload.count,
        error: payload.error,
      },
    });
  }
}
function newJob(config, creator, sku, now) {
  return {
    sellerId: config.sellerId,
    marketplaceId: config.marketplaceId,
    creator,
    sku,
    startedAt: now,
    deadline: now + 86_400_000,
    dueAt: now,
    leaseUntil: 0,
    lease: "",
    page: 0,
    count: 0,
    failures: 0,
    checks: 0,
    sequence: 0,
    cursor: "",
    status: "waiting",
  };
}
function createWorker({
  db,
  getConfig,
  getToken,
  read,
  readPricing,
  readMarketplaces,
  pause = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = Date.now,
}) {
  async function enqueueSku(
    sourceId,
    creator,
    sku,
    expected = {},
    marketplaceId = UK,
  ) {
    const config = { ...getConfig(), marketplaceId };
    if (!config.sellerId || !supported.has(marketplaceId))
      throw Error(
        "Amazon audit requires a configured seller and supported marketplace.",
      );
    const id = digest(
        marketplaceId === UK
          ? `${sourceId}:${sku}`
          : `${sourceId}:${marketplaceId}:${sku}`,
      ),
      ref = db.collection(JOBS).doc(id);
    await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return;
      const at = now(),
        job = newJob(config, creator, sku, at);
      job.expected = expected;
      tx.create(ref, job);
      addEvent(
        tx,
        db,
        `${id}:queued`,
        "amazonAudit/job",
        jobFact(id, job, "waiting", at),
        at,
      );
    });
  }
  async function enqueue(requestId, data) {
    const skus = validateRequest(data);
    const config = getConfig();
    if (!config.sellerId || config.marketplaceId !== UK)
      throw Error("Amazon audit requires a configured UK seller.");
    let markets = [data.marketplaceId];
    let participationResponse;
    if (data.scope === "europe") {
      if (!readMarketplaces)
        throw Error("Marketplace discovery is unavailable.");
      const response = await readMarketplaces({
        config,
        accessToken: await getToken(config),
      });
      if (response.status !== 200 || !Array.isArray(response.data?.payload))
        throw Error(
          "Could not discover participating Amazon marketplaces. Refresh again.",
        );
      markets = response.data.payload
        .filter(
          (p) =>
            p.participation?.isParticipating &&
            supported.has(p.marketplace?.id),
        )
        .map((p) => p.marketplace.id);
      if (!markets.length)
        throw Error("No participating European marketplaces found.");
      participationResponse = response.data;
    }
    const requestRef = db.collection(REQUESTS).doc(requestId);
    await db.runTransaction(async (tx) => {
      const request = await tx.get(requestRef);
      if (request.data()?.queuedAt) return;
      const at = now();
      if (participationResponse)
        addEvent(
          tx,
          db,
          `${requestId}:marketplaces`,
          "amazonAudit/marketplaces",
          { sellerId: config.sellerId, at, raw: participationResponse },
          at,
        );
      for (const marketplaceId of markets)
        for (const sku of skus.length ? skus : [""]) {
          const id = digest(
              marketplaceId === UK
                ? `${requestId}:${sku}`
                : `${requestId}:${marketplaceId}:${sku}`,
            ),
            job = newJob({ ...config, marketplaceId }, data.creator, sku, at);
          if (!sku && data.knownSkus && marketplaceId === UK)
            job.knownSkus = data.knownSkus;
          tx.create(db.collection(JOBS).doc(id), job);
          addEvent(
            tx,
            db,
            `${id}:queued`,
            "amazonAudit/job",
            jobFact(id, job, "waiting", at),
            at,
          );
        }
      tx.update(requestRef, { queuedAt: at, error: "" });
    });
  }
  async function step(ref) {
    const lease = randomUUID();
    const job = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref),
        j = snap.data(),
        at = now();
      if (!j || j.status !== "waiting" || j.dueAt > at || j.leaseUntil > at)
        return null;
      tx.update(ref, { lease, leaseUntil: at + 240_000 });
      return j;
    });
    if (!job) return;
    let response,
      problem = "";
    const pricing = [];
    try {
      const config = { ...getConfig(), marketplaceId: job.marketplaceId };
      if (config.sellerId !== job.sellerId || !supported.has(job.marketplaceId))
        throw Error(
          "Configured seller changed. Start a new audit for the correct account.",
        );
      const accessToken = await getToken(config);
      response = await read({
        config,
        accessToken,
        sku: job.sku,
        cursor: job.cursor,
      });
      if (readPricing && job.marketplaceId === UK && response.status === 200) {
        const items = job.sku
          ? [{ ...response.data, sku: job.sku }]
          : array(response.data.items);
        for (const item of items) {
          if (
            !array(item.summaries).some((s) =>
              array(s.status).includes("BUYABLE"),
            )
          )
            continue;
          try {
            const result = await readPricing({
              config,
              accessToken,
              sku: item.sku,
            });
            pricing.push({
              sku: item.sku,
              status: result.status,
              raw: result.data,
            });
          } catch (e) {
            pricing.push({
              sku: item.sku,
              status: 0,
              raw: { errors: [{ message: e.message || String(e) }] },
            });
          }
          await pause(1100);
        }
      }
    } catch (e) {
      problem = e.message || String(e);
    }
    const at = now();
    // Commit raw input, progress and cursor together. A crash before this commit
    // can repeat a GET, but cannot lose a page or duplicate a marketplace write.
    await db.runTransaction(async (tx) => {
      const current = (await tx.get(ref)).data();
      if (!current || current.lease !== lease) return;
      const j = {
        ...current,
        lease: "",
        leaseUntil: 0,
        sequence: current.sequence + 1,
      };
      const id = `${ref.id}:${current.sequence}`;
      const cacheRef =
        !j.sku &&
        j.marketplaceId !== UK &&
        response?.status === 200 &&
        Array.isArray(response.data?.items)
          ? db
              .collection("amazon_audit_pages")
              .doc(digest(`${j.sellerId}:${j.marketplaceId}:${j.page}`))
          : null;
      const revisionRef =
        j.marketplaceId !== UK
          ? db
              .collection("amazon_audit_versions")
              .doc(digest(`${j.sellerId}:${j.marketplaceId}`))
          : null;
      const revision = cacheRef
        ? (await tx.get(revisionRef)).data()?.revision || 0
        : 0;
      const cached = cacheRef ? (await tx.get(cacheRef)).data() : null;
      const fingerprint = cacheRef
        ? digest(JSON.stringify([revision, response.data.items]))
        : "";
      // A targeted read can replace a SKU's materialized raw data between full
      // audits. Invalidate page fingerprints so an unchanged-page fact can
      // never refresh that different data as though it matched Amazon.
      if (revisionRef && j.sku && response)
        tx.set(revisionRef, { revision: id });
      let status = "waiting";
      for (const result of pricing)
        addEvent(
          tx,
          db,
          `${id}:pricing:${result.sku}`,
          "amazonAudit/pricing",
          {
            ...result,
            sellerId: j.sellerId,
            marketplaceId: j.marketplaceId,
            at,
          },
          at,
        );
      if (cacheRef && cached?.fingerprint === fingerprint) {
        // Preserve a fresh check without appending the same EU catalogue bytes
        // every day. The referenced full response remains the replay input.
        addEvent(
          tx,
          db,
          `${id}:unchanged`,
          "amazonAudit/unchanged",
          {
            sellerId: j.sellerId,
            marketplaceId: j.marketplaceId,
            responseId: id,
            sourceResponseId: cached.responseId,
            fingerprint,
            at,
            skus: response.data.items.map((i) => i.sku),
            requestId: response.requestId || "",
            url: response.url || "",
          },
          at,
        );
      } else if (response) {
        const json = JSON.stringify(response.data ?? {});
        if (Buffer.byteLength(json) > 4_000_000) {
          problem =
            "Amazon response exceeds the audit limit; use a targeted SKU refresh.";
          response = undefined;
        } else {
          const parts = json.match(/[\s\S]{1,16000}/gu) || ["{}"];
          parts.forEach((part, i) =>
            addEvent(
              tx,
              db,
              `${id}:chunk:${i}`,
              "amazonAudit/chunk",
              { responseId: id, index: i, json: part },
              at,
            ),
          );
          addEvent(
            tx,
            db,
            `${id}:response`,
            "amazonAudit/response",
            {
              responseId: id,
              chunks: parts.length,
              sellerId: j.sellerId,
              marketplaceId: j.marketplaceId,
              sku: j.sku,
              status: response.status,
              at,
              requestId: response.requestId || "",
              url: response.url || "",
            },
            at,
          );
          if (cacheRef) tx.set(cacheRef, { fingerprint, responseId: id });
        }
      }
      const retryable =
        !response || response.status === 429 || response.status >= 500;
      if (retryable) {
        j.failures++;
        problem = problem || `Amazon HTTP ${response.status}.`;
        status = j.failures >= 6 || at >= j.deadline ? "failed" : "waiting";
        const retryAfter = Math.min(
          3_600_000,
          Math.max(0, Number(response?.retryAfter || 0) * 1000),
        );
        j.dueAt =
          at +
          Math.max(retryAfter, Math.min(3_600_000, 60_000 * 2 ** j.failures));
      } else if (!response.ok && !(j.sku && response.status === 404)) {
        status = "failed";
        problem = `Amazon HTTP ${response.status}. ${array(
          response.data?.errors,
        )
          .map((e) => e.message)
          .join(" ")}`;
      } else if (!j.sku && !Array.isArray(response.data?.items)) {
        status = "failed";
        problem =
          "Amazon returned no listing-items array. Coverage is incomplete.";
      } else if (j.sku) {
        j.checks++;
        j.failures = 0;
        const pricingFailed = pricing.some((p) => p.status !== 200);
        status =
          pricingFailed ||
          needsReadback(response.data, response.status, j.expected)
            ? at >= j.deadline
              ? "expired"
              : "waiting"
            : "complete";
        j.dueAt = at + delays[Math.min(j.checks - 1, delays.length - 1)];
      } else {
        j.page++;
        j.count += array(response.data?.items).length;
        j.failures = 0;
        const next = response.data?.pagination?.nextToken || "";
        j.cursor = next;
        status = next ? "waiting" : "complete";
        if (
          (next && (j.count >= 1000 || j.page >= 50)) ||
          (!next && Number(response.data?.numberOfResults) > j.count) ||
          (next && next === current.cursor)
        ) {
          status = "partial";
          problem =
            "Amazon search coverage limit reached. Missing SKUs are not treated as absent; use selected-SKU refresh.";
        }
        j.dueAt = at + 1000;
        for (const item of array(response.data?.items)) {
          if (
            j.marketplaceId !== UK ||
            !item.sku ||
            (!needsReadback(item, 200) &&
              !pricing.some((p) => p.sku === item.sku && p.status !== 200))
          )
            continue;
          const childId = digest(`${ref.id}:${item.sku}`),
            child = newJob(
              { sellerId: j.sellerId, marketplaceId: j.marketplaceId },
              j.creator,
              item.sku,
              at,
            );
          tx.set(db.collection(JOBS).doc(childId), child);
          addEvent(
            tx,
            db,
            `${childId}:queued`,
            "amazonAudit/job",
            jobFact(childId, child, "waiting", at),
            at,
          );
        }
      }
      if (!j.sku && j.marketplaceId === UK && response?.status === 200) {
        const visible = new Set(array(response.data.items).map((i) => i.sku));
        const extras = new Set();
        for (const item of array(response.data.items))
          for (const scope of array(item.relationships))
            for (const relation of array(scope.relationships))
              for (const sku of array(relation.childSkus))
                if (!visible.has(sku)) extras.add(sku);
        if (!j.cursor)
          for (const sku of array(j.knownSkus))
            if (!visible.has(sku)) extras.add(sku);
        for (const sku of extras) {
          const childId = digest(`${ref.id}:explicit:${sku}`),
            child = newJob(
              { sellerId: j.sellerId, marketplaceId: j.marketplaceId },
              j.creator,
              sku,
              at,
            );
          tx.set(db.collection(JOBS).doc(childId), child);
          addEvent(
            tx,
            db,
            `${childId}:queued`,
            "amazonAudit/job",
            jobFact(childId, child, "waiting", at),
            at,
          );
        }
      }
      j.status = status;
      if (status !== "waiting") j.dueAt = Number.MAX_SAFE_INTEGER;
      tx.set(ref, j);
      addEvent(
        tx,
        db,
        `${id}:job`,
        "amazonAudit/job",
        jobFact(ref.id, j, status, at, problem),
        at,
      );
    });
  }
  async function tick() {
    const due = await db
      .collection(JOBS)
      .where("dueAt", "<=", now())
      .limit(10)
      .get();
    const start = now();
    for (const doc of due.docs) {
      if (now() - start > 180_000) break;
      await step(doc.ref);
    }
  }
  return { enqueue, enqueueSku, step, tick };
}
module.exports = {
  createWorker,
  needsReadback,
  validateRequest,
  JOBS,
  REQUESTS,
};
