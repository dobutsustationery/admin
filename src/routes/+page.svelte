<script lang="ts">
  import { onMount } from "svelte";
  import {
    ArrowRight,
    Package,
    TriangleAlert,
    Layers,
    FileText,
    Camera,
    Calendar,
    RefreshCw,
    ClipboardList,
    Box,
    Image as ImageIcon,
  } from "lucide-svelte";
  import type { OrderInfo } from "$lib/inventory";
  import type { ListingProposal } from "$lib/listing-creation-slice";
  import type { OrderReceipt } from "$lib/order-receipts";
  import { store } from "$lib/store";
  import { selectStore } from "$lib/select-store";
  import { inventorySummary } from "$lib/admin/items";
  import ImageThumbnail from "$lib/components/ImageThumbnail.svelte";
  const items = selectStore(store, (s) => s.inventory.idToItem);
  const orders = selectStore(store, (s) => s.inventory.orderIdToOrder);
  const etsyExceptions = selectStore(store, (s) => s.inventory.etsyExceptions);
  const proposals = selectStore(store, (s) => s.listingCreation.proposals);
  const receipts = selectStore(store, (s) => s.orderReceipts?.orders);
  const tasks = [
    ["Import photos", "/photos", Camera],
    ["Create listings", "/listings/create", ClipboardList],
    ["Import event sales", "/live-event-import", Calendar],
    ["Check listings", "/listing-sync", RefreshCw],
  ] as const;
  const format = new Intl.NumberFormat("en-GB");
  const date = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  let today = date.format(new Date());
  onMount(() => {
    const id = setInterval(() => (today = date.format(new Date())), 60000);
    return () => clearInterval(id);
  });
  $: summary = inventorySummary($items);
  $: drafts = Object.values<ListingProposal>($proposals).filter(
    (p) => p.status === "draft",
  );
  $: draft = drafts.at(-1);
  $: photo =
    draft?.variants?.find((v) => v.image)?.image ||
    (draft?.inventoryItemIds?.[0] && $items[draft.inventoryItemIds[0]]?.image);
  $: receipt = Object.values<OrderReceipt>($receipts || {})
    .filter((r) => !r.completed)
    .at(-1);
  $: unmatched = Object.values<OrderInfo>($orders).reduce(
    (sum, o) =>
      sum + (o.unmatchedLines?.length || $etsyExceptions?.[o.id]?.length || 0),
    0,
  );
  $: queues = [
    [
      "Customer orders",
      "All recorded orders",
      "/orders",
      Package,
      Object.keys($orders).length,
    ],
    [
      "Unmatched order lines",
      "Find the right inventory item",
      "/orders?unmatched=1",
      TriangleAlert,
      unmatched,
    ],
    [
      "Listing sync",
      "Check stock on Shopify, Etsy and Amazon",
      "/listing-sync",
      Layers,
      null,
    ],
    [
      "Drafts to review",
      "Open Create listings",
      "/listings/create",
      FileText,
      drafts.length,
    ],
  ] as const;
</script>

<svelte:head><title>Today · Dobutsu</title></svelte:head>
<div class="work">
  <div class="intro">
    <h1>Today</h1>
    <span>{today}</span>
    <div class="actions">
      <a class="action" href="/order-receipt">Receive stock</a><a
        class="action primary"
        href="/orders">Open orders</a
      >
    </div>
  </div>
  <div class="cards">
    <section class="panel">
      <h2>Work queues</h2>
      {#each queues as [title, description, href, icon, count]}
        <a class="row" {href}
          ><svelte:component this={icon} size={26} />
          <div>{title}<small>{description}</small></div>
          {#if count !== null}<strong>{format.format(count)}</strong
            >{/if}<ArrowRight size={20} /></a
        >
      {/each}
    </section>
    <section class="panel">
      <h2>Continue working</h2>
      {#if draft}
        <a
          class="resume"
          href={"/listing-detail?mode=create&jan=" +
            encodeURIComponent(draft.janCode)}
        >
          <span class="thumb"
            >{#if photo}<ImageThumbnail
                src={photo}
                alt=""
                width="96px"
                height="92px"
              />{:else}<ImageIcon size={30} />{/if}</span
          >
          <div>
            {draft.title || draft.janCode}<small
              >Edit draft <ArrowRight size={16} /></small
            >
          </div></a
        >
      {/if}
      {#if receipt}
        <a
          class="resume"
          href={"/order-receipt?orderId=" + encodeURIComponent(receipt.id)}
        >
          <span class="thumb"><Box size={34} /></span>
          <div>
            {receipt.source.name ||
              receipt.source.projection.invoice ||
              receipt.id}<small>Resume receipt <ArrowRight size={16} /></small>
          </div></a
        >
      {/if}
      {#if !receipt && !draft}<div class="empty">
          <ClipboardList size={36} />
          <p>No open drafts or receipts</p>
          <a href="/shopify-products"
            >View product catalog <ArrowRight size={16} /></a
          >
        </div>{/if}
    </section>
  </div>
  <section class="panel tasks">
    <h2>Start a task</h2>
    <div>
      {#each tasks as [name, href, icon]}<a {href}
          ><svelte:component this={icon} size={23} />{name}</a
        >{/each}
    </div>
  </section>
  <footer>
    <span
      ><b>{format.format(summary.skus)}</b> stocked SKUs ·
      <b>{format.format(summary.stock)}</b> units on hand</span
    ><a href="/inventory">View inventory <ArrowRight size={16} /></a>
  </footer>
</div>

<style>
  .intro,
  .actions,
  .row,
  .resume,
  footer,
  footer a,
  .tasks a,
  .resume small,
  .empty a {
    display: flex;
    align-items: center;
    gap: 0.8rem;
  }
  .intro {
    flex-wrap: wrap;
    margin-bottom: 1.7rem;
    gap: 1.3rem;
  }
  .intro span {
    color: var(--muted);
    font-size: 1.1rem;
  }
  .actions {
    margin-left: auto;
  }
  .cards {
    display: grid;
    grid-template-columns: 1.45fr 1fr;
    gap: 1.4rem;
  }
  h2 {
    padding-bottom: 1rem;
  }
  .row,
  .resume {
    border-top: 1px solid var(--line);
    font-weight: 600;
    min-height: 78px;
    padding: 0.85rem 0.15rem;
    gap: 1.25rem;
    font-size: 1.1rem;
  }
  .row div,
  .resume div {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .row div {
    padding-left: 1.15rem;
    border-left: 1px solid var(--line);
  }
  .row strong {
    font-size: 1.45rem;
  }
  small {
    display: block;
    font-weight: 400;
    color: var(--muted);
    font-size: 0.94rem;
    margin-top: 0.28rem;
  }
  .resume {
    min-height: 148px;
  }
  .thumb {
    display: grid;
    place-items: center;
    width: 96px;
    height: 92px;
    border-radius: 8px;
    background: #f5f3ef;
    color: var(--muted);
    overflow: hidden;
  }
  .resume small,
  footer a,
  .empty a {
    color: var(--accent);
    font-weight: 500;
    gap: 0.4rem;
  }
  .row:hover,
  .tasks a:hover,
  .resume:hover {
    background: #fcf6f0;
  }
  .empty {
    min-height: 250px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    color: var(--muted);
    text-align: center;
    border-top: 1px solid var(--line);
  }
  .tasks {
    margin-top: 1.4rem;
  }
  .tasks div {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.9rem;
  }
  .tasks a {
    border: 1px solid var(--line);
    padding: 1rem 0.5rem;
    justify-content: center;
    font-weight: 500;
    border-radius: 8px;
  }
  footer {
    margin-top: 1.7rem;
    flex-wrap: wrap;
    justify-content: space-between;
    color: var(--muted);
  }
  footer b {
    color: #24231f;
  }
  @media (max-width: 850px) {
    .cards {
      grid-template-columns: 1fr;
    }
    .actions {
      margin: 0;
      width: 100%;
    }
    .actions a {
      flex: 1;
    }
    .tasks div {
      grid-template-columns: 1fr 1fr;
    }
    .resume {
      min-height: 0;
    }
  }
  @media (max-width: 540px) {
    .intro {
      gap: 0.8rem;
    }
    .intro span {
      font-size: 0.95rem;
    }
    .row,
    .resume {
      gap: 0.7rem;
      font-size: 1rem;
    }
    .row div {
      padding-left: 0.65rem;
    }
    .row small {
      font-size: 0.84rem;
    }
    .actions a,
    .tasks a {
      padding: 0.8rem 0.3rem;
      font-size: 0.9rem;
    }
    .tasks a {
      gap: 0.4rem;
    }
    .tasks div {
      gap: 0.5rem;
    }
    .tasks a :global(svg) {
      width: 18px;
    }
  }
</style>
