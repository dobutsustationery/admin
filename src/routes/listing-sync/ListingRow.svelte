<script lang="ts">
  import ImageThumbnail from "$lib/components/ImageThumbnail.svelte";
  import {
    fields,
    type Listing,
    type Field,
    type Variant,
    type Change,
  } from "$lib/listing-sync/model";
  import { marketName } from "$lib/listing-sync/amazon";
  import { UK_MARKETPLACE } from "$lib/amazon-audit";
  export let row: Listing;
  export let field: Field | null;
  export let query = "";
  export let disabled: boolean;
  export let blocked: boolean;
  export let selected = false;
  export let select: () => void;
  export let sync: (field: Field) => void;
  export let check: () => void;
  export let expanded = false;
  export let toggle: () => void;
  const value = (v: number | null | undefined, currency: string) =>
    v == null ? "—" : currency ? currency + v.toFixed(2) : String(v);
  function pair(v: Variant, price: boolean, channel: string) {
    const currency = price ? (channel === "Amazon" ? "£" : "€") : "";
    const before = price ? v.price : v.stock;
    const after = price ? v.wantedPrice : v.target;
    return (
      value(before, currency) +
      (after == null || before === after ? "" : " → " + value(after, currency))
    );
  }
  const actions: Partial<Record<Field, string>> = {
    match: "Review matches",
    photos: "Review photos",
    create: "Review listing",
    compliance: "Review requirements",
    offer: "Review offer",
    visibility: "Review status",
    help: "View issue",
    content: "Review details",
  };
  function relevant(v: Variant, f: Field | null) {
    if (v.market && v.market !== UK_MARKETPLACE) return false;
    if (f === "price") return v.price !== v.wantedPrice;
    if (f === "stock" || f === "deactivate") return v.stock !== v.target;
    return false;
  }
  function variantLabel(v: Variant) {
    return [marketName(v.market), v.name || v.sku].filter(Boolean).join(" · ");
  }
  $: changes = row.changes.filter((c) => !field || c.field === field);
  $: primary =
    changes.find((c) => c.action) || (changes[0] as Change | undefined);
  $: delta = row.variants.filter((v) => relevant(v, field));
  $: codes = query.trim().toLowerCase();
  $: hit = (v: Variant) =>
    !!codes && [v.jan, v.sku, v.asin].some((s) => s?.toLowerCase() === codes);
  $: variants = [...row.variants].sort(
    (a, b) => Number(hit(b)) - Number(hit(a)),
  );
  $: summary = field ? delta[0] : variants[0];
  $: other = [
    ...new Set(row.changes.map((c) => c.field).filter((f) => f !== field)),
  ];
  $: details = expanded || !!query;
  let copied = false;
  async function copy() {
    await navigator.clipboard.writeText(
      [
        row.title,
        row.key,
        ...(row.amazon?.members || []).flatMap(({ job }) =>
          job
            ? [
                [
                  "Seller",
                  job.sellerId,
                  "SKU",
                  job.entry.sku,
                  "Submission",
                  job.result?.data?.submissionId,
                  job.submittedAt
                    ? new Date(job.submittedAt).toISOString()
                    : "",
                  job.entry.body?.productType,
                ]
                  .filter(Boolean)
                  .join(" "),
              ]
            : [],
        ),
        ...variants.map((v) =>
          [
            marketName(v.market),
            v.sku,
            v.jan,
            v.asin || "No ASIN",
            v.at ? new Date(v.at).toISOString() : "",
            v.note,
          ]
            .filter(Boolean)
            .join(" · "),
        ),
        ...row.changes.map((c) => c.note),
      ].join("\n"),
    );
    copied = true;
  }
</script>

<article class:danger={row.risk}>
  <div class="line">
    <div class="product">
      {#if field && primary?.action && (!blocked || selected)}
        <input
          type="checkbox"
          aria-label={"Select " + row.title + " for " + fields[field]}
          checked={selected}
          disabled={disabled || blocked}
          on:change={select}
        />
      {/if}
      {#if row.image}<ImageThumbnail
          src={row.image}
          alt={row.title}
          width="48px"
          height="48px"
          fit="contain"
        />{/if}
      <div>
        {#if query}<strong>{row.title}</strong>{:else}
          <button class="title" aria-expanded={details} on:click={toggle}
            >{details ? "▾" : "▸"} {row.title}</button
          >{/if}
        <small>{row.key}</small>
        {#if row.risk}<b>For sale with no stock</b>{/if}
        {#if row.recheck}<b>{row.recheck}</b>{/if}
        {#if row.failure}<b>{row.failure}</b>{/if}
        {#if row.pending}<small>{row.pending}</small>{/if}
        {#if other.length && !details}<button class="more" on:click={toggle}
            >Also {other.map((f) => fields[f]).join(" · ")}</button
          >{/if}
      </div>
    </div>
    <div>
      {row.channel}{row.channel === "Amazon" && primary?.action
        ? " UK"
        : ""}<small>{row.state || row.brand || ""}</small>
    </div>
    <div>
      {#if summary}
        <small>{variantLabel(summary)}</small>
        <strong>{pair(summary, field === "price", row.channel)}</strong>
        {#if !details && delta.length > 1}<button class="more" on:click={toggle}
            >+ {delta.length - 1} more</button
          >{/if}
      {/if}
      {#if primary && (!summary || !primary.action || field === "deactivate")}<div
          class="reason"
        >
          {marketName(primary.market)}
          {primary.note}
        </div>{/if}
    </div>
    <div class="end">
      {#if field && primary?.action && !blocked}
        <button {disabled} on:click={() => field && sync(field)}
          >{primary.action}</button
        >
      {:else if row.pending}<a href="/sync-status">View activity</a>
      {:else if blocked && !row.excluded && (!field || primary?.action)}<button
          {disabled}
          on:click={check}
          >{row.channel === "Amazon"
            ? row.recheck
              ? "Check Amazon UK"
              : "Recheck listing"
            : "Check " + row.channel}</button
        >
      {:else if field && primary}<a href={primary.link || row.link}
          >{actions[field] || "Review"}</a
        >
      {:else}<a href={row.link}>View details</a>{/if}
    </div>
  </div>
  {#if details}
    <div class="detail">
      <div class="variants">
        <strong>Variant · SKU / JAN</strong><strong>Stock</strong><strong
          >Price</strong
        >
        {#each variants as v}
          <div class:hit={hit(v)}>
            {#if v.image || v.storeImage}<div class="photos">
                {#if v.storeImage}<ImageThumbnail
                    src={v.storeImage}
                    alt="Store"
                    width="40px"
                    height="40px"
                  />{/if}
                {#if v.image}<ImageThumbnail
                    src={v.image}
                    alt="Local"
                    width="40px"
                    height="40px"
                  />{/if}
              </div>{/if}
            {variantLabel(v)}<small
              >{[v.sku, v.jan, v.asin].filter(Boolean).join(" · ")}</small
            >
            {#if v.at}<small>Checked {new Date(v.at).toLocaleString()}</small
              >{/if}
            {#if v.note}<small>{v.note}</small>{/if}
          </div>
          <div>{pair(v, false, row.channel)}</div>
          <div>{pair(v, true, row.channel)}</div>
        {/each}
      </div>
      {#each row.changes as change}
        <div class="change">
          <div>
            <strong>{fields[change.field]} {marketName(change.market)}</strong>
            · {change.note}
          </div>
          {#if change.action}
            {#if !blocked}<button {disabled} on:click={() => sync(change.field)}
                >{change.action}</button
              >{/if}
          {:else}<a href={change.link || row.link}
              >{actions[change.field] || "Review"}</a
            >{/if}
        </div>
      {/each}
      <div class="links">
        <a href={row.link}>{row.channel} tools</a>
        {#if row.channel === "Amazon"}
          <button class="more" {disabled} on:click={check}
            >Recheck listing</button
          >
          <button class="more" on:click={copy}
            >{copied ? "Copied" : "Copy support details"}</button
          >
          <a
            href="https://sellercentral.amazon.co.uk/inventory"
            target="_blank"
            rel="noreferrer">Seller Central ↗</a
          >
        {/if}
      </div>
    </div>
  {/if}
</article>

<style>
  article {
    border-top: 1px solid #dce3eb;
    background: white;
    padding: 13px 18px;
    overflow-wrap: anywhere;
    font-size: 14px;
  }
  .line {
    display: grid;
    grid-template-columns: minmax(0, 2.4fr) 1fr minmax(0, 1.6fr) minmax(
        125px,
        1fr
      );
    align-items: center;
    gap: 16px;
  }
  .product,
  .links,
  .change,
  .photos {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .product > div {
    min-width: 0;
  }
  input {
    accent-color: var(--sea);
    width: 16px;
    height: 16px;
    flex: none;
  }
  small,
  b,
  .more {
    display: block;
    margin-top: 3px;
  }
  small {
    color: #52647a;
    font-size: 12px;
  }
  b {
    color: #9b3519;
    font-size: 13px;
  }
  .danger {
    border-left: 3px solid #dd692b;
  }
  .end {
    text-align: right;
  }
  button.title,
  button.more {
    border: 0;
    background: none;
    padding: 0;
    min-height: 0;
    text-align: left;
    white-space: normal;
  }
  button.title {
    color: #152641;
    font-size: 15px;
    font-weight: 700;
  }
  button.more {
    font-size: 13px;
    text-decoration: underline;
  }
  .title:hover {
    text-decoration: underline;
  }
  .reason {
    display: -webkit-box;
    line-clamp: 3;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .detail {
    margin-top: 14px;
    background: #f6f9fb;
    padding: 14px;
    border-radius: 6px;
  }
  .variants {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(60px, 1fr) minmax(70px, 1fr);
    gap: 8px;
    padding-bottom: 8px;
  }
  .variants strong {
    font-size: 12px;
    color: #4b6077;
  }
  .hit {
    background: #fff0bc;
  }
  .change {
    padding: 10px 0;
    border-top: 1px solid #d7e1eb;
    justify-content: space-between;
    white-space: pre-line;
  }
  .links {
    flex-wrap: wrap;
    padding-top: 10px;
    font-size: 13px;
  }
  @media (max-width: 850px) {
    .line {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 12px;
    }
    .product {
      grid-column: 1/-1;
    }
    .end {
      text-align: left;
      grid-column: 1/-1;
    }
    .change {
      align-items: flex-start;
      flex-direction: column;
    }
    article {
      padding: 12px;
    }
  }
</style>
