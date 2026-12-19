<script lang="ts">
  import "../app.css"; // Import global styles
  import AdminHeader from "$lib/admin/AdminHeader.svelte";
  import Navigation from "$lib/components/Navigation.svelte";
  import PhotoUploadManager from "$lib/components/PhotoUploadManager.svelte";
  import LoadingScreen from "$lib/components/LoadingScreen.svelte";
  import StickyBannerContainer from "$lib/components/StickyBannerContainer.svelte";
  import Signin from "$lib/Signin.svelte"; // Static import
  import { onAuthStateChanged, signOut } from "firebase/auth";
  import { auth, firestore, googleAuthProvider } from "$lib/firebase"; // Ensure imports are correct based on file context
  import {
    collection,
    getDocs,
    getDocFromServer,
    where,
    doc,
    limit,
    onSnapshot,
    orderBy,
    query,
    setDoc,
    type Unsubscribe,
  } from "firebase/firestore";
  import { onMount } from "svelte";
  import {
    store,
    initialSyncReady,
    inventory_synced,
    snapshotMetadata,
    hydrate,
    setSnapshotPersistencePaused,
  } from "$lib/store";
  import { user } from "$lib/user-store";
  import type { AnyAction } from "$lib/store";
  import {
    watchBroadcastActions,
    type BroadcastProgress,
  } from "$lib/redux-firestore";
  import {
    replace_shopify_sync_events,
    reset_shopify_sync_state,
  } from "$lib/shopify-sync-slice";
  import type { ShopifySyncEvent } from "$lib/shopify-sync-model";
  import {
    replace_sync_events,
    reset_sync_queue_state,
    type SyncEvent,
  } from "$lib/sync-queue-slice";
  import {
    SYNC_COLLECTION,
    toShopifySyncListenerEvent,
  } from "$lib/sync-events";
  import { recoverAmazonOrderEvents } from "$lib/amazon-order-recovery";
  import { makeInventoryItemKey } from "$lib/sku";
  import {
    getExpiryInfo as getPhotosExpiry,
    refreshTokensSilently as refreshPhotosSilently,
  } from "$lib/google-photos";
  import {
    getExpiryInfo as getDriveExpiry,
    refreshTokensSilently as refreshDriveSilently,
  } from "$lib/google-drive";
  import AuthRefreshBanner from "$lib/components/AuthRefreshBanner.svelte";

  import { page } from "$app/stores";
  import { loadChannel, requiredChannels } from "$lib/channel-loader";
  import { listenStream } from "$lib/stream-listener";
  import { parseLayout, useLayout, splitEnabled } from "$lib/stream-config";
  import { compareEvents, type ChannelStream } from "$lib/event-streams";
  import { cacheActions } from "$lib/action-cache";
  let setup: Promise<void> | undefined, stopConfig: Unsubscribe | undefined;
  let split = false;
  let session = 0;
  let active = new Map<ChannelStream, AbortController>();
  let loaded = new Set<ChannelStream>();
  let failures: Partial<Record<ChannelStream, string>> = {};
  async function configure() {
    const config = doc(firestore, "event_stream_config", "current");
    const project = firestore.app.options.projectId || "";
    const layout = parseLayout(
      (await getDocFromServer(config)).data(),
      project,
    );
    useLayout(layout);
    split = splitEnabled();
    await hydrate(async (cursor) => {
      const old = await getDocFromServer(
        doc(firestore, "broadcast", cursor.id),
      );
      return (
        old.exists() &&
        compareEvents(cursor, {
          id: old.id,
          timestamp: old.data().timestamp,
        }) === 0
      );
    });
    stopConfig = onSnapshot(
      config,
      (snap) => {
        if (
          !snap.metadata.fromCache &&
          (snap.data()?.mode ?? "legacy") !== layout.mode
        )
          window.location.reload();
        else if (
          layout.mode === "split" &&
          !snap.metadata.fromCache &&
          snap.data()?.generation !== layout.generation
        )
          window.location.reload();
      },
      (error) => console.error("Event configuration", error),
    );
  }
  function ensureChannel(channel: ChannelStream) {
    if (active.has(channel)) return;
    const controller = new AbortController();
    active.set(channel, controller);
    const fail = (e: Error) => {
      if (controller.signal.aborted) return;
      controller.abort();
      failures = { ...failures, [channel]: e.message };
      loaded.delete(channel);
      loaded = new Set(loaded);
    };
    loadChannel(
      firestore,
      channel,
      controller.signal,
      () => {
        if (!controller.signal.aborted) loaded = new Set([...loaded, channel]);
      },
      fail,
    ).catch(fail);
  }
  $: needed = split ? requiredChannels($page.url.pathname) : [];
  $: if (split && $initialSyncReady && me.signedIn)
    for (const c of needed) ensureChannel(c);
  $: waiting = needed.filter((c) => !loaded.has(c));
  $: failed = waiting.find((c) => failures[c]);

  // Define User interface
  interface User {
    signedIn: boolean;
    uid?: string;
    email?: string;
    name?: string;
    photo?: string;
    last?: number;
  }

  let me: User = { signedIn: false };
  let loadingState: "initializing" | "loading" | "ready" = "initializing";
  let loadingProgress: number | undefined;
  let loadingMessage = "Starting up...";
  let loadingDetail = "";
  let navigationOpen = false;
  $: route = $page.url.pathname.replace(/\/+$/, "") || "/";
  $: modern = ["/", "/account", "/orders"].includes(route);
  let isRefreshingTokens = false;
  let refreshRequired = false;

  async function checkAndRefreshTokens() {
    if (!me.signedIn || isRefreshingTokens) return;

    const photosExpiry = getPhotosExpiry();
    const driveExpiry = getDriveExpiry();

    // Refresh when less than 15 minutes remain (about 45 minutes into a 60-minute token).
    const NEEDS_REFRESH_SECONDS = 15 * 60;

    const photosNeedsRefresh =
      photosExpiry &&
      !photosExpiry.expired &&
      photosExpiry.expiresInSeconds < NEEDS_REFRESH_SECONDS;
    const driveNeedsRefresh =
      driveExpiry &&
      !driveExpiry.expired &&
      driveExpiry.expiresInSeconds < NEEDS_REFRESH_SECONDS;

    if (photosNeedsRefresh || driveNeedsRefresh) {
      console.log(
        "[Layout] Tokens nearing expiry, initiating silent refresh...",
      );
      isRefreshingTokens = true;
      refreshRequired = false;
      try {
        const success = await refreshPhotosSilently();
        if (success) {
          console.log("[Layout] Silent refresh successful.");
          isRefreshingTokens = false;
        } else {
          console.warn(
            "[Layout] Silent refresh failed or requires interaction.",
          );
          // Don't set isRefreshingTokens false immediately, show "Required" banner
          refreshRequired = true;
        }
      } catch (e) {
        console.error("[Layout] Auto-refresh error", e);
        refreshRequired = true;
      }
    }
  }

  function handleUserChange(firebaseUser: any) {
    const id = ++session;
    if (firebaseUser && firebaseUser.email) {
      if (typeof window !== "undefined") {
        const checkScopes = async () => {
          let attempts = 0;
          const maxAttempts = 3;

          while (attempts < maxAttempts) {
            const storedTokenString = localStorage.getItem(
              "google_photos_access_token",
            );
            let hasAllScopes = false;

            if (storedTokenString) {
              try {
                const token = JSON.parse(storedTokenString);
                if (token && token.scope) {
                  const scopeStr = token.scope;
                  // Strict Check: Must have Picker AND (Drive Readonly OR Drive File OR Drive Full)
                  const hasPicker =
                    scopeStr.includes("photospicker.mediaitems.readonly") ||
                    scopeStr.includes("cloud-platform");
                  const hasDrive =
                    scopeStr.includes("drive.readonly") ||
                    scopeStr.includes("drive.file") ||
                    (scopeStr.includes("/drive") &&
                      !scopeStr.includes("drive.appdata"));

                  // Relax check: have either one to be considered "valid enough" to keep the token
                  // Individual pages will still check for their specific required scopes
                  hasAllScopes = hasPicker || hasDrive;

                  if (!hasAllScopes && attempts === maxAttempts - 1) {
                    console.warn(
                      `[Layout] No recognized scopes found. Scopes: ${scopeStr}`,
                    );
                    // Force invalidate here too so the UI updates to "Not Connected"
                    localStorage.removeItem("google_photos_access_token");
                  }
                }
              } catch (e) {}
            }

            if (hasAllScopes) {
              return true;
            }

            attempts++;
            await new Promise((r) => setTimeout(r, 200));
          }
          return false;
        };

        checkScopes().then(async (valid) => {
          if (!valid) {
            console.warn(
              "[Layout] User signed in but missing required scopes or token. Functionality may be limited until 'Switch Account' is used.",
            );
            // Do NOT sign out. Allow user to enter and fix connection.
            // Proceed to set user state below.
          }

          // Proceed regardless of validity (allow fixing in UI)
          if (true) {
            if (session !== id) return;
            loadingState = unsubscribeBroadcast ? loadingState : "loading";
            const { uid, email, displayName, photoURL } = firebaseUser;
            const signedInUser = {
              signedIn: true,
              uid,
              email,
              name: displayName || "Unknown",
              photo: photoURL || "",
              last: new Date().getTime(),
            };

            try {
              await (setup ??= configure());
            } catch (e: any) {
              loadingState = "loading";
              loadingMessage =
                e.message ||
                "Unable to load event configuration. Reload to retry.";
              setup = undefined;
              return;
            }
            if (session !== id) return;

            me = signedInUser;
            $user = me;

            // Only transition to loading if we aren't already listening
            if (!unsubscribeBroadcast) {
              loadingState = "loading";
              loadingProgress = undefined;
              loadingMessage = snapshotMetadata
                ? "Checking for new actions..."
                : "Counting actions...";
              loadingDetail = "";
              setSnapshotPersistencePaused(true);
            }

            if (uid) {
              // Only write if we have a UID (always true here)
              setDoc(doc(firestore as any, "users", email), {
                uid: me.uid,
                name: me.name,
                email: me.email,
                photo: me.photo,
                activity_timestamp: new Date().getTime(),
              }).catch(console.error);
            }

            if (!unsubscribeBroadcast) {
              unsubscribeBroadcast = split
                ? startBusinessListener()
                : startBroadcastListener();
            }
            if (!unsubscribeShopifySync) {
              unsubscribeShopifySync = startShopifySyncListener();
            }
          }
        });
        return;
      }
    } else {
      me = { signedIn: false };
      initialSyncReady.set(false);
      for (const controller of active.values()) controller.abort();
      active.clear();
      loaded = new Set();
      failures = {};
      loadingState = "ready";
      setSnapshotPersistencePaused(false);
      if (unsubscribeBroadcast) {
        unsubscribeBroadcast();
        unsubscribeBroadcast = undefined;
      }
      if (unsubscribeShopifySync) {
        unsubscribeShopifySync();
        unsubscribeShopifySync = undefined;
      }
      store.dispatch(reset_shopify_sync_state());
      store.dispatch(reset_sync_queue_state());
    }
  }

  // Original broadcast logic variables
  const executedActions: { [k: string]: AnyAction } = {};
  const confirmedActions: { [k: string]: AnyAction } = {};
  let unsyncedActions = 0;
  let loadedActionCount = 0;
  let unsubscribeBroadcast: Unsubscribe | undefined;
  let unsubscribeShopifySync: Unsubscribe | undefined;

  function startBusinessListener() {
    const recoveredFromSnapshot = !!snapshotMetadata;
    const controller = new AbortController();
    const { signal } = controller;
    function failed(error: Error) {
      if (signal.aborted) return;
      controller.abort();
      initialSyncReady.set(false);
      loadingState = "loading";
      loadingProgress = undefined;
      loadingMessage = "Business history failed to load. Reload to retry.";
      loadingDetail = error.message;
      console.error(error);
    }
    listenStream(firestore, "business", {
      signal,
      cursor: snapshotMetadata,
      failed,
      pending: (count) => {
        unsyncedActions = count;
      },
      progress: (loaded, total) => {
        loadingMessage = "Loading business history…";
        loadingProgress = total ? (loaded / total) * 100 : undefined;
        loadingDetail = total
          ? `${loaded.toLocaleString()} / ${total.toLocaleString()} actions`
          : `${loaded.toLocaleString()} actions loaded`;
      },
      async apply(events, live) {
        for (const event of events)
          store.dispatch(
            (live
              ? event
              : { ...event, _replaying: true }) as unknown as AnyAction,
          );
        await cacheActions(events);
      },
      async ready() {
        store.dispatch(inventory_synced());
        // Old snapshots may predate order support. Cold replay already
        // contains the complete active business history.
        if (
          recoveredFromSnapshot &&
          !store.getState().inventory.amazonOrdersRecovered
        ) {
          const q = query(
            collection(firestore, "business"),
            where("type", "==", "amazon_order_reconciled"),
          );
          const orders = await getDocs(q);
          if (signal.aborted) return;
          recoverAmazonOrderEvents(
            store,
            orders.docs.map((d) => ({ ...d.data(), id: d.id })),
          );
        } else if (!recoveredFromSnapshot) recoverAmazonOrderEvents(store, []);
        initialSyncReady.set(true);
        setSnapshotPersistencePaused(false, { flush: true });
        loadingState = "ready";
      },
    }).catch(failed);
    return () => controller.abort();
  }

  function startBroadcastListener() {
    let innerUnsub: Unsubscribe | undefined;
    const p = watchBroadcastActions(
      firestore,
      (actions) => {
        loadedActionCount += actions.length;
        actions.forEach((actionItem) => {
          const action = actionItem as unknown as AnyAction;
          const id = actionItem.id;

          const isAlreadyExecuted =
            executedActions[id] !== undefined ||
            store.getState().history.executedActions?.[id];

          if (!isAlreadyExecuted) {
            executedActions[id] = action;
            if (action.type === "retype_item") {
              const payload = (action as any).payload || {};
              const itemKey = payload.itemKey;
              const newItemKey = makeInventoryItemKey(
                payload.janCode,
                payload.subtype,
              );
              if (itemKey == newItemKey) {
                console.error("bad retype item detected", id);
              }
            }
            store.dispatch(action);
          }
          if ((action as any).timestamp !== null) {
            confirmedActions[id] = action;
          }
          unsyncedActions =
            Object.keys(executedActions).length -
            Object.keys(confirmedActions).length;
        });
        store.dispatch(inventory_synced());
      },
      {
        resumeCursor: snapshotMetadata,
        onProgress: (progress: BroadcastProgress) => {
          loadingState = "loading";
          loadingProgress = progress.total ? progress.percent : undefined;
          loadingMessage = progress.message;
          if (progress.total > 0) {
            loadingDetail = `${progress.loaded.toLocaleString()} / ${progress.total.toLocaleString()} actions`;
          } else if (progress.loaded > 0) {
            loadingDetail = `${progress.loaded.toLocaleString()} actions`;
          } else {
            loadingDetail = "";
          }
        },
        onReady: async () => {
          if (!store.getState().inventory.amazonOrdersRecovered) {
            loadingMessage = "Checking Amazon order history...";
            try {
              const events = await getDocs(
                query(
                  collection(firestore, "broadcast"),
                  where("type", "==", "amazon_order_reconciled"),
                ),
              );
              recoverAmazonOrderEvents(
                store,
                events.docs.map((d) => ({ ...d.data(), id: d.id })),
              );
            } catch (error) {
              console.error(
                "[Amazon orders] Targeted cache recovery failed",
                error,
              );
              loadingMessage =
                "Failed to recover Amazon orders. Reload to try again.";
              return;
            }
          }
          initialSyncReady.set(true);
          loadingProgress = 100;
          loadingMessage = "Live sync connected.";
          setSnapshotPersistencePaused(false, { flush: true });
          if (me.signedIn) {
            loadingState = "ready";
          }
        },
        errorCallback: (error) => {
          console.error("[Broadcast] Bootstrap failed", error);
          loadingMessage = "Failed to load action history.";
        },
      },
    )
      .then((unsub) => {
        innerUnsub = unsub;
        return unsub;
      })
      .catch((error) => {
        console.error("[Broadcast] Listener startup failed", error);
        loadingMessage = "Failed to load action history.";
        return undefined;
      });

    return () => {
      if (innerUnsub) {
        innerUnsub();
      } else {
        p.then((unsub) => {
          if (unsub) unsub();
        });
      }
    };
  }

  function startShopifySyncListener() {
    const q = query(
      collection(firestore, SYNC_COLLECTION),
      orderBy("createdAtMs", "desc"),
      limit(5000),
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const events = snapshot.docs.map((eventDoc) =>
          toShopifySyncListenerEvent({
            id: eventDoc.id,
            data: eventDoc.data() as Record<string, any>,
          }),
        ) as ShopifySyncEvent[];
        store.dispatch(replace_sync_events(events as SyncEvent[]));
        store.dispatch(replace_shopify_sync_events(events));
      },
      (error) => {
        console.error(
          `[ShopifySync] Listener failed for ${SYNC_COLLECTION}`,
          error,
        );
      },
    );
  }

  onMount(() => {
    // Auth Listener
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      handleUserChange(u);
    });

    // Console suppression for tests
    const originalConsoleError = console.error;
    console.error = (...args: any[]) => {
      if (
        String(args[0]).includes("Component auth has not been registered yet")
      )
        return;
      originalConsoleError.apply(console, args);
    };

    // Fallback sync
    setTimeout(() => {
      store.dispatch(inventory_synced());
    }, 10000);

    // Auto-refresh timer (every 60s)
    const refreshInterval = setInterval(checkAndRefreshTokens, 60000);
    // Also check once immediately on mount (delayed slightly to allow hydration)
    setTimeout(checkAndRefreshTokens, 2000);

    return () => {
      unsubscribe();
      stopConfig?.();
      for (const controller of active.values()) controller.abort();
      if (unsubscribeBroadcast) unsubscribeBroadcast();
      if (unsubscribeShopifySync) unsubscribeShopifySync();
      clearInterval(refreshInterval);
      if (typeof window !== "undefined") delete (window as any).__store;
    };
  });

  if (
    typeof window !== "undefined" &&
    import.meta.env.VITE_ENABLE_TEST_HOOKS === "true"
  ) {
    (window as any).__store = store;
    (window as any).__firebaseAuth = auth;
  }
</script>

{#if me.signedIn}
  <div class="app-shell" class:modern>
    {#if modern}
      <AdminHeader {unsyncedActions} />
    {:else}
      <Navigation {unsyncedActions} bind:isOpen={navigationOpen} />
    {/if}
    {#if loadingState === "ready"}
      <PhotoUploadManager />
    {/if}

    <main class="main-content" class:nav-open={navigationOpen}>
      {#if !modern}<StickyBannerContainer />{/if}
      {#if split && !$initialSyncReady}
        <!-- Business replay owns the loading screen. -->
      {:else if failed}
        <p role="alert">
          Could not load {failed === "amazon_legacy" ? "Amazon" : "Shopify"} data.
          {failures[failed]}
        </p>
        <button on:click={() => window.location.reload()}>Reload</button>
      {:else if waiting.length}
        <p role="status">
          Loading {waiting
            .map((c) => (c === "amazon_legacy" ? "Amazon" : "Shopify"))
            .join(" and ")} listings…
        </p>
      {:else}
        <slot />
      {/if}
    </main>

    {#if isRefreshingTokens}
      <AuthRefreshBanner type={refreshRequired ? "required" : "refreshing"} />
    {/if}
  </div>

  {#if loadingState !== "ready"}
    <LoadingScreen
      status={loadingState}
      progress={loadingProgress}
      message={loadingMessage}
      detail={loadingDetail}
    />
  {/if}
{:else if loadingState === "initializing"}
  <LoadingScreen
    status="initializing"
    progress={loadingProgress}
    message="Initializing authentication..."
  />
{:else}
  <div class="signin-container">
    <h1>Dobutsu Admin</h1>
    <Signin
      {auth}
      {googleAuthProvider}
      on:user_changed={(e) =>
        handleUserChange(
          e.detail.signedIn
            ? { email: e.detail.email, uid: e.detail.uid }
            : null,
        )}
    />
  </div>
{/if}

<style>
  .app-shell {
    display: flex;
    min-height: 100vh;
  }

  .main-content {
    flex: 1;
    min-width: 0; /* Prevent flex item from expanding beyond viewport */
    padding: 1rem;
    padding-left: 250px; /* Width of nav */
    transition: padding-left 0.3s ease-in-out;
  }

  /* Mobile: Nav is hidden/overlay, so no padding */
  @media (max-width: 768px) {
    .main-content {
      padding-left: 0;
    }
  }

  .app-shell.modern {
    display: block;
    background: #f8f7f2;
    color: #201f1d;
    --accent: #c7381d;
    --line: #dcdad3;
    --muted: #655f59;
    --gutter: clamp(1rem, 4vw, 4rem);
  }
  .modern .main-content {
    padding: 0;
    transition: none;
  }
  .modern :global(:focus-visible) {
    outline: 3px solid #265c91;
    outline-offset: 2px;
  }
  .modern :global(button),
  .modern :global(input) {
    font: inherit;
    color: inherit;
  }
  .modern :global(.work) {
    max-width: 1440px;
    margin: auto;
    padding: clamp(1.4rem, 3.5vw, 3rem) var(--gutter);
  }
  .modern :global(h1) {
    font-size: clamp(2rem, 3.6vw, 3rem);
    margin: 0;
    letter-spacing: -0.04em;
  }
  .modern :global(h2) {
    font-size: 1.35rem;
    margin: 0;
    letter-spacing: -0.025em;
  }
  .modern :global(.panel) {
    background: white;
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: clamp(1rem, 2vw, 1.6rem);
    min-width: 0;
  }
  .modern :global(.action) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    border: 1px solid #aaa59f;
    background: white;
    padding: 0.74rem 1.1rem;
    border-radius: 8px;
    font-weight: 600;
  }
  .modern :global(.action:hover) {
    background: #f4f2ee;
  }
  .modern :global(.action.primary) {
    background: var(--accent);
    border-color: var(--accent);
    color: white;
  }
  .modern :global(.action.primary:hover) {
    background: #a02e18;
  }
  .modern :global(button:disabled) {
    cursor: default;
    opacity: 0.55;
  }
  .signin-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100vh;
  }
</style>
