<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { page } from "$app/stores";
  import { doc, onSnapshot } from "firebase/firestore";
  import { firestore } from "$lib/firebase";
  import { user } from "$lib/user-store";
  import { store, initialSyncReady } from "$lib/store";
  import { selectStore } from "$lib/select-store";
  import {
    selectShopifyListingInputs,
    selectAmazonListingInputs,
    selectAmazonSyncRows,
    selectMarketplaceListingInputs,
  } from "$lib/listing-view-selectors";
  import { UK_MARKETPLACE } from "$lib/amazon-audit";
  import { projectMarketplaceIssues } from "$lib/amazon-marketplace-issues";
  import { amazonRows } from "$lib/listing-sync/amazon";
  import { shopifyRows, etsyRows } from "$lib/listing-sync/catalogue";
  import {
    channels,
    states,
    fields,
    label,
    scope,
    grouped,
    buckets,
    eligible,
    locked,
    needsCheck,
    matches,
    type Coverage,
    type Listing,
    type Channel,
    type Field,
    type Status,
  } from "$lib/listing-sync/model";
  import { etsyFeed, etsyResults, coverage } from "$lib/listing-sync/feeds";
  import { submit, type Receipt } from "$lib/listing-sync/requests";
  import { progress, withProgress } from "$lib/listing-sync/progress";
  import ListingRow from "./ListingRow.svelte";

  const local = selectStore(store, selectShopifyListingInputs);
  const amazon = selectStore(store, selectAmazonListingInputs);
  const europe = selectStore(store, selectMarketplaceListingInputs);
  const shop = selectStore(store, (s) => s.shopifyCatalog);
  const audit = selectStore(store, (s) => s.amazonAudit);
  const etsy = etsyFeed(firestore),
    results = etsyResults(firestore);
  const statusKeys = Object.keys(states) as Status[];
  let query = "",
    market = "",
    brand = "",
    view: Status = "action",
    now = Date.now(),
    busy = false,
    notice = "",
    error = "";
  let selection = new Set<string>(),
    selectedField: Field | null = null;
  let openRows = new Set<string>(),
    opened: Partial<Record<Field, boolean>> = {},
    all = new Set<Field>(),
    limit = 30;
  let receipts: Record<string, Receipt> = {},
    errors: Record<string, string> = {},
    jobs: Record<string, string> = {};
  // Restore navigation context, never a previous selection for writing.
  const capture = () => ({
    query,
    market,
    brand,
    view,
    opened,
    all: [...all],
    openRows: [...openRows],
    limit,
  });
  export const snapshot = {
    capture,
    restore(saved: ReturnType<typeof capture>) {
      ({ query, market, brand, view, opened, limit } = saved);
      all = new Set(saved.all);
      openRows = new Set(saved.openRows);
      clearSelection();
    },
  };
  const watching = new Map<string, () => void>();
  function refreshJobs() {
    if (!Object.keys(receipts).length && !Object.keys(jobs).length) return;
    const next = progress(receipts, store.getState().syncQueue, now);
    if (JSON.stringify(next) !== JSON.stringify(jobs)) jobs = next;
  }
  function restore(uid: string) {
    for (const stop of watching.values()) stop();
    watching.clear();
    errors = {};
    receipts = {};
    if (uid)
      try {
        receipts =
          JSON.parse(localStorage.getItem("listing-sync:" + uid) || "{}") || {};
      } catch {
        receipts = {};
      }
  }
  function watch(active: Record<string, Receipt>, time: number) {
    refreshJobs();
    for (const [key, r] of Object.entries(active)) {
      if (
        !key.startsWith("amazon:") ||
        time - r.at > 120000 ||
        watching.has(r.id)
      )
        continue;
      const stop = onSnapshot(
        doc(firestore, "request_amazon_prepare", r.id),
        (s) => {
          if (s.data()?.error) errors = { ...errors, [r.id]: s.data()?.error };
          if (s.data()?.error || s.data()?.queuedAt) stop();
        },
        (e) => (error = e.message),
      );
      watching.set(r.id, stop);
    }
  }
  $: restore($user?.uid || "");
  $: watch(receipts, now);
  onMount(() => {
    const stop = selectStore(store, (s) => s.syncQueue).subscribe(refreshJobs);
    const timer = setInterval(() => (now = Date.now()), 30000);
    return () => {
      stop();
      clearInterval(timer);
    };
  });
  onDestroy(() => {
    for (const stop of watching.values()) stop();
  });
  function clearSelection() {
    selection = new Set();
    selectedField = null;
  }
  function reset(..._scope: unknown[]) {
    clearSelection();
    limit = 30;
  }
  function toggle<T>(set: Set<T>, key: T) {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    return next;
  }
  function select(field: Field, row: Listing) {
    selection = toggle(
      selectedField === field ? selection : new Set<string>(),
      row.id,
    );
    selectedField = selection.size ? field : null;
  }
  $: channel = channels.find(
    (c) => c.toLowerCase() === $page.url.searchParams.get("channel"),
  );
  $: if (channel !== "Amazon") {
    market = "";
    brand = "";
  }
  $: reset(channel, market, brand, view, query);
  $: checks = coverage($shop, $etsy, $audit);
  $: shownChecks = checks.filter(
    (c) =>
      (!channel || channel === c.channel) && (!market || market === c.market),
  );
  $: gaps = shownChecks.filter((c) => needsCheck(c, now));
  $: stores = checks.filter((c) => c.market);
  $: ready = $initialSyncReady && $local.inventory.initialized;
  $: hasShopify = $shop.hasCompletedFullSync;
  $: shopRows = ready
    ? shopifyRows($local).map((r) =>
        !hasShopify && r.changes.some((c) => c.field === "create")
          ? { ...r, changes: [] }
          : r,
      )
    : [];
  $: craftRows =
    ready && $etsy.ready
      ? etsyRows(
          $local,
          $etsy.listings,
          $etsy.mappings,
          $etsy.meta.canWrite !== false,
        )
      : [];
  $: plans = ready ? selectAmazonSyncRows($amazon) : [];
  $: offers = ready ? projectMarketplaceIssues($europe, true) : [];
  $: families = amazonRows(plans, offers);
  $: brands = [
    ...new Set(families.map((r) => r.brand || "").filter(Boolean)),
  ].sort();
  $: base = [...shopRows, ...craftRows, ...families];
  $: checkedShopify = $shop.lastSyncCompletedAtMs;
  $: checkedUK = checks.find((c) => c.market === UK_MARKETPLACE)?.at || 0;
  $: rows = withProgress(base, receipts, jobs, $results, errors, {
    Shopify: checkedShopify,
    Amazon: checkedUK,
  });
  $: exact = !!query.trim() && rows.some((r) => matches(r, query, true));
  $: filtered = scope(rows, channel || "", market, brand);
  $: found = (exact ? rows : filtered).filter((r) => matches(r, query, exact));
  $: lists = buckets(filtered, checks, now);
  $: groups = grouped(lists.action);
  $: searching = !!query.trim();
  $: flat = searching ? found : lists[view];
  $: blocked = (r: Listing) => locked(r, checks, now);
  $: readyRows = (rows: Listing[], f: Field) =>
    eligible(rows, f, selectedField === f ? selection : new Set(), blocked);
  $: checkChannels = channels.filter(
    (channel) =>
      shownChecks.some((c) => c.channel === channel) &&
      !shownChecks.some((c) => c.channel === channel && c.running),
  );
  const plural = (n: number) => n + " listing" + (n === 1 ? "" : "s");
  function destinations(rows: Listing[]) {
    return channels
      .map((c) => c + " " + rows.filter((r) => r.channel === c).length)
      .join(" · ");
  }
  function freshness(c: Coverage, time: number) {
    const minutes = Math.max(0, Math.floor((time - c.at) / 60000));
    return c.running
      ? "Checking…"
      : c.error
        ? "Failed · " + c.error
        : !c.at
          ? "Never checked"
          : c.incomplete
            ? "Incomplete"
            : minutes < 1
              ? "Just checked"
              : minutes < 60
                ? minutes + " min ago"
                : new Date(c.at).toLocaleString();
  }
  async function run(operation: Parameters<typeof submit>[3]) {
    if (busy || !$user?.uid) return;
    const uid = $user.uid;
    busy = true;
    error = "";
    notice = "";
    try {
      if ("rows" in operation) {
        const actual = eligible(
          searching ? found : lists.action,
          operation.field,
          new Set(operation.rows.map((r) => r.id)),
          blocked,
        );
        if (!operation.rows.length || actual.length !== operation.rows.length)
          throw Error("The selection changed. Review it again.");
        operation.rows = actual;
      }
      const sent = await submit(firestore, uid, $audit.sellerId, operation);
      if ("check" in operation)
        notice = "Check queued · " + operation.check.join(", ");
      else {
        receipts = { ...receipts, ...sent };
        try {
          localStorage.setItem("listing-sync:" + uid, JSON.stringify(receipts));
        } catch {
          error =
            "Queued, but this browser could not save the request references.";
        }
        clearSelection();
        notice =
          label(operation.field) +
          " queued for " +
          plural(operation.rows.length) +
          ". Check the store after processing to confirm.";
      }
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  function recheck(r: Listing) {
    if (r.channel === "Amazon" && r.recheck)
      return run({ check: ["Amazon"], market: UK_MARKETPLACE });
    run({ check: [r.channel], row: r });
  }
</script>

<svelte:head><title>Listing sync · Dobutsu Admin</title></svelte:head>

<section class="workspace">
  <header>
    <h1>Listing sync</h1>
    <input
      type="search"
      aria-label="Find a product or code"
      placeholder="Find a product, JAN, SKU or ASIN"
      bind:value={query}
    />
    <button
      disabled={busy || !checkChannels.length}
      on:click={() => run({ check: checkChannels, market })}>Check now</button
    >
    <a href="/sync-status">Activity</a>
  </header>
  <div class="tabs">
    {#each ["", ...channels] as c}
      <a
        class:active={(channel || "") === c}
        href={c ? "/listing-sync?channel=" + c.toLowerCase() : "/listing-sync"}
        >{c || "All channels"}</a
      >
    {/each}
    {#if channel}<a
        class="tools"
        href={"/" + channel.toLowerCase() + "-listings"}>{channel} tools ↗</a
      >{/if}
  </div>
  {#if channel === "Amazon"}
    <div class="filters">
      <select bind:value={market} aria-label="Amazon store"
        ><option value="">All stores</option>{#each stores as c}<option
            value={c.market}>{c.name}</option
          >{/each}</select
      >
      <select bind:value={brand} aria-label="Brand"
        ><option value="">All brands</option>{#each brands as b}<option
            >{b}</option
          >{/each}</select
      >
      <a href="/amazon-categories">Category mapping</a>
    </div>
  {/if}
  <details class="coverage" open={shownChecks.some((c) => c.error)}>
    <summary
      ><strong>Store coverage</strong> · {shownChecks.length - gaps.length} of {shownChecks.length}
      checked in the last 24 hours
      {#if gaps.length}<span> · {gaps.length} to check</span>{/if}
      {#if shownChecks.some((c) => c.running)}
        · Checking…{/if}
    </summary>
    {#each shownChecks as c}
      <div class="store">
        <strong>{c.name}</strong>
        <div class:warn={needsCheck(c, now)}>{freshness(c, now)}</div>
        <button
          disabled={busy || c.running}
          on:click={() => run({ check: [c.channel], market: c.market })}
          >Check {c.name}</button
        >
      </div>
    {/each}
  </details>
  {#if notice}<p role="status">
      {notice} <a href="/sync-status">View activity</a>
    </p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  <div class="filters">
    {#each statusKeys as status}
      <button
        class:chosen={view === status && !searching}
        on:click={() => {
          query = "";
          view = status;
        }}>{states[status]} <strong>{lists[status].length}</strong></button
      >
    {/each}
  </div>
  {#if !ready}<p>Loading inventory…</p>
  {:else if searching || view !== "action"}
    {#if searching}
      <p>
        {plural(flat.length)} · {exact
          ? "Exact code across all channels, stores, brands and statuses"
          : "All statuses in these stores"} ·
        <button on:click={() => (query = "")}>Clear search</button>
      </p>
    {:else if view === "unchecked"}<p>
        Check the stores above to refresh missing, failed or older reads.
        Listings from stores never read may be missing.
      </p>{/if}
    {#each flat.slice(0, limit) as row (row.id)}
      <ListingRow
        {row}
        field={null}
        query={query.trim()}
        disabled={busy}
        blocked={blocked(row)}
        select={clearSelection}
        sync={(field) => run({ field, rows: [row] })}
        check={() => recheck(row)}
        expanded={openRows.has(row.id)}
        toggle={() => (openRows = toggle(openRows, row.id))}
      />
    {:else}<p>No matching listings.</p>{/each}
    {#if limit < flat.length}<button on:click={() => (limit += 30)}
        >Show more</button
      >{/if}
  {:else}
    {#if selectedField}<p>
        {selection.size} selected for {fields[selectedField]}
        <button on:click={clearSelection}>Clear selection</button>
      </p>{/if}
    {#each groups as group, i (group.field)}
      {@const field = group.field}
      {@const targets = readyRows(group.rows, field)}
      {@const expanded =
        opened[field] ??
        (i === 0 || field === "help" || field === "deactivate")}
      {@const choosing = selectedField === field}
      <section class="group">
        <div class="bar" class:expanded>
          <button
            class="heading"
            aria-expanded={expanded}
            on:click={() => (opened = { ...opened, [field]: !expanded })}
            >{expanded ? "▾" : "▸"}
            {fields[field]} · {plural(group.rows.length)}</button
          >
          {#if targets.length}
            <div class="count">
              {destinations(
                targets,
              )}{#if !choosing && targets.length !== group.rows.length}
                · {group.rows.length - targets.length} excluded{/if}
            </div>
            <button
              class="primary"
              disabled={busy || (!!selectedField && !choosing)}
              on:click={() => run({ field, rows: targets })}
              >{field === "deactivate" ? "Deactivate" : label(field) + " for"}
              {targets.length}{choosing ? " selected" : ""}
              {targets.length === 1 ? "listing" : "listings"}{field ===
              "deactivate"
                ? " on Etsy"
                : ""}</button
            >
          {/if}
        </div>
        {#if expanded}
          {#if ["stock", "price", "deactivate"].includes(field)}<div
              class="caption"
            >
              Store now → After sync · {field === "deactivate"
                ? "Takes the listing off sale. Etsy retains saved stock."
                : field === "stock"
                  ? "Stock only. Photos and prices stay unchanged."
                  : "Prices only."}
            </div>{/if}
          {#each group.rows.slice(0, all.has(field) ? undefined : 2) as row (row.id)}
            <ListingRow
              {row}
              {field}
              disabled={busy}
              blocked={blocked(row)}
              selected={choosing && selection.has(row.id)}
              select={() => select(field, row)}
              sync={(f) => run({ field: f, rows: [row] })}
              check={() => recheck(row)}
              expanded={openRows.has(field + row.id)}
              toggle={() => (openRows = toggle(openRows, field + row.id))}
            />
          {/each}
          {#if group.rows.length > 2}<button
              class="show"
              on:click={() => (all = toggle(all, field))}
              >{all.has(field)
                ? "Show fewer"
                : "Show all " + group.rows.length}</button
            >{/if}
        {/if}
      </section>
    {:else}
      <p>
        {gaps.length
          ? "No differences found in the available data. Check the remaining stores above."
          : "No differences need action in this view."}
      </p>
    {/each}
  {/if}
</section>

<style>
  .workspace {
    --sea: #006c69;
    max-width: 1340px;
    margin: 0 auto;
    padding: 22px 24px 80px;
    color: #17263e;
    font:
      14px/1.45 system-ui,
      sans-serif;
  }
  h1 {
    font-size: 29px;
    font-weight: 730;
    letter-spacing: -0.7px;
    margin: 0 auto 0 0;
  }
  header,
  .filters,
  .tabs,
  .bar,
  .store {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  .workspace :global(a) {
    color: var(--sea);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .workspace :global(button),
  input,
  select {
    font: inherit;
    color: #203450;
    border: 1px solid #bcc9d8;
    background: white;
    border-radius: 6px;
    padding: 7px 13px;
    min-height: 36px;
  }
  .workspace :global(button) {
    cursor: pointer;
    font-weight: 600;
  }
  .workspace :global(article button) {
    border-color: var(--sea);
    color: var(--sea);
  }
  .workspace :global(button:hover:not(:disabled)) {
    color: #004848;
    border-color: var(--sea);
    background: #e6f6f5;
  }
  .workspace :global(button:disabled) {
    opacity: 0.58;
    cursor: default;
  }
  input {
    width: min(100%, 320px);
  }
  .tabs {
    border-bottom: 1px solid #cad5df;
    gap: 22px;
    margin-top: 8px;
  }
  .tabs a {
    text-decoration: none;
    color: #31425b;
    padding: 12px 3px;
    border-bottom: 3px solid transparent;
  }
  .tabs a.active {
    color: #142338;
    border-color: var(--sea);
  }
  .tabs .tools {
    margin-left: auto;
    color: var(--sea);
    font-size: 13px;
  }
  .coverage {
    font-size: 13px;
    margin: 15px 0;
  }
  .coverage summary {
    cursor: pointer;
    width: fit-content;
  }
  .coverage strong {
    color: var(--sea);
  }
  .store {
    border-bottom: 1px solid #d9e2ec;
    padding: 6px 0;
  }
  .store strong {
    min-width: 200px;
    color: inherit;
  }
  .store button {
    margin-left: auto;
    font-size: 12px;
  }
  .coverage span,
  .warn {
    color: #944109;
  }
  .filters {
    margin: 16px 0;
    gap: 8px;
  }
  .filters button {
    font-weight: 500;
  }
  .filters strong {
    margin-left: 10px;
  }
  .filters button.chosen {
    background: #1f3050;
    border-color: #1f3050;
    color: white;
  }
  .group {
    border-radius: 8px;
    border: 1px solid #ced8e2;
    margin: 14px 0;
    background: white;
  }
  .bar {
    background: #e9eef4;
    border-radius: 7px;
    padding: 9px 14px;
    gap: 10px;
  }
  .expanded {
    background: #d8efee;
    border-radius: 7px 7px 0 0;
  }
  button.heading,
  button.show {
    background: none;
    border: 0;
    padding: 0 4px;
    font-size: 16px;
    font-weight: 700;
    text-align: left;
    margin-right: auto;
  }
  .count,
  .caption {
    font-size: 13px;
    color: #40536a;
  }
  .caption {
    padding: 8px 18px;
  }
  button.primary {
    background: var(--sea);
    color: white;
    border: 1px solid var(--sea);
  }
  button.show {
    font-size: 14px;
    color: var(--sea);
    text-decoration: underline;
    margin: 4px 14px;
  }
  p {
    padding: 12px;
    background: white;
    border-radius: 6px;
  }
  p[role="status"] {
    background: #def2ee;
  }
  p[role="alert"] {
    background: #ffe3da;
    color: #902708;
  }
  @media (max-width: 740px) {
    .workspace {
      padding: 12px 6px;
    }
    .tabs {
      gap: 8px;
    }
    .filters button {
      flex: 1 0 42%;
      padding: 6px;
    }
    .tabs .tools {
      margin-left: 0;
    }
    .count {
      width: 100%;
    }
    header h1 {
      width: 100%;
    }
  }
</style>
