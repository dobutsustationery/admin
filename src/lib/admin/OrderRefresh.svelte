<script lang="ts">
  import { onMount } from "svelte";
  import {
    doc,
    collection,
    onSnapshot,
    writeBatch,
    serverTimestamp,
  } from "firebase/firestore";
  import { RefreshCw } from "lucide-svelte";
  import { environment, firestore } from "$lib/firebase";
  import { user } from "$lib/globals";
  import { store } from "$lib/store";
  import { selectStore } from "$lib/select-store";
  import type { SyncEvent } from "$lib/sync-queue-slice";
  import { toMs } from "$lib/shopify-sync-model";
  const staging = environment === "staging";
  let state: {
    lastSuccessAtMs?: number;
    lastError?: string;
    notificationError?: string;
    leaseUntilMs?: number;
  } = {};
  let readError = "",
    writeError = "",
    sending = false,
    now = Date.now();
  const time = (e: SyncEvent) => toMs(e.timestamp) || e.createdAtMs || 0;
  const events = selectStore(store, (s) => s.syncQueue.eventsById);
  // A newly queued write may have no server timestamp yet. Match this
  // request by ID so the previous worker failure cannot hide a retry.
  let pendingId = "";
  function latestRefresh(events: Record<string, SyncEvent>, pending: string) {
    let result: SyncEvent | undefined;
    for (const event of Object.values(events)) {
      if (
        (!pending || event.requestId === pending) &&
        event.payload?.mode === "orders" &&
        event.eventType.startsWith("amazon/sync_") &&
        (!result || time(event) > time(result))
      )
        result = event;
    }
    return result;
  }
  $: latest = latestRefresh($events, pendingId);
  onMount(() => {
    const stop = onSnapshot(
      doc(firestore, "amazon_order_sync_state", "default"),
      (snap) => (state = snap.data() || {}),
      (error) => (readError = error.message),
    );
    const timer = setInterval(() => (now = Date.now()), 10000);
    return () => {
      stop();
      clearInterval(timer);
    };
  });
  $: at = latest ? time(latest) : 0;
  $: phase = latest?.eventType;
  $: if (
    pendingId &&
    ($events["amazon-orders-" + pendingId + "-completed"] ||
      $events["amazon-orders-" + pendingId + "-failed"])
  )
    pendingId = "";
  $: queued = phase === "amazon/sync_requested" || (!!pendingId && !phase);
  $: active = queued || phase === "amazon/sync_claimed";
  $: running = (state.leaseUntilMs || 0) > now;
  $: delayed = active && at > 0 && now - at > 360000 && !running;
  $: busy = sending || (active && !delayed) || running;
  $: error =
    writeError ||
    readError ||
    (delayed
      ? "No response after six minutes. Check Activity before retrying."
      : "") ||
    (!busy &&
      (state.lastError ||
        (phase === "amazon/sync_failed" &&
          at >= (state.lastSuccessAtMs || 0) &&
          (latest?.payload?.error || "Amazon refresh failed."))));
  async function refresh() {
    if (busy || staging || !$user?.uid) return;
    sending = true;
    writeError = "";
    try {
      const ref = doc(collection(firestore, "request_amazon_orders"));
      const batch = writeBatch(firestore);
      batch.set(ref, { creator: $user.uid, createdAt: serverTimestamp() });
      batch.set(
        doc(firestore, "sync", "amazon-orders-" + ref.id + "-requested"),
        {
          eventType: "amazon/sync_requested",
          requestId: ref.id,
          creator: $user.uid,
          timestamp: serverTimestamp(),
          createdAtMs: Date.now(),
          payload: { mode: "orders" },
        },
      );
      pendingId = ref.id;
      await batch.commit();
    } catch (e) {
      pendingId = "";
      writeError = (e as Error).message;
    } finally {
      sending = false;
    }
  }
</script>

<section aria-label="Amazon order sync">
  <button
    class="action"
    disabled={busy || staging || !$user?.uid}
    on:click={refresh}><RefreshCw size={18} />Refresh Amazon orders</button
  >
  <small role="status">
    {#if staging}Live refresh is disabled on staging.
    {/if}
    {#if busy}{queued && !running
        ? "Refresh queued…"
        : "Checking Amazon orders…"}
    {/if}
    {#if state.lastSuccessAtMs}Last checked {new Date(
        state.lastSuccessAtMs,
      ).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      })}{:else if !busy}No Amazon check recorded{/if}
  </small>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if state.notificationError}<p role="alert">
      Amazon notifications failed. {state.notificationError}
    </p>{/if}
</section>

<style>
  section {
    display: flex;
    align-items: flex-end;
    flex-direction: column;
    gap: 0.45rem;
    text-align: right;
    max-width: 32rem;
  }
  small {
    color: var(--muted);
    font-size: 0.85rem;
  }
  p {
    color: #912f1e;
    overflow-wrap: anywhere;
    margin: 0;
  }
  @media (max-width: 720px) {
    section {
      align-items: flex-start;
      text-align: left;
    }
  }
</style>
