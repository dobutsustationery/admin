<script lang="ts">
  import type { Item, OrderInfo } from "$lib/inventory";
  export let order: OrderInfo;
  export let items: Record<string, Item>;
  let checked: string[] = [];
</script>

<h2>Pack order</h2>
<p>
  Check each line after packing the quantity shown. This checklist stays on this
  page. Stock is already recorded.
</p>
{#each order.items as line}
  <div>
    <label
      ><input type="checkbox" bind:group={checked} value={line.itemKey} />
      <b
        >{line.qty} × {items[line.itemKey]?.description || line.itemKey}
        {items[line.itemKey]?.subtype || ""}</b
      ></label
    >
    <a href={"/itemhistory?itemKey=" + encodeURIComponent(line.itemKey)}
      >{line.itemKey} · Item history</a
    >
  </div>
{/each}
<p role="status">
  {#if checked.length === order.items.length}All lines checked. Confirm shipment
    in the original store.{:else}{checked.length} of {order.items.length} lines checked{/if}
</p>

<style>
  h2 {
    margin-top: 1rem;
  }
  div,
  label {
    display: flex;
    align-items: center;
    gap: 0.7rem;
  }
  div {
    flex-wrap: wrap;
    border-top: 1px solid var(--line);
    padding: 0.8rem 0;
  }
  label {
    cursor: pointer;
  }
  input {
    width: 1.2rem;
    height: 1.2rem;
    accent-color: var(--accent);
  }
  a {
    color: #154471;
    text-decoration: underline;
    text-underline-offset: 0.17rem;
  }
  p {
    line-height: 1.5;
  }
  p:last-child {
    font-weight: bold;
    margin-bottom: 0;
  }
</style>
