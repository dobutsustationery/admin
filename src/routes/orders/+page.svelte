<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/stores";
  import { goto } from "$app/navigation";
  import { collection, onSnapshot, query, where } from "firebase/firestore";
  import {
    Package,
    Search,
    Store,
    Tag,
    ShoppingCart,
    ArrowUpRight,
    TriangleAlert,
    Check,
    ChevronDown,
    MapPin,
  } from "lucide-svelte";
  import { firestore } from "$lib/firebase";
  import { businessCollection } from "$lib/stream-config";
  import { store } from "$lib/store";
  import { selectStore } from "$lib/select-store";
  import type { OrderInfo } from "$lib/inventory";
  import {
    channels,
    queues,
    filterOrders,
    orderRows,
    sourceOrder,
    paymentOrder,
    orderEvents,
    type SourceOrder,
    type Queue,
    type OrderRow,
  } from "$lib/admin/orders";
  import PackingList from "$lib/admin/PackingList.svelte";
  import OrderRefresh from "$lib/admin/OrderRefresh.svelte";
  const orders = selectStore(store, (s) => s.inventory.orderIdToOrder);
  const shopify = selectStore(store, (s) => s.inventory.shopifyExceptions);
  const etsy = selectStore(store, (s) => s.inventory.etsyExceptions);
  const items = selectStore(store, (s) => s.inventory.idToItem);
  const dates = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const times = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const icons = {
    Shopify: Store,
    Etsy: Tag,
    Amazon: ShoppingCart,
    Local: Package,
    PayPal: Package,
  };
  const tabs: Queue[] = ["pack", "matching", "completed", "all"];
  let sources = new Map<string, SourceOrder>();
  let payments = new Map<string, OrderInfo>();
  let sourceError = "",
    paymentError = "";
  let expanded = "";
  let count = 50;

  onMount(() => {
    // The inventory projection owns quantities. Read only the source order
    // events for missing display information, never dispatch a sale on entry.
    const stopSource = onSnapshot(
      query(
        collection(firestore, businessCollection()),
        where("type", "in", orderEvents),
      ),
      (snapshot) => {
        for (const change of snapshot.docChanges()) {
          const data = change.doc.data();
          const source = sourceOrder(data.type, data.payload?.raw);
          if (!source) continue;
          const previous = sources.get(source.id);
          if (!previous || source.updated >= previous.updated)
            sources.set(source.id, source);
        }
        sources = sources;
      },
      (e) => (sourceError = e.message),
    );
    const stopPayment = onSnapshot(
      collection(firestore, "dobutsu"),
      (snapshot) => {
        const next = new Map<string, OrderInfo>();
        for (const doc of snapshot.docs) {
          const order = paymentOrder(doc.data());
          if (order) next.set(order.id, order);
        }
        payments = next;
      },
      (e) => (paymentError = e.message),
    );
    return () => {
      stopSource();
      stopPayment();
    };
  });
  $: rows = orderRows($orders, sources, payments, $shopify, $etsy);
  $: params = $page.url.searchParams;
  $: queue =
    params.get("unmatched") === "1"
      ? "matching"
      : tabs.find((k) => k === params.get("queue")) || "all";
  $: search = params.get("q") || "";
  $: channel = channels.find((c) => c === params.get("channel")) || "";
  $: groups = filterOrders(rows, channel, search);
  $: filtered = groups[queue];
  $: current = $page.url.pathname + $page.url.search;
  function filters(tab: Queue, q: string, source: string) {
    const p = new URLSearchParams();
    if (tab === "matching") p.set("unmatched", "1");
    else if (tab !== "all") p.set("queue", tab);
    if (q) p.set("q", q);
    if (source) p.set("channel", source);
    return "/orders" + (p.toString() ? "?" + p : "");
  }
  function apply(q: string, source: string) {
    count = 50;
    goto(filters(queue, q, source), {
      keepFocus: true,
      noScroll: true,
      replaceState: true,
    });
  }
  function detail(row: OrderRow, back: string) {
    return (
      "/order?" +
      new URLSearchParams({
        orderId: row.id,
        back,
        ...(row.channel === "PayPal"
          ? { email: row.email, product: row.product }
          : {}),
      })
    );
  }
  function toggle(id: string) {
    expanded = expanded === id ? "" : id;
  }
</script>

<svelte:head><title>Customer orders · Dobutsu</title></svelte:head>
<div class="work">
  <div class="intro">
    <h1>Customer orders</h1>
    <OrderRefresh />
  </div>
  <nav aria-label="Order queues">
    {#each tabs as tab}
      <a
        href={filters(tab, search, channel)}
        data-sveltekit-noscroll
        aria-current={queue === tab ? "page" : undefined}
        on:click={() => (count = 50)}
        >{queues[tab]} <b>{groups[tab].length.toLocaleString("en-GB")}</b></a
      >
    {/each}
  </nav>
  <div class="tools">
    <label
      ><Search size={21} /><input
        aria-label="Search orders"
        type="search"
        placeholder="Search order number or customer"
        value={search}
        on:input={(e) => apply(e.currentTarget.value, channel)}
      /></label
    >
    <label
      ><Store size={21} /><select
        aria-label="Channel"
        value={channel}
        on:change={(e) => apply(search, e.currentTarget.value)}
        ><option value="">All channels</option>{#each channels as name}<option
            >{name}</option
          >{/each}</select
      ><ChevronDown size={20} /></label
    >
  </div>
  {#if sourceError}<p role="alert">
      Could not check Shopify and Etsy fulfillment. {sourceError}
    </p>{/if}
  {#if paymentError}<p role="alert">
      Could not load PayPal orders. {paymentError}
    </p>{/if}
  {#if queue === "pack"}<p>
      Paid orders awaiting shipment. Orders without confirmed fulfillment status
      stay in All orders.
    </p>{/if}
  {#if filtered.length}
    <ul class="panel results" aria-label="Customer orders">
      {#each filtered.slice(0, count) as row (row.id)}
        {@const opened = expanded === row.id}
        <li>
          <div class="row">
            <button
              class="number"
              aria-expanded={opened}
              on:click={() => toggle(row.id)}
              ><ChevronDown size={17} /><strong
                >{row.number.startsWith("#") ? "" : "#"}{row.number}</strong
              ></button
            >
            <div class="source">
              <svelte:component this={icons[row.channel]} size={20} />
              <div>
                <b>{row.channel}</b><small
                  >{row.placed
                    ? dates.format(row.placed)
                    : "Date unknown"}</small
                >
              </div>
            </div>
            <div class="customer">
              {#if row.country}<span><MapPin size={16} />{row.country}</span
                >{/if}
              {#if row.customer || row.product}<span
                  class:secondary={!!row.country}
                  title={row.customer || row.product}
                  >{row.customer || row.product}</span
                >{:else if !row.country}<span class="secondary">—</span>{/if}
            </div>
            <div class="units">
              {row.units}
              {row.units === 1 ? "item" : "items"}
            </div>
            <div class="badges">
              {#if !row.matching || !["Paid", "Recorded", "Needs SKU matching"].includes(row.label)}
                <span
                  class:ready={row.ready}
                  class:warning={!row.ready &&
                    !row.completed &&
                    ![
                      "Canceled",
                      "Refunded",
                      "Recorded",
                      "Payment recorded",
                    ].includes(row.label)}
                  >{#if row.ready}<Check size={16} />{/if}{row.label}</span
                >
              {/if}
              {#if row.matching}<span class="warning"
                  ><TriangleAlert size={16} />{row.missing.length ||
                    row.exceptions.length} unmatched</span
                >
              {:else if row.exceptions.length}<span class="warning"
                  >Check order</span
                >{/if}
            </div>
            <div class="next">
              {#if row.seller}<a
                  class="action seller"
                  href={row.seller}
                  target="_blank"
                  rel="noreferrer">Seller Central <ArrowUpRight size={17} /></a
                >
              {:else if row.ready}<button
                  class="action primary"
                  aria-expanded={opened}
                  on:click={() => toggle(row.id)}
                  >{opened ? "Close checklist" : "Pack order"}</button
                >
              {:else if (row.channel === "Local" || row.channel === "PayPal") && row.order.status !== "Canceled"}<a
                  class="action"
                  href={detail(row, current)}>Open order</a
                >
              {:else}<button
                  class="action"
                  aria-expanded={opened}
                  on:click={() => toggle(row.id)}
                  >{opened
                    ? "Hide details"
                    : row.matching
                      ? "Review items"
                      : "View order"}</button
                >{/if}
            </div>
          </div>
          {#if opened}
            <section class="details" aria-label={"Order " + row.number}>
              <div>
                <b>{row.id}</b>{#if row.changed}<span
                    >Updated {times.format(row.changed)}</span
                  >{/if}{#if row.email}<span>{row.email}</span>{/if}
              </div>
              {#if row.matching}
                <h2>Unmatched items</h2>
                {#each row.missing as line}
                  <div class="line">
                    <b>{line.quantity} × {line.title || "Untitled item"}</b
                    ><span>{line.sku || "Blank SKU"}</span><span
                      >{line.reason === "Missing historical binding"
                        ? "No inventory match at the time of sale"
                        : line.reason}</span
                    >
                    {#if line.sku && $items[line.sku]}<a
                        href={"/itemhistory?itemKey=" +
                          encodeURIComponent(line.sku)}>Item history</a
                      >{/if}
                  </div>
                {/each}
                <p>
                  Look up the SKU in the item search above. Check the original {row.channel}
                  order before correcting it. Scanning a replacement would record
                  another sale.
                </p>
              {/if}
              {#each row.exceptions as exception}<p>{exception}</p>{/each}
              {#if row.ready && !row.seller}{#key row.order}<PackingList
                    order={row.order}
                    items={$items}
                  />{/key}
              {:else if row.order.items.length}<h2>Order items</h2>
                {#each row.order.items as line}
                  <div class="line">
                    <b
                      >{line.qty} × {$items[line.itemKey]?.description ||
                        line.itemKey}</b
                    ><a
                      href={"/itemhistory?itemKey=" +
                        encodeURIComponent(line.itemKey)}
                      >{line.itemKey} · Item history</a
                    >
                  </div>
                {/each}
              {/if}
              {#if row.seller}<a href={detail(row, current)}
                  >Open read-only order</a
                >
              {:else if !row.ready && !row.matching && !row.completed && (row.channel === "Shopify" || row.channel === "Etsy")}<p
                >
                  Check payment and fulfillment in {row.channel} before packing.
                </p>{/if}
            </section>
          {/if}
        </li>
      {/each}
    </ul>
    {#if filtered.length > count}<button
        class="action more"
        on:click={() => (count += 50)}>Show more orders</button
      >{/if}
  {:else}
    <div class="panel empty">
      <Package size={38} />
      <h2>
        {search || channel
          ? "No matching orders"
          : queue === "matching"
            ? "No unmatched items"
            : queue === "pack"
              ? "No orders to pack"
              : queue === "completed"
                ? "No completed orders"
                : "No orders yet"}
      </h2>
      {#if current !== "/orders"}<a class="action" href="/orders"
          >Show all orders</a
        >{/if}
    </div>
  {/if}
</div>

<style>
  .intro,
  nav,
  .tools,
  label,
  .row > div,
  .number,
  .badges span,
  .customer span,
  .details div,
  .empty {
    display: flex;
    align-items: center;
    gap: 0.7rem;
  }
  .intro {
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: 1.35rem;
  }
  nav {
    gap: 0.45rem;
    border-bottom: 1px solid #bcb9b2;
  }
  nav a {
    padding: 1rem 1.1rem;
    border-bottom: 4px solid transparent;
    margin-bottom: -1px;
    font-size: 1.1rem;
  }
  nav a[aria-current] {
    border-color: var(--accent);
    font-weight: 700;
  }
  nav b {
    font-variant-numeric: tabular-nums;
  }
  .tools {
    margin: 1.6rem 0;
    gap: 1.5rem;
  }
  label {
    position: relative;
    border: 1px solid #aaa59f;
    background: white;
    border-radius: 8px;
    flex: 1;
    min-width: 0;
  }
  label:first-child {
    flex: 1.45;
  }
  label:focus-within {
    outline: 3px solid #265c91;
    outline-offset: 2px;
  }
  label :global(svg) {
    position: absolute;
    left: 1rem;
    pointer-events: none;
  }
  label :global(svg:last-child) {
    left: auto;
    right: 1rem;
  }
  input,
  select {
    font: inherit;
    appearance: none;
    background: none;
    border: 0;
    outline: none !important;
    color: inherit;
    width: 100%;
    min-width: 0;
    padding: 0.88rem 1rem 0.88rem 3rem;
  }
  select {
    cursor: pointer;
  }
  .panel.results {
    padding: 0 1rem;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  .row {
    display: grid;
    align-items: center;
    grid-template-columns:
      minmax(0, 1.34fr) minmax(0, 1fr) minmax(0, 1.25fr)
      minmax(76px, 0.6fr) minmax(0, 1.12fr) 9.3rem;
    gap: 0.75rem;
    padding: 1.15rem 0.25rem;
    min-height: 85px;
  }
  .row > div {
    min-width: 0;
  }
  .row :global(svg) {
    flex: none;
  }
  .number {
    font: inherit;
    text-align: left;
    background: none;
    border: 0;
    overflow-wrap: anywhere;
    padding: 0.35rem 0;
  }
  .number:hover {
    color: var(--accent);
  }
  .number strong {
    font-size: 1.09rem;
  }
  .number[aria-expanded="true"] :global(svg) {
    transform: rotate(180deg);
  }
  .source,
  .customer,
  .units {
    border-left: 1px solid var(--line);
    padding-left: clamp(0.5rem, 1.4vw, 1.4rem);
  }
  .source small,
  .secondary {
    color: var(--muted);
    display: block;
    font-size: 0.88rem;
    margin-top: 0.23rem;
  }
  .row .customer {
    align-items: stretch;
    flex-direction: column;
    gap: 0;
  }
  .customer span {
    gap: 0.35rem;
  }
  .customer span[title] {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .units {
    font-variant-numeric: tabular-nums;
    min-height: 1.9rem;
  }
  .row .badges {
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .badges span {
    gap: 0.35rem;
    font-size: 0.91rem;
    line-height: 1.3;
    font-weight: 600;
    padding: 0.4rem 0.72rem;
    color: #534e49;
    background: #f1f0eb;
    border-radius: 1.2rem;
  }
  .badges .ready {
    color: #175728;
    background: #e4f2e3;
  }
  .badges .warning {
    color: #874009;
    background: #fff1d9;
  }
  .row .next .action {
    width: 100%;
    padding: 0.6rem 0.35rem;
    gap: 0.2rem;
    font-size: 0.96rem;
  }
  .seller {
    color: #154471;
  }
  .details {
    background: #f8f7f2;
    padding: 1.25rem;
    border-radius: 0.5rem;
    margin-bottom: 1rem;
    overflow-wrap: anywhere;
  }
  .details div {
    flex-wrap: wrap;
    gap: 0.8rem 1.4rem;
  }
  .details h2 {
    font-size: 1.12rem;
    margin-top: 1.35rem;
    margin-bottom: 0.5rem;
  }
  .details .line {
    border-top: 1px solid var(--line);
    padding: 0.75rem 0;
  }
  .details a {
    color: #154471;
    text-decoration: underline;
    text-underline-offset: 0.17rem;
  }
  .details p {
    line-height: 1.45;
    margin: 0.55rem 0;
  }
  .details p:last-child {
    margin-bottom: 0;
  }
  .empty {
    flex-direction: column;
    gap: 1rem;
    text-align: center;
  }
  .more {
    margin: 1.1rem auto;
    display: flex;
  }
  @media (max-width: 1050px) {
    .row {
      grid-template-columns:
        minmax(0, 1.35fr) minmax(0, 1fr) minmax(0, 1fr)
        9.3rem;
      gap: 0.65rem;
    }
    .customer {
      grid-column: 1/3;
      grid-row: 2;
    }
    .row .customer {
      flex-direction: row;
      gap: 0.7rem;
      align-items: center;
    }
    .row .badges {
      grid-column: 3/5;
      grid-row: 2;
    }
    .source,
    .customer,
    .units {
      border: none;
      padding-left: 0;
    }
  }
  @media (max-width: 720px) {
    nav {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0;
    }
    nav a {
      font-size: 0.97rem;
      text-align: center;
      padding: 0.85rem 0;
    }
    .tools {
      flex-direction: column;
      gap: 0.65rem;
      margin: 1rem 0;
      align-items: stretch;
    }
    .intro {
      margin-bottom: 0.65rem;
    }
    .row {
      grid-template-columns: minmax(0, 1fr) 8.4rem;
      gap: 0.7rem;
      padding: 1.1rem 0;
    }
    .number {
      grid-column: 1/-1;
    }
    .source {
      grid-row: 2;
    }
    .units {
      grid-row: 2;
      justify-content: flex-end;
    }
    .row .customer {
      grid-row: 3;
      grid-column: 1/-1;
    }
    .row .badges {
      grid-row: 4;
      grid-column: 1;
    }
    .row .next {
      grid-column: 2;
      grid-row: 4;
    }
    .badges span,
    .row .next .action {
      font-size: 0.86rem;
    }
    .details {
      padding: 0.9rem;
    }
    .details div {
      gap: 0.6rem;
    }
  }
</style>
