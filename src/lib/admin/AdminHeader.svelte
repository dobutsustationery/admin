<script lang="ts">
  import { afterNavigate, goto } from "$app/navigation";
  import { tick } from "svelte";
  import {
    LayoutGrid,
    ChevronDown,
    Search,
    ArrowUpRight,
    Package,
    Camera,
    FileText,
    ShoppingBag,
    ClipboardList,
    BarChart3,
    RefreshCw,
    Boxes,
    Tags,
    Calendar,
    Clock,
    User,
    History,
    Image as ImageIcon,
  } from "lucide-svelte";
  import { store } from "$lib/store";
  import { selectStore } from "$lib/select-store";
  import { accountName, user } from "$lib/user-store";
  import ImageThumbnail from "$lib/components/ImageThumbnail.svelte";
  import { searchItems, units } from "./items";
  export let unsyncedActions: number;
  const items = selectStore(store, (s) => s.inventory.idToItem);
  const queue = selectStore(store, (s) => s.syncQueue);
  const groups = [
    {
      name: "Orders & stock",
      links: [
        ["Customer orders", "/orders", ShoppingBag],
        ["Receive stock", "/order-receipt", Package],
        ["Customs summary", "/customs-summary", FileText],
        ["Import event sales", "/live-event-import", Calendar],
        ["Inventory", "/inventory", Boxes],
        ["Inventory value", "/inventory-value", BarChart3],
      ],
    },
    {
      name: "Products",
      links: [
        ["Photos", "/photos", Camera],
        ["Create listings", "/listings/create", ClipboardList],
        ["Product catalog", "/shopify-products", Tags],
        ["Amazon categories", "/amazon-categories", LayoutGrid],
      ],
    },
    {
      name: "Listing sync",
      links: [
        ["All channels", "/listing-sync", RefreshCw],
        ["Shopify", "/listing-sync?channel=shopify", ShoppingBag],
        ["Etsy", "/listing-sync?channel=etsy", Tags],
        ["Amazon", "/listing-sync?channel=amazon", Package],
      ],
    },
  ] as const;
  let menu: HTMLButtonElement, input: HTMLInputElement, header: HTMLElement;
  let open: "menu" | "search" | null = null;
  let query = "",
    active = 0;
  $: matches = searchItems($items, open === "search" ? query : "");
  $: selected = Math.min(active, matches.results.length - 1);
  $: busy = $queue?.queuedCount || $queue?.processingCount || unsyncedActions;
  function close() {
    open = null;
    active = 0;
  }
  afterNavigate(() => {
    close();
    query = "";
  });
  function outside(e: Event) {
    if (!header?.contains(e.target as Node)) close();
  }
  function keys(e: KeyboardEvent) {
    if (
      e.defaultPrevented ||
      e.isComposing ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    if (e.key === "Escape" && open) {
      if (open === "menu") menu.focus();
      else query = "";
      close();
    }
    if (
      e.key === "/" &&
      !(e.target as HTMLElement)?.closest(
        "input,textarea,select,[contenteditable]",
      )
    ) {
      e.preventDefault();
      input.focus();
      open = "search";
    }
  }
  function choose(key: string) {
    goto("/itemhistory?itemKey=" + encodeURIComponent(key));
  }
  async function navigate(e: KeyboardEvent) {
    if (e.isComposing || open !== "search" || selected < 0) return;
    if (e.key === "Enter") {
      e.preventDefault();
      choose(matches.results[selected][0]);
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      active =
        (selected + (e.key === "ArrowDown" ? 1 : -1) + matches.results.length) %
        matches.results.length;
      await tick();
      document
        .getElementById("choice-" + active)
        ?.scrollIntoView({ block: "nearest" });
    }
  }
</script>

<svelte:window
  on:keydown={keys}
  on:pointerdown={outside}
  on:focusin={outside}
/>
<header bind:this={header} aria-label="Admin">
  <div class="bar">
    <a class="brand" href="/" aria-label="Dobutsu home"
      ><LayoutGrid size={27} strokeWidth={2.6} />Dobutsu</a
    >
    <button
      bind:this={menu}
      class="toggle"
      aria-expanded={open === "menu"}
      aria-controls="admin-menu"
      on:click={() => (open = open === "menu" ? null : "menu")}
      >Menu <ChevronDown size={16} /></button
    >
    {#if open === "menu"}
      <nav id="admin-menu" aria-label="Main menu">
        {#each groups as group}
          <section>
            <h2>{group.name}</h2>
            {#each group.links as [label, href, icon]}
              <a {href}><svelte:component this={icon} size={18} />{label}</a>
            {/each}
          </section>
        {/each}
        <footer>
          <a href="/sync-status"><Clock size={17} />Activity</a><a href="/audit"
            ><History size={17} />Audit log</a
          ><a href="/account"><User size={17} />Account</a><a href="/legacy"
            >Legacy admin <ArrowUpRight size={16} /></a
          >
        </footer>
      </nav>
    {/if}
    <div class="search">
      <Search size={19} />
      <input
        type="search"
        role="combobox"
        aria-label="Find an item"
        aria-autocomplete="list"
        aria-controls="items"
        aria-expanded={open === "search"}
        aria-activedescendant={selected >= 0 ? "choice-" + selected : undefined}
        placeholder="Find by JAN, item key or description"
        bind:this={input}
        bind:value={query}
        on:focus={() => (open = "search")}
        on:click={() => (open = "search")}
        on:input={() => {
          active = 0;
          open = "search";
        }}
        on:keydown={navigate}
        on:blur={() => {
          if (open === "search") close();
        }}
      />
      {#if !query}<kbd>/</kbd>{/if}
      {#if open === "search"}
        <div class="results" role="presentation" on:mousedown|preventDefault>
          <div role="status">
            {query.length < 3
              ? "Type at least 3 characters"
              : matches.results.length
                ? matches.results.length +
                  " shown" +
                  (matches.more
                    ? " · " + matches.more + " more · Refine your search"
                    : "")
                : "No matching items"}{#if selected >= 0}<span>On hand</span
              >{/if}
          </div>
          <div id="items" role="listbox" aria-label="Matching items">
            {#each matches.results as [key, item], idx (key)}
              <button
                id={"choice-" + idx}
                role="option"
                tabindex="-1"
                aria-selected={idx === selected}
                on:click={() => choose(key)}
              >
                {#if item.image}<ImageThumbnail
                    src={item.image}
                    width="44px"
                    height="44px"
                    alt=""
                  />{:else}<ImageIcon size={28} />{/if}
                <span
                  >{item.description || item.janCode}{item.subtype
                    ? " · " + item.subtype
                    : ""}<small>{key}</small></span
                ><strong>{units(item)}</strong>
              </button>
            {/each}
          </div>
        </div>
      {/if}
    </div>
    <a class="activity" href="/sync-status" on:focus={close}
      ><img
        alt=""
        width="35"
        height="32"
        src="/hedgehogs/HedgehogV6ColourTransparentBG.png"
      />Activity{#if busy}<i aria-label="Work in progress"></i>{/if}</a
    >
    <a class="avatar" href="/account" aria-label="Account"
      >{accountName($user)[0].toUpperCase()}</a
    >
  </div>
</header>

<style>
  header {
    position: relative;
    background: white;
    border-bottom: 1px solid var(--line);
    z-index: 20;
  }
  .bar {
    display: flex;
    position: relative;
    align-items: center;
    gap: clamp(1rem, 2.7vw, 2.6rem);
    max-width: 1440px;
    margin: auto;
    padding: 0.82rem var(--gutter);
  }
  button {
    background: transparent;
    border: 0;
    padding: 0;
  }
  a,
  button,
  .search {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }
  .brand {
    font-size: 1.6rem;
    font-weight: 750;
    letter-spacing: -0.045em;
  }
  .toggle,
  .activity {
    font-size: 1.08rem;
    position: relative;
  }
  .activity img {
    object-fit: contain;
  }
  .activity i {
    position: absolute;
    right: -8px;
    top: 2px;
    width: 8px;
    height: 8px;
    background: var(--accent);
    border-radius: 50%;
  }
  .avatar {
    width: 37px;
    height: 37px;
    border-radius: 50%;
    background: #f9d6b2;
    justify-content: center;
    font-weight: 600;
  }
  .search {
    flex: 1;
    position: relative;
    background: #f3f2ef;
    padding: 0 0.9rem;
    height: 44px;
    border-radius: 13px;
    max-width: 680px;
    margin: auto;
    min-width: 0;
  }
  input {
    flex: 1;
    min-width: 0;
    background: transparent;
    border: 0;
    height: 100%;
  }
  .search:focus-within {
    box-shadow: 0 0 0 2px #817667;
  }
  .bar input:focus-visible {
    outline: none;
  }
  kbd {
    padding: 0.15rem 0.5rem;
    border: 1px solid #cecac3;
    border-radius: 5px;
    background: white;
  }
  nav,
  .results {
    position: absolute;
    background: white;
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: 0 12px 38px #2821192b;
    overflow: auto;
    max-height: calc(100dvh - 9rem);
  }
  nav {
    top: 100%;
    left: 12%;
    width: min(76%, 940px);
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 1.3rem;
    gap: 1rem;
  }
  nav h2 {
    font-size: 0.76rem;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: var(--muted);
    padding: 0.6rem;
  }
  nav a {
    padding: 0.68rem;
    border-radius: 6px;
  }
  nav a:hover,
  nav a:focus-visible,
  .toggle:hover,
  .activity:hover,
  .results button:hover,
  .results button[aria-selected="true"] {
    background: #fcebdc;
  }
  footer {
    grid-column: 1/-1;
    border-top: 1px solid var(--line);
    display: flex;
    padding-top: 0.6rem;
    flex-wrap: wrap;
  }
  footer a:last-child {
    margin-left: auto;
    color: var(--accent);
  }
  .results {
    top: calc(100% + 0.45rem);
    left: 0;
    width: 100%;
  }
  .results button {
    width: 100%;
    text-align: left;
    border-top: 1px solid var(--line);
    padding: 0.78rem 1rem;
    display: grid;
    grid-template-columns: 46px 1fr auto;
  }
  .results span {
    overflow-wrap: anywhere;
    min-width: 0;
  }
  small {
    font: 0.85rem monospace;
    display: block;
    margin-top: 0.28rem;
    color: var(--muted);
  }
  [role="status"] {
    display: flex;
    justify-content: space-between;
    font-size: 0.88rem;
    color: var(--muted);
    padding: 0.8rem 1rem;
  }
  @media (max-width: 820px) {
    .bar {
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0.7rem;
    }
    .brand {
      font-size: 1.25rem;
    }
    .activity,
    .bar .toggle {
      font-size: 0.95rem;
      gap: 0.18rem;
    }
    .activity img {
      width: 26px;
    }
    .search {
      flex-basis: 100%;
      order: 1;
      max-width: none;
    }
    nav {
      left: 1rem;
      width: calc(100% - 2rem);
      grid-template-columns: 1fr;
      padding: 0.9rem;
    }
    footer a:last-child {
      margin-left: 0;
    }
  }
  @media (max-width: 370px) {
    .brand :global(svg),
    .activity img {
      display: none;
    }
  }
  @media (max-width: 390px) {
    kbd {
      display: none;
    }
    .bar input {
      font-size: 0.9rem;
    }
  }
</style>
