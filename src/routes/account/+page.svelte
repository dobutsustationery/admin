<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { signOut } from "firebase/auth";
  import { auth } from "$lib/firebase";
  import { accountName, user } from "$lib/user-store";
  import {
    getStoredToken,
    clearToken,
    refreshTokensSilently,
    initiateOAuthFlow,
  } from "$lib/google-auth-unified";
  import {
    HardDrive,
    Image,
    Sheet,
    CheckCircle,
    AlertCircle,
  } from "lucide-svelte";
  let token = getStoredToken(),
    pending = "",
    message = "",
    error = "",
    verified = "";
  function update() {
    token = getStoredToken();
  }
  onMount(() => {
    const id = setInterval(update, 15000);
    return () => clearInterval(id);
  });
  $: scopes = new Set(
    (token?.scope || "")
      .split(/\s+/)
      .map((s) => s.replace("https://www.googleapis.com/auth/", "")),
  );
  $: drive =
    scopes.has("drive") ||
    scopes.has("drive.file") ||
    scopes.has("drive.readonly");
  $: services = [
    ["Drive", HardDrive, drive],
    ["Photos", Image, scopes.has("photospicker.mediaitems.readonly")],
    [
      "Sheets",
      Sheet,
      drive ||
        scopes.has("spreadsheets") ||
        scopes.has("spreadsheets.readonly"),
    ],
  ] as const;
  const build = import.meta.env.VITE_APP_GIT_SHORT_HASH || "Unknown";
  async function perform(label: string, operation: () => Promise<void>) {
    if (pending) return;
    pending = label;
    message = "";
    error = "";
    try {
      await operation();
    } catch (e) {
      error =
        e instanceof Error ? e.message : "Could not complete this action.";
    } finally {
      pending = "";
      update();
    }
  }
  async function testDrive() {
    verified = "";
    const current = getStoredToken();
    if (!current) throw Error("Reconnect Google before testing Drive.");
    const folder = import.meta.env.VITE_GOOGLE_DRIVE_FOLDER_ID || "root";
    const params = new URLSearchParams({
      q: "'" + folder + "' in parents and trashed = false",
      pageSize: "1",
      fields: "files(id)",
    });
    const res = await fetch(
      "https://www.googleapis.com/drive/v3/files?" + params,
      { headers: { Authorization: "Bearer " + current.access_token } },
    );
    if (!res.ok) {
      throw Error(
        "Drive check failed (" +
          res.status +
          "). Check folder permissions or reconnect Google.",
      );
    }
    verified = current.access_token;
    message = "Drive file list request succeeded.";
  }
  async function refresh() {
    if (!(await refreshTokensSilently()))
      throw Error(
        "Access could not be refreshed. Reconnect Google to continue.",
      );
    message = "Google access refreshed.";
  }
  async function logout() {
    await signOut(auth);
    clearToken();
    await goto("/");
  }
  async function reset() {
    if (
      !confirm(
        "Clear cached data on this browser and reload the full history? This can take several minutes. Wait for pending changes to finish first.",
      )
    )
      return;
    const { clearActionCache } = await import("$lib/action-cache");
    await clearActionCache();
    window.location.reload();
  }
</script>

<svelte:head><title>Account · Dobutsu</title></svelte:head>
<div class="work">
  <h1>Account</h1>
  <div class="cards">
    <section class="panel identity" aria-label="Signed-in account">
      <div class="person">
        <span>{accountName($user)[0].toUpperCase()}</span>
        <div>
          <h2>{accountName($user)}</h2>
          <p>{$user.email}</p>
        </div>
      </div>
      <button
        disabled={!!pending}
        on:click={() => perform("Signing out", logout)}>Sign out</button
      >
    </section>
    <section class="panel">
      <h2>Google access</h2>
      {#each services as [name, icon, granted]}
        <div class="service">
          <svelte:component this={icon} size={21} />{name}
          <span class:granted
            >{#if granted}<CheckCircle size={18} />{:else}<AlertCircle
                size={18}
              />{/if}
            {!token
              ? "Not connected"
              : !granted
                ? "Permission missing"
                : name === "Drive" && verified === token.access_token
                  ? "Verified"
                  : "Permission granted"}</span
          >
        </div>
      {/each}
      <div class="buttons">
        <button
          class="action primary"
          disabled={!!pending}
          on:click={() =>
            perform("Connecting", () =>
              initiateOAuthFlow(true, undefined, true),
            )}>{token ? "Reconnect Google" : "Connect Google"}</button
        >
        {#if token}
          {#if drive}<button
              class="action"
              disabled={!!pending}
              on:click={() => perform("Testing Drive", testDrive)}
              >Test Drive access</button
            >{/if}
          <button
            disabled={!!pending}
            on:click={() => perform("Refreshing", refresh)}
            >Refresh access</button
          >
        {/if}
      </div>
      {#if token}<details>
          <summary>Granted permissions</summary>
          <p>Expires {new Date(token.expires_at).toLocaleString()}</p>
          {#each [...scopes] as scope}<p>{scope}</p>{/each}
        </details>{/if}
    </section>
  </div>
  {#if error}<p role="alert">{error}</p>{:else if pending || message}<p
      role="status"
    >
      {pending ? pending + "…" : message}
    </p>{/if}
  <details>
    <summary>App version <span>Build {build}</span></summary>
    <p>
      Version {import.meta.env.VITE_APP_VERSION} · {import.meta.env
        .VITE_APP_BUILD_MODE} · {import.meta.env.VITE_APP_GIT_BRANCH}
      {import.meta.env.VITE_APP_GIT_DIRTY === "true" ? "(modified)" : ""}
    </p>
    <p>
      {import.meta.env.VITE_APP_GIT_HASH} · {import.meta.env
        .VITE_APP_BUILD_TIME_ISO}
    </p>
  </details>
  <details>
    <summary>Local data</summary>
    <p>
      Clearing this browser’s cache forces a full download and replay of
      business history. This can take several minutes. Wait until pending work
      has finished.
    </p>
    <button
      class="action"
      disabled={!!pending}
      on:click={() => perform("Clearing cache", reset)}
      >Clear cache and reload</button
    >
  </details>
</div>

<style>
  .cards {
    display: grid;
    grid-template-columns: 2fr 3fr;
    gap: 1.6rem;
    margin: 1.8rem 0 2.6rem;
    align-items: start;
  }
  .person,
  .service,
  .buttons,
  .service span {
    display: flex;
    gap: 0.85rem;
    align-items: center;
  }
  .person {
    padding-bottom: 1.6rem;
    border-bottom: 1px solid var(--line);
    margin-bottom: 1.4rem;
  }
  .person span {
    background: #f9d6b2;
    flex: none;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 1.9rem;
  }
  p {
    overflow-wrap: anywhere;
    color: var(--muted);
    line-height: 1.55;
  }
  .person p {
    margin: 0.4rem 0 0;
  }
  .person div {
    min-width: 0;
  }
  .service {
    padding: 1.15rem 0;
    border-bottom: 1px solid var(--line);
    font-size: 1.06rem;
  }
  h2 {
    margin-bottom: 0.55rem;
  }
  .service span {
    margin-left: auto;
    gap: 0.4rem;
    color: #825019;
    font-size: 1rem;
  }
  .service span.granted {
    color: #236433;
  }
  .buttons {
    margin-top: 1.5rem;
    flex-wrap: wrap;
  }
  .work button:not(.action) {
    color: var(--accent);
    padding: 0;
    background: none;
    border: 0;
  }
  details {
    padding: 1.35rem 0;
    border-top: 1px solid var(--line);
  }
  section details {
    margin-top: 1rem;
    padding-bottom: 0;
  }
  summary {
    font-weight: 600;
    cursor: pointer;
  }
  summary span {
    margin-left: 1rem;
    font-weight: 400;
    color: var(--muted);
  }
  [role="alert"] {
    color: #982c15;
  }
  @media (max-width: 820px) {
    .cards {
      grid-template-columns: 1fr;
    }
    .service {
      gap: 0.45rem;
    }
    .service span {
      font-size: 0.9rem;
    }
  }
</style>
