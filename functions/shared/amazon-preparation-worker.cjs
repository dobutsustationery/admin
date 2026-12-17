const streams = require("./event-streams.cjs");
// Reviewed direct product creation, plus preview/publication for offer updates.
const { createHash, randomUUID } = require("node:crypto");
const {
  validateFamilyEntry,
  validateFamilyBatch,
  matchingParent,
} = require("./amazon-variation-family.cjs");
const { validateSyncEntry } = require("./amazon-sync-fields.cjs");
const REQUESTS = "request_amazon_prepare",
  JOBS = "amazon_prepare_jobs",
  LOCKS = "amazon_prepare_locks";
const UK = "A1F83G8C2ARO7P";
const hash = (v) => createHash("sha256").update(v).digest("hex");
const valid = (r) =>
  r?.status >= 200 &&
  r.status < 300 &&
  r.data?.status === "VALID" &&
  !(r.data?.issues || []).some((i) => i.severity === "ERROR");
const errors = (r) =>
  (r?.data?.issues || r?.data?.errors || [])
    .map((i) => `${i.code || ""}: ${i.message || ""}`)
    .join(" · ");
function validateRequest(d) {
  if (
    !d?.creator ||
    !d.sellerId ||
    d.marketplaceId !== UK ||
    !["preview", "publish", "create", "sync"].includes(d.mode)
  )
    throw Error("Choose the configured UK seller and sign in.");
  if (d.mode === "publish") {
    if (
      d.stockConfirmed !== true ||
      !Array.isArray(d.jobIds) ||
      !d.jobIds.length ||
      d.jobIds.length > 100 ||
      d.jobIds.some((id) => !/^[a-f0-9]{64}$/.test(id))
    )
      throw Error(
        "Review 1–100 products and confirm their stock before publishing.",
      );
    return;
  }
  if (
    !Array.isArray(d.entries) ||
    !d.entries.length ||
    d.entries.length > 100 ||
    JSON.stringify(d.entries).length > 600000
  )
    throw Error("Prepare 1–100 products at a time.");
  if (["create", "sync"].includes(d.mode) && d.stockConfirmed !== true)
    throw Error(
      "Review the products and current stock before creating listings.",
    );
  const seen = new Set();
  for (const e of d.entries) {
    if (
      !e.itemKey ||
      typeof e.sku !== "string" ||
      !e.sku.trim() ||
      e.sku.length > 200 ||
      seen.has(e.sku) ||
      !["PUT", "PATCH"].includes(e.method) ||
      !/^[A-Z][A-Z0-9_]{0,99}$/.test(e.body?.productType)
    )
      throw Error("Invalid or duplicate product in preparation request.");
    seen.add(e.sku);
    const attributes =
      e.method === "PUT"
        ? e.body.attributes
        : Object.fromEntries(
            (e.body.patches || []).map((p) => [
              p.path?.replace("/attributes/", ""),
              p.value,
            ]),
          );
    if (
      e.method === "PATCH" &&
      d.mode !== "sync" &&
      (!e.body.patches?.length ||
        e.body.patches.some(
          (p) =>
            p.op !== "replace" ||
            ![
              "/attributes/purchasable_offer",
              "/attributes/fulfillment_availability",
            ].includes(p.path),
        ))
    )
      throw Error(
        "Existing listings may update only price and merchant-fulfilled quantity.",
      );
    const offerOnly =
      e.method === "PUT" && e.body.requirements === "LISTING_OFFER_ONLY";
    if (d.mode === "sync") validateSyncEntry(e);
    const family =
      (e.syncIssue === "category" || e.updateExisting) && d.mode === "sync"
        ? false
        : validateFamilyEntry(e, attributes, { sync: d.mode === "sync" });
    if (
      offerOnly &&
      (e.body.productType !== "PRODUCT" ||
        !/^[A-Z0-9]{10}$/.test(
          attributes?.merchant_suggested_asin?.[0]?.value || "",
        ) ||
        attributes.merchant_suggested_asin.length !== 1 ||
        attributes.merchant_suggested_asin[0].marketplace_id !== UK ||
        attributes?.condition_type?.length !== 1 ||
        attributes.condition_type[0].value !== "new_new" ||
        attributes.condition_type[0].marketplace_id !== UK ||
        Object.keys(attributes).some(
          (k) =>
            ![
              "merchant_suggested_asin",
              "condition_type",
              "purchasable_offer",
              "fulfillment_availability",
            ].includes(k),
        ))
    )
      throw Error(
        "Offer-only submissions require an exact UK ASIN and offer fields only.",
      );
    if (
      e.method === "PUT" &&
      !offerOnly &&
      !family &&
      !(
        d.mode === "sync" &&
        (e.syncIssue === "category" || e.updateExisting)
      ) &&
      (e.body.requirements !== "LISTING" ||
        attributes?.supplier_declared_has_product_identifier_exemption ||
        attributes?.parentage_level ||
        !/^\d{13}$/.test(
          attributes?.externally_assigned_product_identifier?.[0]?.value || "",
        ))
    )
      throw Error(
        "New products require a distinct manufacturer EAN/JAN; variant exemptions need separate review.",
      );
    if (
      d.mode === "create" &&
      (e.method !== "PUT" ||
        offerOnly ||
        e.body.requirements !== "LISTING" ||
        attributes?.brand?.[0]?.value !== "Amifa")
    )
      throw Error("Direct creation is for new Amifa catalogue products only.");
    const offers = attributes?.purchasable_offer;
    if (
      offers &&
      (offers.length !== 1 ||
        offers[0].currency !== "GBP" ||
        offers[0].marketplace_id !== UK ||
        !(offers[0].our_price?.[0]?.schedule?.[0]?.value_with_tax > 0))
    )
      throw Error("An explicit GBP price is required.");
    const stock = attributes?.fulfillment_availability;
    if (
      stock &&
      (stock.length !== 1 ||
        stock[0].fulfillment_channel_code !== "DEFAULT" ||
        !Number.isInteger(stock[0].quantity) ||
        stock[0].quantity < 0)
    )
      throw Error(
        "Stock must be a non-negative whole number of merchant-fulfilled units.",
      );
    if (
      e.method === "PUT" &&
      e.family?.role !== "parent" &&
      !(
        d.mode === "sync" &&
        (e.syncIssue === "category" || e.updateExisting)
      ) &&
      (!stock || !offers || (!family && stock[0].quantity <= 0))
    )
      throw Error("New products require a price and stock quantity.");
  }
  validateFamilyBatch(d.entries, { sync: d.mode === "sync" });
}
function baseline(r) {
  if (r?.status === 404) return "absent";
  return JSON.stringify(
    {
      status: r?.status,
      summaries: (r?.data?.summaries || []).map((s) => ({
        asin: s.asin,
        productType: s.productType,
      })),
      offers: r?.data?.offers || [],
      stock: r?.data?.fulfillmentAvailability || [],
      offerAttributes: r?.data?.attributes?.purchasable_offer || [],
      stockAttributes: r?.data?.attributes?.fulfillment_availability || [],
      issues: (r?.data?.issues || []).filter((i) => i.severity === "ERROR"),
    },
    (_key, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, v[k]]),
          )
        : v,
  );
}
function createWorker({
  db,
  getConfig,
  getToken,
  read,
  write,
  enqueueReadback,
  prepareImages = async (entry) => entry,
  now = Date.now,
  pause = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  function fact(tx, id, j) {
    // These are observed API request/response bytes and operational state, not
    // cached readiness calculations. The application derives readiness on replay.
    const payload = {
      id,
      sellerId: j.sellerId,
      marketplaceId: UK,
      entry: j.entry,
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
      revision: j.revision,
      status: j.status,
      error: j.error || "",
      validation: j.validation || null,
      result: j.result || null,
      submittedAt: j.submittedAt || 0,
      before: j.before || null,
      parentJobId: j.parentJobId || "",
      previewRequestId: j.previewRequestId || "",
      publishRequestId: j.publishRequestId || "",
      reuseParent: !!j.reuseParent,
      directCreate: !!j.directCreate,
      ...(j.syncMode ? { syncMode: true } : {}),
    };
    streams.append(tx, db, `amazon-prepare-${id}-${j.revision}`,
      {
        type: "amazonPrepare/job",
        payload,
        creator: "amazon-preparation-function",
        timestamp: new Date(j.updatedAt),
      },
    );
    const phase = j.publishRequestId
      ? `publish:${j.publishRequestId}`
      : "preview";
    const state = ["queued", "publish_queued"].includes(j.status)
      ? "requested"
      : j.status === "blocked" || j.status === "unknown"
        ? "failed"
        : ["ready", "submitted"].includes(j.status)
          ? "completed"
          : "claimed";
    tx.set(db.collection("sync").doc(`amazon-prepare-${id}-${j.revision}`), {
      eventType: `amazon/sync_${state}`,
      requestId: `prepare:${id}:${phase}`,
      creator: j.creator,
      processor: "amazon-preparation-worker",
      createdAtMs: j.updatedAt,
      timestamp: new Date(j.updatedAt),
      payload: {
        sku: j.entry.sku,
        status: j.status,
        error: state === "failed" ? j.error || "" : "",
      },
    });
  }
  async function enqueue(id, data) {
    validateRequest(data);
    const config = getConfig();
    if (config.marketplaceId !== UK || config.sellerId !== data.sellerId)
      throw Error(
        "The configured Amazon seller changed. Refresh the catalogue.",
      );
    const ref = db.collection(REQUESTS).doc(id);
    await db.runTransaction(async (tx) => {
      const request = await tx.get(ref);
      if (request.data()?.queuedAt) return;
      const at = now();
      const jobs =
        data.mode === "publish"
          ? await Promise.all(
              [...new Set(data.jobIds)].map((j) =>
                tx.get(db.collection(JOBS).doc(j)),
              ),
            )
          : [];
      if (["preview", "create", "sync"].includes(data.mode))
        for (const entry of data.entries) {
          const jobId = hash(`${id}:${entry.sku}`);
          const j = {
            entry,
            ...(["create", "sync"].includes(data.mode)
              ? {
                  publishRequestId: id,
                  directCreate: true,
                  ...(data.mode === "sync" ? { syncMode: true } : {}),
                }
              : { previewRequestId: id }),
            ...(entry.family?.role === "child"
              ? { parentJobId: hash(`${id}:${entry.family.parentSku}`) }
              : {}),
            sellerId: config.sellerId,
            creator: data.creator,
            createdAt: at,
            updatedAt: at,
            status: ["create", "sync"].includes(data.mode)
              ? "publish_queued"
              : "queued",
            dueAt: at,
            leaseUntil: 0,
            lease: "",
            attempts: 0,
            revision: 0,
            error: "",
          };
          tx.create(db.collection(JOBS).doc(jobId), j);
          fact(tx, jobId, j);
        }
      else {
        const selectedIds = new Set(jobs.map((snap) => snap.id));
        for (const snap of jobs) {
          const child = snap.data();
          if (!child?.parentJobId) continue;
          const parent = jobs.find((p) => p.id === child.parentJobId)?.data();
          if (
            !selectedIds.has(child.parentJobId) ||
            parent?.status !== "ready" ||
            !valid(parent.validation)
          )
            throw Error(
              "Publish the validated parent together with its children.",
            );
        }
        for (const snap of jobs) {
          const old = snap.data();
          // A row that has become ineligible does not prevent its neighbours.
          if (
            !old ||
            old.sellerId !== config.sellerId ||
            old.status !== "ready" ||
            !valid(old.validation)
          )
            continue;
          const expired = at - old.updatedAt > 1800000;
          const j = {
            ...old,
            status: expired ? "blocked" : "publish_queued",
            error: expired ? "Preview expired. Check this product again." : "",
            publishRequestId: id,
            updatedAt: at,
            dueAt: expired ? Number.MAX_SAFE_INTEGER : at,
            revision: old.revision + 1,
          };
          tx.set(snap.ref, j);
          fact(tx, snap.id, j);
        }
      }
      tx.update(ref, { queuedAt: at, error: "" });
    });
  }
  async function finish(ref, lease, changes) {
    await db.runTransaction(async (tx) => {
      const old = (await tx.get(ref)).data();
      if (!old || old.lease !== lease) return;
      const j = {
        ...old,
        ...changes,
        updatedAt: now(),
        lease: "",
        leaseUntil: 0,
        revision: old.revision + 1,
      };
      tx.set(ref, j);
      fact(tx, ref.id, j);
    });
  }
  async function step(ref) {
    const lease = randomUUID();
    const job = await db.runTransaction(async (tx) => {
      const j = (await tx.get(ref)).data();
      if (!j || j.dueAt > now() || j.leaseUntil > now()) return null;
      if (
        ![
          "queued",
          "publish_queued",
          "publishing",
          "readback_pending",
        ].includes(j.status)
      )
        return null;
      tx.update(ref, { lease, leaseUntil: now() + 240000 });
      tx.set(
        db.collection("sync").doc(`amazon-prepare-claimed-${ref.id}-${lease}`),
        {
          eventType: "amazon/sync_claimed",
          requestId: `prepare:${ref.id}:${j.publishRequestId ? `publish:${j.publishRequestId}` : "preview"}`,
          creator: j.creator,
          processor: "amazon-preparation-worker",
          createdAtMs: now(),
          timestamp: new Date(now()),
          payload: { sku: j.entry.sku },
        },
      );
      return j;
    });
    if (!job) return;
    const done = (changes) =>
      finish(ref, lease, { dueAt: Number.MAX_SAFE_INTEGER, ...changes });
    // Never retry a possibly delivered write. Recover by observation only.
    if (["publishing", "readback_pending"].includes(job.status)) {
      const attributes =
        job.entry.method === "PUT"
          ? job.entry.body.attributes
          : Object.fromEntries(
              job.entry.body.patches.map((p) => [
                p.path.replace("/attributes/", ""),
                p.value,
              ]),
            );
      const quantity = attributes.fulfillment_availability?.find(
        (a) => a.fulfillment_channel_code === "DEFAULT",
      )?.quantity;
      const priceGBP = attributes.purchasable_offer?.find(
        (o) => o.currency === "GBP",
      )?.our_price?.[0]?.schedule?.[0]?.value_with_tax;
      await enqueueReadback(ref.id, job.creator, job.entry.sku, {
        ...(quantity !== undefined ? { quantity } : {}),
        ...(priceGBP !== undefined ? { priceGBP } : {}),
        ...(job.syncMode &&
        (job.entry.method === "PATCH" || job.entry.updateExisting)
          ? {
              attributes: Object.fromEntries(
                (job.entry.syncPatches || job.entry.body.patches || [])
                  .filter(
                    (p) =>
                      ![
                        "/attributes/purchasable_offer",
                        "/attributes/fulfillment_availability",
                      ].includes(p.path),
                  )
                  .map((p) => [
                    p.path.replace("/attributes/", ""),
                    p.op === "delete" ? [] : p.value,
                  ]),
              ),
            }
          : {}),
        ...(job.syncMode &&
        (job.entry.syncIssue === "category" || job.entry.updateExisting)
          ? { productType: job.entry.body.productType }
          : {}),
        ...(job.entry.family
          ? {
              parentage: job.entry.family.role,
              variationTheme: job.entry.family.theme,
              ...(job.entry.family.role === "child"
                ? { parentSku: job.entry.family.parentSku }
                : {}),
            }
          : {}),
      });
      await done({
        status: job.status === "publishing" ? "unknown" : "submitted",
        error:
          job.status === "publishing"
            ? "The write outcome is uncertain. Automatic readback was queued; review Amazon before preparing another update."
            : "",
      });
      return;
    }
    let sending = false,
      lockRef;
    try {
      const config = getConfig();
      if (config.sellerId !== job.sellerId || config.marketplaceId !== UK)
        throw Error("Configured seller changed. Refresh and prepare again.");
      const accessToken = await getToken(config);
      // A child is never sent before the parent is observed on Amazon. A
      // queued/uncertain parent remains visible while this job waits for it.
      if (job.parentJobId && job.status === "publish_queued") {
        const parent = (
          await db.collection(JOBS).doc(job.parentJobId).get()
        ).data();
        if (!parent || parent.status === "blocked")
          throw Error(
            "The parent could not be published. No child was submitted; resolve the parent first.",
          );
        if (
          !["submitted", "readback_pending", "unknown"].includes(parent.status)
        ) {
          await done({
            status: "publish_queued",
            dueAt: now() + 10000,
            error: "Waiting for the parent to be published.",
          });
          return;
        }
        const observedParent = await read({
          config,
          accessToken,
          sku: job.entry.family.parentSku,
        });
        if (!matchingParent(observedParent, job.entry)) {
          const waited = now() - (parent.submittedAt || parent.updatedAt);
          const parentErrors = (observedParent.data?.issues || []).filter(
            (i) => i.severity === "ERROR",
          );
          if (parentErrors.length)
            throw Error(
              `Amazon rejected the parent. No child was submitted: ${parentErrors.map((i) => `${i.code}: ${i.message}`).join(" · ")}`,
            );
          if (waited > 86400000)
            throw Error(
              "Amazon has not confirmed the parent after 24 hours. No child was submitted; check the parent feedback and retry this listing.",
            );
          await done({
            status: "publish_queued",
            dueAt: now() + (waited > 600000 ? 60000 : 10000),
            error:
              "Waiting for Amazon to confirm the parent. Children will continue automatically.",
          });
          return;
        }
      }
      const before = await read({ config, accessToken, sku: job.entry.sku });
      if (before.status !== 200 && before.status !== 404)
        throw Error(`Could not read Amazon SKU (HTTP ${before.status}).`);
      const reuseParent =
        job.entry.family?.role === "parent" &&
        matchingParent(before, job.entry);
      const ownAmifa =
        String(
          before.data?.attributes?.brand?.[0]?.value || "",
        ).toLowerCase() === "amifa";
      const ownIdentity =
        ownAmifa &&
        (job.entry.syncIssue !== "presence" ||
          job.entry.family?.role === "parent" ||
          !(before.data?.summaries || []).some((s) => s.asin)) &&
        (job.entry.syncIssue === "category" ||
          job.entry.updateExisting ||
          (job.entry.family?.role === "parent" &&
            before.data?.attributes?.parentage_level?.[0]?.value ===
              "parent") ||
          ["externally_assigned_product_identifier", "part_number"].some(
            (field) => {
              const expected = job.entry.body.attributes?.[field]?.[0]?.value;
              return (
                expected &&
                before.data?.attributes?.[field]?.some(
                  (v) => v.value === expected,
                )
              );
            },
          ));
      if (
        job.syncMode &&
        (job.entry.syncIssue === "category" || job.entry.updateExisting) &&
        before.status !== 200
      )
        throw Error(
          "Refresh this existing listing before changing its category.",
        );
      if (
        job.entry.method === "PUT" &&
        before.status !== 404 &&
        !reuseParent &&
        !(job.syncMode && ownIdentity)
      ) {
        if (job.syncMode)
          await enqueueReadback(ref.id, job.creator, job.entry.sku, {});
        throw Error(
          job.syncMode
            ? "This seller SKU already exists. An Amazon refresh has been queued; wait for it, then sync this listing as an update."
            : "This seller SKU already exists. Refresh the catalogue and prepare it as an update.",
        );
      }
      if (
        job.entry.method === "PATCH" &&
        (before.status !== 200 ||
          (!job.syncMode &&
            (before.data?.issues || []).some((i) => i.severity === "ERROR")) ||
          (before.data?.attributes?.parentage_level || []).some(
            (v) => v.value === "parent",
          ))
      )
        throw Error(
          "The existing SKU is missing, is a variation parent, or has an Amazon error. Refresh and resolve this product later.",
        );
      if (
        job.syncMode &&
        before.status === 200 &&
        !ownAmifa &&
        !["quantity", "price"].includes(job.entry.syncIssue) &&
        !(job.entry.method === "PATCH" &&
          job.entry.body.patches.every((p) =>
            p.op === "replace" &&
            ["/attributes/purchasable_offer", "/attributes/fulfillment_availability"].includes(p.path)))
      )
        throw Error(
          "Content sync is available only for Amifa products owned by this catalogue.",
        );
      if (job.entry.method === "PATCH") {
        const paths = job.entry.body.patches.map((p) => p.path);
        const offers = before.data?.attributes?.purchasable_offer || [];
        if (
          paths.includes("/attributes/purchasable_offer") &&
          (offers.length > 1 ||
            offers.some(
              (o) =>
                (o.audience && o.audience !== "ALL") ||
                (o.marketplace_id && o.marketplace_id !== UK),
            ))
        )
          throw Error(
            "This SKU has multiple or business offers. Review its pricing separately before syncing.",
          );
        if (
          paths.includes("/attributes/fulfillment_availability") &&
          (before.data?.fulfillmentAvailability || []).some(
            (a) => a.fulfillmentChannelCode !== "DEFAULT",
          )
        )
          throw Error(
            "This SKU uses another fulfilment channel. Review its stock separately before syncing.",
          );
      }
      if (job.status === "queued") {
        if (reuseParent) {
          await done({
            status: "ready",
            validation: {
              status: 200,
              data: { status: "VALID", issues: [] },
              source: "existing-parent-read",
            },
            validatedAt: now(),
            before,
            reuseParent: true,
            error:
              "Existing matching parent will be reused; it will not be overwritten.",
          });
          return;
        }
        const response = await write({
          config,
          accessToken,
          entry: job.entry,
          preview: true,
        });
        if (response.status === 429 || response.status >= 500) {
          await done({
            status: job.attempts >= 4 ? "blocked" : "queued",
            attempts: job.attempts + 1,
            dueAt:
              job.attempts >= 4
                ? Number.MAX_SAFE_INTEGER
                : now() +
                  Math.max(
                    60000 * 2 ** job.attempts,
                    Number(response.retryAfter || 0) * 1000,
                  ),
            validation: response,
            before,
            error: "Amazon is busy. Preview will retry automatically.",
          });
        } else
          await done({
            status: valid(response) ? "ready" : "blocked",
            validation: response,
            validatedAt: now(),
            before,
            error: valid(response)
              ? ""
              : errors(response) ||
                `Amazon did not validate this product (HTTP ${response.status}, ${response.data?.status || "no status"}).`,
          });
        return;
      }
      if (
        !job.directCreate &&
        (now() - (job.validatedAt || job.createdAt) > 1800000 ||
          !valid(job.validation))
      )
        throw Error("Preview expired or is invalid. Check this product again.");
      if (!job.directCreate && baseline(before) !== baseline(job.before))
        throw Error(
          "Amazon price, stock or identity changed since preview. Refresh and check this product again.",
        );
      if (job.reuseParent || (job.directCreate && reuseParent)) {
        if (!reuseParent)
          throw Error("The existing parent changed. Check this family again.");
        await done({
          status: "readback_pending",
          dueAt: now(),
          submittedAt: now(),
          result: { status: 200, ok: true, data: { status: "REUSED_PARENT" } },
          reuseParent: true,
          error: "Existing matching parent reused; no parent write was made.",
        });
        return;
      }
      let writeEntry =
        job.syncMode &&
        (job.entry.syncIssue === "category" || job.entry.updateExisting)
          ? {
              ...job.entry,
              body: {
                ...job.entry.body,
                attributes: { ...before.data.attributes },
              },
            }
          : job.entry;
      if (job.entry.updateExisting)
        for (const patch of job.entry.syncPatches || []) {
          const key = patch.path.replace("/attributes/", "");
          if (patch.op === "delete") delete writeEntry.body.attributes[key];
          else writeEntry.body.attributes[key] = patch.value;
        }
      writeEntry = await prepareImages(writeEntry);
      lockRef = db
        .collection(LOCKS)
        .doc(hash(`${job.sellerId}:${job.entry.sku}`));
      const claimed = await db.runTransaction(async (tx) => {
        const current = (await tx.get(ref)).data(),
          lock = (await tx.get(lockRef)).data();
        if (current?.lease !== lease) return false;
        if (lock?.until > now() && lock.jobId !== ref.id) return false;
        tx.set(lockRef, { jobId: ref.id, until: now() + 300000 });
        const j = {
          ...current,
          entry: writeEntry,
          ...(job.syncMode ? { before } : {}),
          status: "publishing",
          updatedAt: now(),
          revision: current.revision + 1,
        };
        tx.set(ref, j);
        fact(tx, ref.id, j);
        return true;
      });
      if (!claimed && job.syncMode) {
        await done({
          status: "publish_queued",
          dueAt: now() + 10000,
          error: "Waiting for another update of this SKU to finish.",
        });
        return;
      }
      if (!claimed)
        throw Error(
          "Another update for this SKU is running. Check it again after that update finishes.",
        );
      sending = true;
      const result = await write({
        config,
        accessToken,
        entry: writeEntry,
        preview: false,
      });
      const accepted =
        result.ok &&
        result.data?.status === "ACCEPTED" &&
        !(result.data?.issues || []).some((i) => i.severity === "ERROR");
      const uncertain =
        !accepted &&
        result.data?.status !== "INVALID" &&
        !(result.data?.issues || []).some((i) => i.severity === "ERROR") &&
        !(result.status >= 400 && result.status < 500);
      // Save the response before enqueuing readback, so a queue failure cannot
      // cause resubmission. The scheduler repairs readback_pending jobs.
      await done({
        result,
        submittedAt: now(),
        status: accepted
          ? "readback_pending"
          : uncertain
            ? "publishing"
            : "blocked",
        dueAt: accepted || uncertain ? now() : Number.MAX_SAFE_INTEGER,
        error: accepted
          ? ""
          : errors(result) ||
            `Amazon submission returned HTTP ${result.status}; check again before retrying.`,
      });
    } catch (e) {
      await done({
        ...(sending ? { submittedAt: now() } : {}),
        status: sending ? "publishing" : "blocked",
        dueAt: sending ? now() : Number.MAX_SAFE_INTEGER,
        error: e.message || String(e),
      });
    }
  }
  async function tick() {
    const start = now();
    for (let n = 0; n < 100 && now() - start < 170000; n++) {
      const snap = await db
        .collection(JOBS)
        .where("dueAt", "<=", now())
        .limit(10)
        .get();
      const next = snap.docs.find((d) => d.data().leaseUntil <= now());
      if (!next) break;
      await step(next.ref);
      await pause(1100);
    }
  }
  return { enqueue, step, tick };
}
module.exports = {
  createWorker,
  validateRequest,
  valid,
  baseline,
  REQUESTS,
  JOBS,
};
