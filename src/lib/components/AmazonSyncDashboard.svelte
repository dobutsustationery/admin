<script lang="ts">
  import { businessCollection, eventCollection } from "$lib/stream-config";
  import { page } from "$app/stores";
  import { onDestroy, tick } from "svelte";
  import {
    addDoc,
    doc,
    getDocs,
    getDoc,
    runTransaction,
    collection,
    onSnapshot,
    query,
    serverTimestamp,
    where,
  } from "firebase/firestore";
  import { firestore } from "$lib/firebase";
  import { store, initialSyncReady } from "$lib/store";
  import { user } from "$lib/user-store";
  import { selectStore } from "$lib/select-store";
  import {
    selectAmazonListingInputs,
    selectAmazonSyncRows,
  } from "$lib/listing-view-selectors";
  const viewState = selectStore(store, selectAmazonListingInputs);
  import { selectMarketplaceListingInputs } from "$lib/listing-view-selectors";
  const marketplaceState = selectStore(store, selectMarketplaceListingInputs);
  const auditStatus = selectStore(store, (s) => s.amazonAudit);

  import { UK_MARKETPLACE } from "$lib/amazon-audit";
  import {
    amazonSyncIssues,
    type AmazonSyncIssue,
  } from "$lib/amazon-sync-plan";
  import {
    projectMarketplaceIssues,
    marketplaceCoverage,
    marketplaceIssues,
    marketplaces,
    complianceKind,
    type MarketplaceIssue,
    type MarketplaceListing,
  } from "$lib/amazon-marketplace-issues";
  import AmazonSyncIssues from "./AmazonSyncIssues.svelte";
  import { legacyImageBaselines } from "$lib/amazon-images";
  import ImageThumbnail from "./ImageThumbnail.svelte";
  import type { AmazonSyncBrand } from "$lib/amazon-defaults";

  type Filter = "overview" | AmazonSyncIssue | MarketplaceIssue;
  const issue = $page.url.searchParams.get("issue") || "";
  let filter: Filter =
      Object.hasOwn(amazonSyncIssues, issue) ||
      Object.hasOwn(marketplaceIssues, issue)
        ? (issue as Filter)
        : "overview",
    market = "all",
    brand = "All",
    search = $page.url.searchParams.get("q") || "";
  let selected = new Set<string>();
  let value = "",
    language = "",
    noWarningsConfirmed = false,
    attest = false;
  let error = "",
    message = "",
    busy = false;
  let failures: any[] = [],
    listening = "";
  let pendingRequests: any[] = [];
  let stops: (() => void)[] = [];
  $: seller = $viewState.amazonAudit?.sellerId || "";
  let baselineSeller = "";
  $: if (
    $initialSyncReady &&
    $user?.uid &&
    seller &&
    baselineSeller !== seller &&
    Object.keys($viewState.amazonAudit?.observations || {}).length
  ) {
    baselineSeller = seller;
    initializeImages().catch((e) => (error = e.message));
  }
  async function initializeImages() {
    // An older open tab may have advanced its cache cursor while ignoring the
    // new EU job types. Recover only these facts, without replaying inventory.
    if (!store.getState().amazonAudit?.marketplaces) {
      const facts = await getDocs(
        query(
          collection(firestore, eventCollection("amazonAudit/marketplaces")),
          where("type", "in", [
            "amazonAudit/marketplaces",
            "amazonAudit/marketplaceJob",
            "amazonAudit/compliance",
            "amazonAudit/unchanged",
          ]),
        ),
      );
      for (const fact of facts.docs) store.dispatch(fact.data() as any);
    }
    // Older tabs may have advanced their cursor past facts they did not yet
    // understand. Recover only the new observation type, never replay inventory.
    if (!$viewState.amazonAudit?.pricing) {
      const facts = await getDocs(
        query(
          collection(firestore, eventCollection("amazonAudit/pricing")),
          where("type", "==", "amazonAudit/pricing"),
        ),
      );
      for (const fact of facts.docs) store.dispatch(fact.data() as any);
    }
    const ref = doc(
      firestore,
      businessCollection(),
      `amazon-image-baseline-v1-${seller}`,
    );
    const baseline = await getDoc(ref);
    if (baseline.exists()) {
      const facts = baseline.data();
      const baselines = store.getState().amazonAudit?.imageBaselines || {};
      if (
        (facts.payload?.items || []).some(
          (b: any) =>
            (baselines[JSON.stringify([seller, UK_MARKETPLACE, b.sku])]?.at ||
              0) < b.at,
        )
      )
        store.dispatch(facts as any);
      return;
    }
    const items = await legacyImageBaselines($viewState);
    if (!items.length) return;
    const existing = await runTransaction(firestore, async (tx) => {
      const snapshot = await tx.get(ref);
      if (snapshot.exists()) return snapshot.data();
      tx.set(ref, {
        type: "amazonAudit/imageBaselines",
        payload: {
          sellerId: seller,
          marketplaceId: UK_MARKETPLACE,
          items,
          reason:
            "Existing Amazon images accepted by the operator during source-tracking migration.",
        },
        creator: $user!.uid,
        timestamp: serverTimestamp(),
      });
      return null;
    });
    if (existing) store.dispatch(existing as any);
  }

  $: coverage = marketplaceCoverage($auditStatus);
  $: rawRemote = projectMarketplaceIssues($marketplaceState);
  $: rawLocal = selectAmazonSyncRows($viewState);
  $: matches = (
    r: { title: string; handle: string; brand?: string },
    extra = "",
  ) =>
    (brand === "All" || brand === r.brand) &&
    `${r.title} ${r.handle} ${extra}`
      .toLowerCase()
      .includes(search.toLowerCase());
  $: remote = rawRemote
    .map((r) => ({
      ...r,
      offers: r.offers.filter(
        (o) => market === "all" || o.marketplaceId === market,
      ),
    }))
    .map((r) => ({
      ...r,
      issues: [
        ...new Set(r.offers.flatMap((o) => o.issues.map((i) => i.category))),
      ],
    }))
    .filter(
      (r) =>
        r.offers.length &&
        matches(r, r.offers.map((o) => `${o.sku} ${o.asin}`).join(" ")),
    );
  $: local =
    market === "all" || market === UK_MARKETPLACE
      ? rawLocal.filter((r) =>
          matches(r, r.details.map((d) => d.sku).join(" ")),
        )
      : [];
  $: groups = [
    ...Object.entries(marketplaceIssues).map(([key, label]) => ({
      key: key as Filter,
      label,
      count: remote.filter((r) => r.issues.includes(key as MarketplaceIssue))
        .length,
    })),
    ...Object.entries(amazonSyncIssues)
      .filter(([key]) => !["all", "synced"].includes(key))
      .map(([key, label]) => ({
        key: key as Filter,
        label: key === "attention" ? "UK sync failures" : `${label} · UK`,
        count: local.filter((r) => r.issues.includes(key as AmazonSyncIssue))
          .length,
      })),
  ].filter((g) => g.count > 0);
  $: remoteFilter = filter in marketplaceIssues;
  $: localFilter = filter !== "overview" && !remoteFilter;
  $: localIssue = filter as AmazonSyncIssue;
  $: sourceBrand = brand as AmazonSyncBrand | "All";
  $: currentLabel = remoteFilter
    ? marketplaceIssues[filter as MarketplaceIssue]
    : amazonSyncIssues[localIssue];
  function rowGroups(handle: string) {
    return groups.filter((g) =>
      g.key in marketplaceIssues
        ? remote.some(
            (r) =>
              r.handle === handle &&
              r.issues.includes(g.key as MarketplaceIssue),
          )
        : local.some(
            (r) =>
              r.handle === handle &&
              r.issues.includes(g.key as AmazonSyncIssue),
          ),
    );
  }
  $: visibleRemote = remoteFilter
    ? remote.filter((r) => r.issues.includes(filter as MarketplaceIssue))
    : remote;
  $: kind = complianceKind[filter as MarketplaceIssue] || "";
  $: targets = visibleRemote
    .filter((r) => selected.has(r.handle))
    .flatMap((r) =>
      r.offers
        .filter(
          (o) =>
            o.marketplaceId !== UK_MARKETPLACE &&
            o.issues.some((i) => i.category === filter),
        )
        .map((o) => ({ sku: o.sku, marketplaceId: o.marketplaceId })),
    );
  $: overview = [
    ...new Map([
      ...local
        .filter((r) =>
          r.issues.some((i) => !["synced", "processing"].includes(i)),
        )
        .map(
          (r) =>
            [
              r.handle,
              {
                handle: r.handle,
                title: r.title,
                image: r.image,
                brand: r.brand || "Other",
              },
            ] as const,
        ),
      ...remote.map(
        (r) =>
          [
            r.handle,
            {
              handle: r.handle,
              title: r.title,
              image: r.image,
              brand: r.brand || "Other",
            },
          ] as const,
      ),
    ]).values(),
  ];
  $: brands = [
    ...new Set([
      ...rawLocal.map((r) => r.brand || "Other"),
      ...rawRemote.map((r) => r.brand),
    ]),
  ].sort();
  $: if ($user?.uid && listening !== $user.uid) {
    stops.forEach((s) => s());
    stops = [];
    failures = [];
    listening = $user.uid;
    for (const name of ["request_amazon_audit", "request_amazon_compliance"])
      stops.push(
        onSnapshot(
          query(collection(firestore, name), where("creator", "==", listening)),
          (snap) => {
            pendingRequests = [
              ...pendingRequests.filter((r) => r.collection !== name),
              ...snap.docs
                .map((d) => ({ id: d.id, ...d.data(), collection: name }))
                .filter((r: any) => !r.queuedAt && !r.error),
            ];
            failures = [
              ...failures.filter((f) => f.collection !== name),
              ...snap.docs
                .map((d) => ({ id: d.id, ...d.data(), collection: name }))
                .filter((d: any) => d.error),
            ]
              .sort(
                (a: any, b: any) =>
                  (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0),
              )
              .slice(0, 10);
          },
          (e) => (error = e.message),
        ),
      );
  }
  onDestroy(() => stops.forEach((s) => s()));
  function jobStatus(job: any) {
    if (job.status !== "submitted") return job.status;
    const observation =
      $auditStatus?.observations?.[
        JSON.stringify([seller, job.marketplaceId, job.sku])
      ];
    if (
      !observation ||
      observation.at <= job.updatedAt ||
      observation.status !== 200
    )
      return "Submitted; awaiting Amazon clearance";
    return (observation.raw?.issues || []).some((i: any) =>
      ["100526", "100527", "100528", "100632"].includes(String(i.code)),
    )
      ? "Rechecked; Amazon still reports GPSR issues"
      : "Rechecked; no GPSR issues reported";
  }
  const country = (id: string) =>
    marketplaces.find((m) => m.id === id)?.country || id;
  const central = (id: string) =>
    `https://sellercentral.${marketplaces.find((m) => m.id === id)?.domain || "amazon.co.uk"}/performance/account/health/product-policies?marketplaceID=${id}`;
  const date = (at: number) =>
    at ? new Date(at).toLocaleString() : "Not checked";
  function choose(next: Filter) {
    filter = next;
    selected = new Set();
    value = "";
    language = "";
    noWarningsConfirmed = false;
    attest = false;
    message = "";
  }
  function toggle(handle: string) {
    selected = new Set(selected);
    if (selected.has(handle)) selected.delete(handle);
    else selected.add(handle);
  }
  function offersFor(row: MarketplaceListing) {
    return row.offers.filter((o) =>
      o.issues.some((i) => i.category === filter),
    );
  }
  function currentJobs(row: MarketplaceListing) {
    return (Object.values($auditStatus?.compliance || {}) as any[])
      .filter(
        (j) =>
          j.sellerId === seller &&
          row.offers.some(
            (o) => o.sku === j.sku && o.marketplaceId === j.marketplaceId,
          ),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 5);
  }
  async function refresh(row?: MarketplaceListing) {
    if (!$user) return;
    busy = true;
    error = "";
    try {
      if (!row)
        await addDoc(collection(firestore, "request_amazon_audit"), {
          creator: $user.uid,
          marketplaceId: UK_MARKETPLACE,
          scope: "europe",
          mode: "catalogue",
          skus: [],
          createdAt: serverTimestamp(),
        });
      else
        for (const id of new Set(row.offers.map((o) => o.marketplaceId))) {
          const skus = [
            ...new Set(
              row.offers
                .filter((o) => o.marketplaceId === id)
                .map((o) => o.sku),
            ),
          ];
          for (let i = 0; i < skus.length; i += 100)
            await addDoc(collection(firestore, "request_amazon_audit"), {
              creator: $user.uid,
              marketplaceId: id,
              mode: "selected",
              skus: skus.slice(i, i + 100),
              createdAt: serverTimestamp(),
            });
        }
      message = row
        ? "Recheck queued for this listing's affected stores. Issues clear only after Amazon confirms the change."
        : "Refresh queued for all participating UK and EU stores. Progress appears below and work continues if you leave.";
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  async function edit(row: MarketplaceListing) {
    selected = new Set([row.handle]);
    await tick();
    document
      .getElementById("gpsr-update")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  async function apply() {
    if (!$user || !seller || !targets.length) return;
    busy = true;
    error = "";
    try {
      if (attest && !noWarningsConfirmed)
        throw Error(
          "Confirm that all selected products need no warning or safety information.",
        );
      for (let i = 0; i < targets.length; i += 100)
        await addDoc(collection(firestore, "request_amazon_compliance"), {
          creator: $user.uid,
          sellerId: seller,
          targets: targets.slice(i, i + 100),
          kind: attest ? "safety_attestation" : kind,
          value,
          language,
          noWarningsConfirmed,
          createdAt: serverTimestamp(),
        });
      message = `GPSR update queued for ${targets.length} offers across ${new Set(targets.map((t) => t.marketplaceId)).size} stores. Submission acceptance is not compliance approval; the issues remain until Amazon clears them.`;
      selected = new Set();
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<section aria-label="Amazon sync dashboard">
  <div class="toolbar">
    <label
      >Store<select
        aria-label="Store"
        bind:value={market}
        on:change={() => choose("overview")}
        ><option value="all">All UK and EU stores</option
        >{#each coverage as m}<option value={m.id}>{m.name}</option
          >{/each}</select
      ></label
    >
    <label
      >Brand<select
        aria-label="Brand"
        bind:value={brand}
        on:change={() => (selected = new Set())}
        ><option>All</option>{#each brands as b}<option>{b}</option
          >{/each}</select
      ></label
    >
    <label class="search"
      >Search<input
        type="search"
        bind:value={search}
        placeholder="Product, JAN, SKU or ASIN"
      /></label
    >
    <button
      class="primary"
      disabled={busy ||
        !$user ||
        coverage.some((m) => m.run?.status === "waiting")}
      on:click={() => refresh()}>Refresh all stores</button
    >
  </div>
  <p>
    UK is the source for new ASINs and catalogue changes. This view also checks
    offers in every participating EU store, including offers copied by Amazon.
    Counts are listings; expand a listing to see its variants and countries.
  </p>
  <p>
    <a href="/amazon-categories">Amazon category mappings and exchange rate</a>
  </p>
  <details class="coverage">
    <summary
      >Store coverage · {coverage.filter((m) => m.run?.status === "complete")
        .length}/{coverage.length} latest audits complete</summary
    >
    <div class="coverage-grid">
      {#each coverage as m}<div>
          <strong>{m.country}</strong>
          {m.run
            ? `${m.run.status} · ${m.run.count} SKUs`
            : "Not checked"}<small
            >Last complete: {date(m.complete?.updatedAt || 0)}</small
          >{#if m.run?.error}<span class="error">{m.run.error}</span>{/if}
        </div>{/each}
    </div>
    <p>
      Automatic catalogue checks run daily. Missing or incomplete coverage does
      not mean a store has no problems.
    </p>
  </details>
  {#if message}<p role="status" class="message">{message}</p>{/if}
  {#if pendingRequests.length}<p class="message">
      {pendingRequests.length} request(s) queued for the server. Processing continues
      if you leave this page.
    </p>{/if}
  {#if error}<p role="alert" class="error">{error}</p>{/if}
  {#each failures as f}<p role="alert" class="error">
      Request failed: {f.error}
    </p>{/each}
  <nav class="filters" aria-label="Amazon issue categories">
    <button
      aria-pressed={filter === "overview"}
      on:click={() => choose("overview")}
      ><strong>{overview.length}</strong>Listings with issues</button
    >
    {#each groups as g}<button
        aria-label={`${g.label} (${g.count})`}
        aria-pressed={filter === g.key}
        on:click={() => choose(g.key)}
        ><strong>{g.count}</strong>{g.label}</button
      >{/each}
  </nav>
  {#if filter === "overview"}
    <h2>Listings with issues</h2>
    {#if !overview.length}<p>
        No issues in the checked data. Check store coverage above before
        treating this as a clean result.
      </p>{/if}
    {#each overview as row (row.handle)}<div class="listing summary-row">
        {#if row.image}<ImageThumbnail
            src={row.image}
            alt={row.title}
            width="56px"
            height="56px"
            fit="contain"
          />{/if}
        <div class="product">
          <strong>{row.title}</strong><small>{row.handle}</small>
          <div class="tags">
            {#each rowGroups(row.handle) as g}<button
                on:click={() => choose(g.key)}>{g.label}</button
              >{/each}
          </div>
        </div>
      </div>{/each}
  {:else if localFilter}
    <h2>{currentLabel} · UK source</h2>
    <AmazonSyncIssues
      compact
      focus={localIssue}
      brandFilter={sourceBrand}
      {search}
    />
  {:else}
    <h2>{currentLabel}</h2>
    {#if kind}
      <p>
        Select listings below, then submit the same information to their
        affected EU offers. Use the brand and store filters to narrow a batch.
      </p>
      <div class="editor" id="gpsr-update">
        <button
          on:click={() =>
            (selected = new Set(visibleRemote.map((r) => r.handle)))}
          >Select all {visibleRemote.length} listings</button
        ><button on:click={() => (selected = new Set())}>Clear selection</button
        >
        {#if kind === "manufacturer" || kind === "responsible_person"}
          <label
            >{kind === "manufacturer"
              ? "Manufacturer email or URL"
              : "EU Responsible Person email or URL"}<input
              bind:value
              placeholder="Contact reference registered in Seller Central"
            /></label
          >
          <p>
            First register the full contact details in Seller Central. This
            field references that contact using its email or URL.
          </p>
        {:else}
          <label
            ><input type="checkbox" bind:checked={attest} />These products need
            no warning or safety information</label
          >
          {#if attest}<label
              ><input type="checkbox" bind:checked={noWarningsConfirmed} />I
              confirm this is true for every selected product.</label
            >{:else}
            <label
              >Safety document URL<input
                bind:value
                type="url"
                placeholder="Public direct PDF or document URL"
              /></label
            >
            <label
              >Document language<select bind:value={language}
                ><option value="">Choose the document's language</option
                >{#each [...new Set( [...marketplaces.map((m) => m.language), "fr_BE", "el_GR"], )].sort() as lang}<option
                    value={lang}>{lang}</option
                  >{/each}</select
              ></label
            >
            <p>
              Use the document's actual language. Amazon must accept it for each
              destination store. Google Drive and Dropbox links are not
              supported.
            </p>
          {/if}
        {/if}
        <button
          class="primary"
          disabled={busy ||
            !targets.length ||
            (attest
              ? !noWarningsConfirmed
              : !value.trim() || (kind === "safety_document" && !language))}
          on:click={apply}
          >Submit GPSR update ({targets.length} offers · {new Set(
            targets.map((t) => t.marketplaceId),
          ).size} stores)</button
        >
      </div>
    {:else}<p>
        {filter === "eu_approval"
          ? "Request approval in each affected store. UK brand approval does not establish approval in another marketplace."
          : filter === "eu_epr"
            ? "Add or correct the required EPR registration in the affected store's Seller Central account."
            : filter === "gpsr_other"
              ? "Amazon has suppressed these offers without identifying a specific missing GPSR field here. Open the compliance request in Seller Central to see what Amazon requires."
              : "Review the exact Amazon response below. Recheck after addressing it; a normal catalogue sync cannot resolve every marketplace restriction."}
      </p>{/if}
    {#each visibleRemote as row (row.handle)}
      <div class="listing">
        <div class="summary-row">
          {#if kind}<input
              type="checkbox"
              aria-label={`Select ${row.title}`}
              checked={selected.has(row.handle)}
              on:change={() => toggle(row.handle)}
            />{/if}
          {#if row.image}<ImageThumbnail
              src={row.image}
              alt={row.title}
              width="56px"
              height="56px"
              fit="contain"
            />{/if}
          <div class="product">
            <strong>{row.title}</strong><small
              >{[
                ...new Set(offersFor(row).map((o) => country(o.marketplaceId))),
              ].join(" · ")} · {offersFor(row).length} affected offers</small
            >
          </div>
          {#if kind}<button on:click={() => edit(row)}
              >Update this listing</button
            >{/if}<button disabled={busy} on:click={() => refresh(row)}
            >Recheck listing</button
          >
        </div>
        <details>
          <summary>Variants, countries and Amazon responses</summary>
          {#each offersFor(row) as offer}<div class="offer">
              <strong>{country(offer.marketplaceId)} · SKU {offer.sku}</strong
              ><small>Checked {date(offer.at)}</small
              >{#each offer.issues.filter((i) => i.category === filter) as issue}<p
                >
                  {#if issue.suppressed}<strong
                      >Suppressed ·
                    </strong>{/if}{issue.code}: {issue.message}
                </p>{/each}<a
                href={central(offer.marketplaceId)}
                target="_blank"
                rel="noreferrer"
                >Resolve in {country(offer.marketplaceId)} Seller Central</a
              >{#if offer.asin}
                · <a
                  href={`https://www.${marketplaces.find((m) => m.id === offer.marketplaceId)?.domain}/dp/${offer.asin}`}
                  target="_blank"
                  rel="noreferrer">View ASIN {offer.asin}</a
                >{/if}
            </div>{/each}
        </details>
        {#each currentJobs(row) as job}<p
            class:error={job.status === "failed"}
            class="job"
          >
            GPSR {country(job.marketplaceId)} · {job.sku}: {jobStatus(job)} · {date(
              job.updatedAt,
            )}
            {job.error || ""}
          </p>{/each}
      </div>
    {/each}
    {#if !visibleRemote.length}<p>
        No remaining listings in this category for the selected filters.
      </p>{/if}
  {/if}
</section>

<style>
  .toolbar,
  .summary-row,
  .tags {
    display: flex;
    gap: 0.7rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .toolbar {
    align-items: end;
    margin: 1rem 0;
  }
  .search,
  .product {
    flex: 1;
    min-width: 180px;
  }
  label {
    display: block;
  }
  input,
  select,
  button {
    padding: 0.5rem 0.65rem;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
  }
  label > input:not([type="checkbox"]),
  select {
    display: block;
    width: 100%;
  }
  button {
    cursor: pointer;
    background: #f1f5f9;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .primary {
    background: #2563eb;
    color: white;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 1rem 0;
  }
  .filters button {
    text-align: left;
    min-width: 145px;
    max-width: 230px;
  }
  .filters strong {
    display: block;
    font-size: 1.5rem;
  }
  .filters button[aria-pressed="true"] {
    background: #1e40af;
    color: white;
  }
  .listing {
    padding: 1rem;
    border: 1px solid #cbd5e1;
    border-radius: 7px;
    margin: 0.65rem 0;
    background: white;
  }
  small {
    display: block;
    color: #64748b;
  }
  .tags {
    margin-top: 0.5rem;
  }
  .tags button {
    font-size: 0.8rem;
  }
  .coverage,
  .editor {
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 7px;
    padding: 1rem;
  }
  .coverage-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 1rem;
    margin-top: 1rem;
  }
  summary {
    cursor: pointer;
  }
  .listing details {
    margin-top: 0.7rem;
  }
  .offer {
    border-top: 1px solid #e2e8f0;
    padding: 0.8rem 0;
    overflow-wrap: anywhere;
  }
  .editor label {
    margin: 0.8rem 0;
  }
  .editor p,
  .job {
    font-size: 0.9rem;
  }
  .error {
    color: #b91c1c;
    background: #fef2f2;
    padding: 0.6rem;
  }
  .message {
    background: #eff6ff;
    padding: 0.7rem;
  }
  p {
    overflow-wrap: anywhere;
  }
</style>
