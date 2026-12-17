const streams = require("./event-streams.cjs");
// GPSR updates are partial, marketplace-scoped edits of existing seller offers.
const { createHash, randomUUID } = require("node:crypto");
const markets = require("./amazon-marketplaces.json");
const JOBS = "amazon_compliance_jobs";
const REQUESTS = "request_amazon_compliance";
const hash = (s) => createHash("sha256").update(s).digest("hex");
const fields = {
  manufacturer: "gpsr_manufacturer_reference",
  responsible_person: "dsa_responsible_party_address",
  safety_document: "compliance_media",
  safety_attestation: "gpsr_safety_attestation",
};
function validateRequest(d) {
  if (
    !d?.creator ||
    typeof d.sellerId !== "string" ||
    !d.sellerId ||
    !fields[d.kind]
  )
    throw Error("Choose a GPSR action and sign in.");
  if (
    !Array.isArray(d.targets) ||
    !d.targets.length ||
    d.targets.length > 100 ||
    d.targets.some(
      (t) =>
        typeof t.sku !== "string" ||
        !t.sku.trim() ||
        t.sku.length > 200 ||
        !markets.some((m) => m.id === t.marketplaceId && m.country !== "GB"),
    )
  )
    throw Error("Choose 1–100 existing EU offers.");
  if (d.kind === "safety_attestation") {
    if (d.noWarningsConfirmed !== true)
      throw Error(
        "Confirm that every selected product needs no warning or safety information.",
      );
  } else {
    if (
      typeof d.value !== "string" ||
      !d.value.trim() ||
      d.value.length > (d.kind === "manufacturer" ? 100 : 1000)
    )
      throw Error("Enter the contact reference or document URL.");
    let isUrl = false;
    try {
      isUrl = ["https:", "http:"].includes(new URL(d.value).protocol);
    } catch {}
    if (d.kind === "safety_document") {
      if (
        !isUrl ||
        /(^|\/\/)(drive\.google\.com|(?:www\.)?dropbox\.com)(\/|$)/i.test(
          d.value,
        )
      )
        throw Error(
          "Use a public direct document URL, not Google Drive or Dropbox.",
        );
      if (
        typeof d.language !== "string" ||
        !/^[a-z]{2,3}_[A-Z]{2}$/.test(d.language)
      )
        throw Error("Choose the document's actual language.");
    } else if (!isUrl && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.value))
      throw Error(
        "Enter the email or URL registered for this contact in Seller Central.",
      );
  }
}
function buildPatch(job, raw) {
  const market = job.marketplaceId;
  const replacement =
    job.kind === "manufacturer"
      ? {
          marketplace_id: market,
          gpsr_manufacturer_email_address: job.value.trim(),
        }
      : job.kind === "responsible_person"
        ? { marketplace_id: market, value: job.value.trim() }
        : job.kind === "safety_document"
          ? {
              marketplace_id: market,
              content_type: "safety_information",
              content_language: job.language,
              source_location: job.value.trim(),
            }
          : { marketplace_id: market, value: true };
  const changes = [[fields[job.kind], replacement]];
  if (job.kind === "safety_document")
    changes.push([
      "gpsr_safety_attestation",
      { marketplace_id: market, value: false },
    ]);
  return {
    productType:
      raw.summaries?.find((s) => s.marketplaceId === market)?.productType ||
      raw.productTypes?.find((s) => s.marketplaceId === market)?.productType,
    patches: changes.map(([field, value]) => ({
      op: "replace",
      path: `/attributes/${field}`,
      value: [
        ...(raw.attributes?.[field] || []).filter(
          (v) =>
            (v.marketplace_id && v.marketplace_id !== market) ||
            (field === "compliance_media" &&
              (v.content_type !== "safety_information" ||
                v.content_language !== job.language)),
        ),
        value,
      ],
    })),
  };
}
function createWorker({
  db,
  getConfig,
  getToken,
  read,
  write,
  enqueueReadback,
  now = Date.now,
}) {
  function record(tx, id, job) {
    streams.append(tx, db, `amazon-compliance-${id}-${job.revision}`,
      {
        type: "amazonAudit/compliance",
        payload: { id, ...job },
        creator: "amazon-compliance-function",
        timestamp: new Date(job.updatedAt),
      },
    );
    const phase =
      job.status === "queued"
        ? "requested"
        : job.status === "processing"
          ? "claimed"
          : job.status === "submitted"
            ? "completed"
            : "failed";
    tx.set(
      db.collection("sync").doc(`amazon-compliance-${id}-${job.revision}`),
      {
        eventType: `amazon/sync_${phase}`,
        requestId: `compliance:${id}`,
        creator: job.creator,
        processor: "amazon-compliance-worker",
        timestamp: new Date(job.updatedAt),
        createdAtMs: job.updatedAt,
        payload: {
          sku: job.sku,
          marketplaceId: job.marketplaceId,
          error: job.error || "",
        },
      },
    );
  }
  async function enqueue(requestId, data) {
    validateRequest(data);
    if (getConfig().sellerId !== data.sellerId)
      throw Error("The configured Amazon seller does not match.");
    const requestRef = db.collection(REQUESTS).doc(requestId);
    await db.runTransaction(async (tx) => {
      if ((await tx.get(requestRef)).data()?.queuedAt) return;
      const at = now();
      for (const target of new Map(
        data.targets.map((t) => [`${t.marketplaceId}:${t.sku}`, t]),
      ).values()) {
        const id = hash(`${requestId}:${target.marketplaceId}:${target.sku}`);
        const job = {
          requestId,
          creator: data.creator,
          sellerId: data.sellerId,
          sku: target.sku.trim(),
          marketplaceId: target.marketplaceId,
          kind: data.kind,
          value: data.value || "",
          language: data.language || "",
          noWarningsConfirmed: data.noWarningsConfirmed === true,
          status: "queued",
          updatedAt: at,
          dueAt: at,
          leaseUntil: 0,
          revision: 0,
          attempts: 0,
        };
        tx.create(db.collection(JOBS).doc(id), job);
        record(tx, id, job);
      }
      tx.update(requestRef, { queuedAt: at, error: "" });
    });
  }
  async function step(ref) {
    const lease = randomUUID();
    const j = await db.runTransaction(async (tx) => {
      const job = (await tx.get(ref)).data();
      if (
        !job ||
        !["queued", "processing"].includes(job.status) ||
        job.dueAt > now() ||
        job.leaseUntil > now()
      )
        return null;
      const next = {
        ...job,
        status: "processing",
        lease,
        leaseUntil: now() + 240000,
        revision: job.revision + 1,
        updatedAt: now(),
      };
      tx.set(ref, next);
      record(tx, ref.id, next);
      return next;
    });
    if (!j) return;
    let result = {},
      error = "",
      retryable = false;
    try {
      const config = { ...getConfig(), marketplaceId: j.marketplaceId };
      if (config.sellerId !== j.sellerId)
        throw Error("Configured seller changed.");
      const accessToken = await getToken(config);
      const before = await read({ config, accessToken, sku: j.sku });
      result.before = {
        status: before.status,
        raw: before.data,
        requestId: before.requestId || "",
      };
      if (before.status !== 200) {
        retryable = before.status === 429 || before.status >= 500;
        throw Error(
          `Cannot update this existing offer: Amazon read HTTP ${before.status}.`,
        );
      }
      const body = buildPatch(j, before.data);
      if (!body.productType)
        throw Error(
          "Amazon did not report a product type. Refresh this offer.",
        );
      result.request = {
        method: "PATCH",
        marketplaceId: j.marketplaceId,
        sku: j.sku,
        body,
      };
      const response = await write({ config, accessToken, sku: j.sku, body });
      result.response = {
        status: response.status,
        raw: response.data,
        requestId: response.requestId || "",
      };
      retryable = response.status === 429 || response.status >= 500;
      if (
        response.status < 200 ||
        response.status >= 300 ||
        response.data?.status !== "ACCEPTED" ||
        (response.data?.issues || []).some((i) => i.severity === "ERROR")
      )
        throw Error(
          `Amazon did not accept the GPSR update (HTTP ${response.status}). ${(response.data?.issues || response.data?.errors || []).map((i) => `${i.code || ""}: ${i.message}`).join(" · ")}`,
        );
      // Accepted is only submission success. The existing issue stays visible
      // until a fresh GET confirms that Amazon has actually cleared it.
      await enqueueReadback(
        `compliance:${ref.id}`,
        j.creator,
        j.sku,
        {},
        j.marketplaceId,
      );
    } catch (e) {
      error = e.message || String(e);
      if (!result.before || (result.request && !result.response))
        retryable = true;
    }
    await db.runTransaction(async (tx) => {
      const current = (await tx.get(ref)).data();
      if (current?.lease !== lease) return;
      const attempts = current.attempts + 1;
      const retry = error && retryable && attempts < 5;
      const next = {
        ...current,
        ...result,
        error,
        attempts,
        status: retry ? "queued" : error ? "failed" : "submitted",
        updatedAt: now(),
        dueAt: retry ? now() + 60000 * 2 ** attempts : Number.MAX_SAFE_INTEGER,
        leaseUntil: 0,
        lease: "",
        revision: current.revision + 1,
      };
      tx.set(ref, next);
      record(tx, ref.id, next);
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
      if (now() - start > 180000) break;
      await step(doc.ref);
    }
  }
  return { enqueue, step, tick };
}
module.exports = { createWorker, validateRequest, buildPatch, JOBS, REQUESTS };
