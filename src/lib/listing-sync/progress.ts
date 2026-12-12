import type { Listing } from "./model";
import { fields } from "./model";
import type { Receipt } from "./requests";
import type { SyncQueueState } from "../sync-queue-slice";

export function progress(
  receipts: Record<string, Receipt>,
  queue: SyncQueueState,
  now: number,
) {
  const result: Record<string, string> = {};
  const failures = new Map<string, string[]>();
  for (const [key, { id, field, at }] of Object.entries(receipts)) {
    const job = queue.jobsById[id];
    if (job?.status === "failed") {
      if (!failures.has(id)) failures.set(id, []);
      failures.get(id)!.push(key);
    }
    if (job?.status === "completed") result[key] = "done:" + job.updatedAtMs;
    if (
      job?.status === "queued" ||
      job?.status === "processing" ||
      (!job && now - at < 120000)
    )
      result[key] = fields[field] + " · " + (job?.status || "queued");
  }
  if (failures.size) {
    for (const event of Object.values(queue.eventsById)) {
      const keys = failures.get(event.requestId || "");
      const reason = event.payload?.error || event.payload?.response?.error;
      if (keys && reason)
        for (const key of keys) result[key] = "Failed · " + reason;
    }
    for (const key of [...failures.values()].flat())
      result[key] ||= "Failed · see Activity for the server response.";
  }
  return result;
}
export function withProgress(
  rows: Listing[],
  receipts: Record<string, Receipt>,
  jobs: Record<string, string>,
  etsyResults: Record<string, any>,
  errors: Record<string, string>,
  checked: Record<string, number> = {},
) {
  return rows.map((r) => {
    const receipt = receipts[r.id];
    const result = r.channel === "Etsy" && etsyResults[r.key];
    const settled = result && (!receipt || result.requestId === receipt.id);
    const submitted = r.amazon?.members?.some(
      (m) => m.job?.publishRequestId === receipt?.id && receipt,
    );
    const message = receipt && !settled && !submitted ? jobs[r.id] : "";
    const readAt = r.etsy?.remote?.observedAtMs || checked[r.channel] || 0;
    const doneAt = message?.startsWith("done:") ? Number(message.slice(5)) : 0;
    if (
      receipt &&
      !submitted &&
      !settled &&
      (!message || doneAt) &&
      !errors[receipt.id]
    ) {
      if (readAt < Math.max(receipt.at, doneAt)) {
        return {
          ...r,
          recheck: doneAt
            ? "Sent · Check the store to confirm."
            : "Outcome unknown · Check the store before retrying.",
        };
      }
      return r;
    }
    const failure =
      errors[receipt?.id] ||
      (settled && !result.success && r.changes.length ? result.error : "") ||
      (message?.startsWith("Failed") ? message : "");
    if (failure && r.changes.length)
      return {
        ...r,
        failure,
        changes: [...r.changes, { field: "help" as const, note: failure }],
      };
    if (message && !failure)
      return {
        ...r,
        pending: message,
        changes: r.changes.filter((c) => c.field !== receipt.field),
      };
    return r;
  });
}
