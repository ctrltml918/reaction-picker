<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { openShortcutsCheatSheet, openInputModal } from "../../components/dialog";
  import { store } from "../../core/store";
  import { api, isTauriRuntime } from "../../core/tauri";
  import {
    cancelHotkeyRecording,
    isHotkeyRecording,
    prettyCombo,
    startHotkeyRecording,
  } from "../../core/hotkey-recorder";
  import { formatBytes } from "../../core/preferences";
  import { showToast } from "../../core/toast";
  import type {
    CacheStats,
    LibraryFolderInfo,
    Preferences,
    SettingsCategory,
    UpdateStatus,
  } from "../../core/types";
  import {
    checkForUpdates,
    downloadAndInstallUpdate,
    restartToFinishUpdate,
  } from "../../core/updater";
  import { renderIcon } from "../../icons";
  import { loadImages } from "../picker/picker";
  import { notifyHotkeyChanged, updateSettingsPreferences } from "./settings";

  let { category, query }: { category: SettingsCategory; query: string } = $props();
  let preferences = $state(store.get().preferences);
  let folders = $state<LibraryFolderInfo[]>(store.get().folders);
  let autostart = $state(false);
  let hotkey = $state("");
  let recording = $state(false);
  let hotkeyMessage = $state("");
  let hotkeyMessageError = $state(false);
  let cacheStats = $state<CacheStats | null>(null);
  let appMeta = $state<{ name: string; version: string } | null>(null);
  let updateStatus = $state<UpdateStatus>(store.get().updateStatus);
  let loadedAutostart = false;
  let loadedFolders = false;
  let loadedHotkey = false;
  let loadedStats = false;
  let loadedMeta = false;

  const search = $derived(query.trim().toLowerCase());
  const show = (text: string) => !search || text.toLowerCase().includes(search);

  onMount(() => {
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.preferences !== previous.preferences) preferences = state.preferences;
      if (state.folders !== previous.folders) folders = state.folders;
      if (state.updateStatus !== previous.updateStatus) updateStatus = state.updateStatus;
    });
    return unsubscribe;
  });

  onDestroy(() => {
    if (category === "shortcuts" && isHotkeyRecording()) {
      void cancelHotkeyRecording();
    }
  });

  $effect(() => {
    const categoryNow = category;
    if (
      !loadedAutostart &&
      categoryNow === "general" &&
      show("Start with Windows autostart startup login boot")
    ) {
      loadedAutostart = true;
      void api.getAutostart().then(
        (value) => (autostart = value),
        (error) => showToast(`Couldn't read autostart setting: ${error}`, true),
      );
    }
    if (
      !loadedFolders &&
      categoryNow === "library" &&
      show("Reaction library folders supported formats add remove rename path")
    ) {
      loadedFolders = true;
      void refreshFolders();
    }
    if (
      !loadedHotkey &&
      categoryNow === "shortcuts" &&
      show("Global shortcut hotkey keybind cheat sheet navigation change record")
    ) {
      loadedHotkey = true;
      void api.getHotkey().then(
        (value) => (hotkey = prettyCombo(value)),
        (error) => {
          showToast(`Couldn't read global shortcut: ${error}`, true);
          hotkey = prettyCombo("ctrl+shift+space");
        },
      );
    }
    if (
      !loadedStats &&
      categoryNow === "advanced" &&
      show("Thumbnail cache maintenance reset window clear usage history config diagnostics")
    ) {
      loadedStats = true;
      void refreshStats();
    }
    if (
      !loadedMeta &&
      categoryNow === "about" &&
      show("App version GitHub license credits update check for updates download install retry")
    ) {
      loadedMeta = true;
      void api.getAppMeta().then(
        (value) => (appMeta = value),
        (error) => showToast(`Couldn't read app information: ${error}`, true),
      );
    }
  });

  async function refreshFolders() {
    try {
      folders = await api.getLibraryFolders();
      store.set({ folders });
    } catch (error) {
      showToast(`Couldn't load library folders: ${error}`, true);
    }
  }

  async function refreshLibrary() {
    try {
      await loadImages(undefined, true);
    } catch (error) {
      showToast(`Failed to reload reactions: ${error}`, true);
    }
  }

  async function refreshStats() {
    try {
      cacheStats = await api.getCacheStats();
    } catch (error) {
      showToast(`Couldn't load diagnostics: ${error}`, true);
    }
  }

  async function saveFolderUpdate(operation: () => Promise<LibraryFolderInfo[]>): Promise<boolean> {
    try {
      folders = await operation();
      store.set({ folders });
      await refreshLibrary();
      return true;
    } catch (error) {
      showToast(String(error), true);
      return false;
    }
  }

  async function toggleFolder(
    folder: LibraryFolderInfo,
    enabled: boolean,
    input: HTMLInputElement,
  ) {
    const saved = await saveFolderUpdate(() =>
      api.updateLibraryFolder(folder.path, folder.name, enabled),
    );
    if (!saved) input.checked = folder.enabled;
  }

  async function addFolder() {
    try {
      const path = await api.openFolderDialog(folders[0]?.path);
      if (!path) return;
      if (await saveFolderUpdate(() => api.addLibraryFolder(path))) {
        showToast("Library folder added");
      }
    } catch (error) {
      showToast(`Couldn't add library folder: ${error}`, true);
    }
  }

  function renameFolder(folder: LibraryFolderInfo) {
    openInputModal({
      title: "Folder display alias",
      desc: `Choose a display name for "${folder.path}" (leave blank to use folder name).`,
      initialValue: folder.name ?? "",
      placeholder: folder.display_name,
      onSubmit: async (value) => {
        folders = await api.updateLibraryFolder(
          folder.path,
          value.trim() || null,
          folder.enabled,
        );
        store.set({ folders });
        await refreshLibrary();
      },
    });
  }

  async function moveFolder(index: number, offset: -1 | 1) {
    const paths = folders.map((folder) => folder.path);
    [paths[index], paths[index + offset]] = [paths[index + offset], paths[index]];
    await saveFolderUpdate(() => api.reorderLibraryFolders(paths));
  }

  async function removeFolder(folder: LibraryFolderInfo) {
    if (await saveFolderUpdate(() => api.removeLibraryFolder(folder.path))) {
      showToast(`Removed ${folder.display_name}`);
    }
  }

  async function setDefaultFolder(folder: LibraryFolderInfo) {
    try {
      folders = await api.setDefaultImportFolder(folder.path);
      store.set({ folders });
      showToast(`Default import set to ${folder.display_name}`);
    } catch (error) {
      showToast(String(error), true);
    }
  }

  async function changeFormat(format: keyof Preferences["formats"], enabled: boolean): Promise<boolean> {
    const formats = { ...preferences.formats, [format]: enabled };
    if (!formats.png && !formats.jpg && !formats.webp && !formats.gif) {
      showToast("At least one format must stay enabled", true);
      return false;
    }
    try {
      await updateSettingsPreferences({ formats });
      await refreshLibrary();
      return true;
    } catch (error) {
      showToast(`Couldn't save supported formats: ${error}`, true);
      return false;
    }
  }

  async function setAutostart(enabled: boolean): Promise<boolean> {
    try {
      await api.setAutostart(enabled);
      autostart = enabled;
      showToast(enabled ? "Will launch quietly when you sign in." : "Won't start automatically.");
      return true;
    } catch (error) {
      showToast(`Couldn't change autostart: ${error}`, true);
      return false;
    }
  }

  async function beginRecording() {
    await startHotkeyRecording({
      onRecordingChange: (value) => (recording = value),
      onMessage: (message, isError = false) => {
        hotkeyMessage = message;
        hotkeyMessageError = isError;
      },
      onSaved: async () => {
        try {
          const value = await api.getHotkey();
          hotkey = prettyCombo(value);
        } catch (error) {
          showToast(`Shortcut saved, but couldn't reload it: ${error}`, true);
        }
        notifyHotkeyChanged();
      },
    });
  }

  async function toggleWidget(enabled: boolean) {
    try {
      await updateSettingsPreferences({ widget_enabled: enabled });
      if (enabled) await api.widgetCreate();
    } catch (error) {
      showToast(`Widget failed to ${enabled ? "start" : "update"}: ${error}`, true);
    }
  }

  async function showWidget() {
    try {
      await api.widgetCreate();
      await api.widgetShow();
    } catch (error) {
      showToast(`Couldn't show widget: ${error}`, true);
    }
  }

  async function hideWidget() {
    try {
      await api.widgetHide();
    } catch (error) {
      showToast(`Couldn't hide widget: ${error}`, true);
    }
  }

  async function autoTagAll() {
    try {
      const count = await api.autoTagAll();
      showToast(`Auto-tagged ${count} reactions`);
    } catch (error) {
      showToast(`Auto-tag all failed: ${error}`, true);
    }
  }

  async function runMaintenance(action: "rebuild" | "clear") {
    try {
      const removed =
        action === "rebuild"
          ? await api.rebuildThumbnails()
          : await api.clearThumbnails();
      await refreshStats();
      await refreshLibrary();
      showToast(
        action === "rebuild"
          ? `Rebuilding thumbnails (cleared ${removed})`
          : `Cleared ${removed} cached thumbnails`,
      );
    } catch (error) {
      showToast(`Thumbnail maintenance failed: ${error}`, true);
    }
  }

  async function clearUsageHistory() {
    try {
      await api.clearUsageHistory();
      await refreshLibrary();
      await refreshStats();
      showToast("Usage history cleared");
    } catch (error) {
      showToast(`Couldn't clear usage history: ${error}`, true);
    }
  }

  async function resetWindowSize() {
    try {
      await api.resetWindowSize();
      showToast("Window size reset to 720×560");
    } catch (error) {
      showToast(`Couldn't reset window size: ${error}`, true);
    }
  }

  async function openDirectory(kind: "cache" | "config") {
    try {
      if (kind === "cache") await api.openCacheDir();
      else await api.openConfigDir();
    } catch (error) {
      showToast(`Couldn't open ${kind} folder: ${error}`, true);
    }
  }

  async function openRepository() {
    const url = "https://github.com/ctrltml918/reaction-picker";
    if (isTauriRuntime()) {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      try {
        await openUrl(url);
      } catch (error) {
        showToast(`Couldn't open GitHub: ${error}`, true);
      }
    } else {
      window.open(url, "_blank", "noopener");
    }
  }
</script>

<div class="settings-group">
{#if category === "general" && show("Start with Windows autostart startup login boot")}
  <section class="settings-card" data-search-text="start with windows autostart startup login boot">
    <div class="settings-card-row">
      <span class="settings-card-icon">{@html renderIcon("desktop")}</span>
      <div class="settings-card-text">
        <h3>Start with Windows</h3>
        <p>Launch in the background when you sign in so the shortcut is always ready.</p>
      </div>
      <div class="settings-card-control">
        <label class="switch">
          <input type="checkbox" aria-label="Start with Windows" checked={autostart}
            onchange={(event) => { const input = event.currentTarget; void setAutostart(input.checked).then((saved) => { if (!saved) input.checked = autostart; }); }} />
          <span class="slider"></span>
        </label>
      </div>
    </div>
  </section>
{/if}

{#if category === "appearance" && show("Custom accent color picker")}
  <section class="settings-card" data-search-text="custom accent color picker">
    <div class="settings-card-row">
      <span class="settings-card-icon">{@html renderIcon("color")}</span>
      <div class="settings-card-text">
        <h3>Custom accent color</h3>
        <p>Pick a custom tint when Accent color source is set to Custom.</p>
      </div>
      <div class="settings-card-control">
        <input class="accent-color-input" type="color" aria-label="Custom accent color"
          value={preferences.custom_accent} disabled={preferences.accent_mode !== "custom"}
          onchange={(event) => void updateSettingsPreferences({ custom_accent: event.currentTarget.value }).catch((error) => showToast(`Couldn't save accent color: ${error}`, true))} />
      </div>
    </div>
  </section>
{/if}

{#if category === "library"}
  {#if show("Reaction library folders supported formats add remove rename path")}
    <section class="settings-card stacked" data-search-text="reaction library folders scan multiple folders aliases default import paths images">
      <div class="settings-card-row">
        <span class="settings-card-icon">{@html renderIcon("folder")}</span>
        <div class="settings-card-text">
          <h3>Reaction library folders</h3>
          <p>Scan multiple folders and organize them with display aliases.</p>
        </div>
        <div class="settings-card-control">
          <button type="button" class="primary-btn" onclick={() => void addFolder()}>
            {@html renderIcon("folderAdd")}<span>Add folder…</span>
          </button>
        </div>
      </div>
      <div class="settings-card-footer library-footer-wrap">
        <div class="library-roots-list">
          {#each folders as folder, index (folder.path)}
            <div class="library-root-item" class:disabled={!folder.enabled}>
              <div class="library-root-top">
                <label class="switch">
                  <input type="checkbox" aria-label={`Enable ${folder.display_name}`} checked={folder.enabled}
                    onchange={(event) => void toggleFolder(folder, event.currentTarget.checked, event.currentTarget)} />
                  <span class="slider"></span>
                </label>
                <div class="library-root-meta">
                  <div class="library-root-title-row">
                    <strong>{folder.display_name}</strong>
                    <span class="count-pill" class:warn={!folder.exists}>
                      {folder.exists ? `${folder.image_count} ${folder.image_count === 1 ? "image" : "images"}` : "Folder not found"}
                    </span>
                    {#if folder.is_default_import}<span class="count-pill accent">Default import</span>{/if}
                  </div>
                  <div class="library-root-path">{folder.path}</div>
                </div>
                <div class="library-root-actions">
                  <button type="button" class="icon-btn dense" aria-label={folder.is_default_import ? "Default import folder" : "Set as default import folder"}
                    title={folder.is_default_import ? "Default import folder" : "Set as default import folder"}
                    disabled={!folder.enabled || folder.is_default_import} onclick={() => void setDefaultFolder(folder)}>{@html renderIcon("pin", folder.is_default_import)}</button>
                  <button type="button" class="icon-btn dense" aria-label="Rename alias" title="Rename alias" onclick={() => renameFolder(folder)}>{@html renderIcon("edit")}</button>
                  <button type="button" class="icon-btn dense" aria-label="Move up (higher priority)" title="Move up (higher priority)" disabled={index === 0} onclick={() => void moveFolder(index, -1)}>{@html renderIcon("arrowUp")}</button>
                  <button type="button" class="icon-btn dense" aria-label="Move down" title="Move down" disabled={index === folders.length - 1} onclick={() => void moveFolder(index, 1)}>{@html renderIcon("arrowDown")}</button>
                  <button type="button" class="icon-btn dense" aria-label="Reveal in Explorer" title="Reveal in Explorer" onclick={() => api.revealFolderInExplorer(folder.path).catch((error) => showToast(`Couldn't open folder: ${error}`, true))}>{@html renderIcon("folderOpen")}</button>
                  <button type="button" class="icon-btn dense" aria-label="Remove folder from library" title="Remove folder from library" disabled={folders.length <= 1} onclick={() => void removeFolder(folder)}>{@html renderIcon("trash")}</button>
                </div>
              </div>
              {#if folder.overlap_warning}
                <div class="library-overlap-warn">
                  {@html renderIcon("warning")}<span>{folder.overlap_warning}</span>
                </div>
              {/if}
            </div>
          {/each}
        </div>
        <p class="library-note">Subfolders are always scanned recursively. If folders overlap, the first folder in list order takes precedence. Dropped or pasted images go to the active filtered folder, or the default import folder.</p>
      </div>
    </section>
  {/if}
  {#if show("Supported image formats png jpg jpeg webp gif extensions")}
    <section class="settings-card stacked" data-search-text="supported image formats png jpg jpeg webp gif extensions">
      <div class="settings-card-row">
        <span class="settings-card-icon">{@html renderIcon("image")}</span>
        <div class="settings-card-text">
          <h3>Supported image formats</h3>
          <p>Choose which file extensions appear in your reaction grid.</p>
        </div>
      </div>
      <div class="settings-card-footer formats-row">
        {#each [{ key: "png", label: "PNG" }, { key: "jpg", label: "JPG / JPEG" }, { key: "webp", label: "WebP" }, { key: "gif", label: "GIF" }] as format (format.key)}
          <label class="format-chip">
            <input type="checkbox" checked={preferences.formats[format.key as keyof Preferences["formats"]]}
              onchange={(event) => { const input = event.currentTarget; const key = format.key as keyof Preferences["formats"]; void changeFormat(key, input.checked).then((saved) => { if (!saved) input.checked = preferences.formats[key]; }); }} />
            <span>{format.label}</span>
          </label>
        {/each}
      </div>
    </section>
  {/if}
{/if}

{#if category === "shortcuts"}
  {#if show("Global shortcut hotkey keybind change record")}
    <section class="settings-card" data-search-text="global shortcut hotkey keybind summon">
      <div class="settings-card-row">
        <span class="settings-card-icon">{@html renderIcon("keyboard")}</span>
        <div class="settings-card-text">
          <h3>Global shortcut</h3>
          <p>The key combination that opens or hides the picker from anywhere (must include Ctrl, Alt, Shift, or Win).</p>
        </div>
        <div class="settings-card-control hotkey-control-row">
          <input class="fluent-input hotkey-display" readonly aria-label="Global shortcut" value={recording ? "Press keys…" : hotkey} />
          <button type="button" class:recording class="btn" onclick={() => void beginRecording()}>{recording ? "Press keys… (Esc)" : "Change…"}</button>
        </div>
      </div>
      {#if hotkeyMessage}<div class="settings-card-footer msg" class:err={hotkeyMessageError} role="status">{hotkeyMessage}</div>{/if}
    </section>
  {/if}
  {#if show("Keyboard cheat sheet shortcuts help navigation selection clipboard keys")}
    <section class="settings-card" data-search-text="keyboard cheat sheet shortcuts help navigation selection clipboard keys">
      <div class="settings-card-row">
        <span class="settings-card-icon">{@html renderIcon("question")}</span>
        <div class="settings-card-text">
          <h3>Keyboard cheat sheet</h3>
          <p>View all navigation, selection, and clipboard shortcuts inside the picker.</p>
        </div>
        <div class="settings-card-control">
          <button type="button" class="btn" onclick={openShortcutsCheatSheet}>{@html renderIcon("question")}<span>View shortcuts</span></button>
        </div>
      </div>
    </section>
  {/if}
{/if}

{#if category === "widget" && show("Floating widget enable floating overlay")}
  <section class="settings-card" data-search-text="floating widget enable floating overlay">
    <div class="settings-card-row">
      <span class="settings-card-icon">{@html renderIcon("desktop")}</span>
      <div class="settings-card-text">
        <h3>Floating widget</h3>
        <p>A small always-on-top button pinned to a screen edge. Click it to open a compact picker with your recent and favorite reactions.</p>
      </div>
      <div class="settings-card-control">
        <label class="switch">
          <input type="checkbox" aria-label="Enable floating widget" checked={preferences.widget_enabled}
            onchange={(event) => void toggleWidget(event.currentTarget.checked)} />
          <span class="slider"></span>
        </label>
      </div>
    </div>
    <div class="settings-card-footer">When enabled, the widget appears on screen and stays available even when the main window is hidden.</div>
  </section>
{/if}

{#if category === "widget" && show("Widget controls show hide immediately")}
  <section class="settings-card stacked" data-search-text="widget controls show hide immediately">
    <div class="settings-card-row">
      <span class="settings-card-icon">{@html renderIcon("play")}</span>
      <div class="settings-card-text">
        <h3>Widget controls</h3>
        <p>Show or hide the floating widget button immediately.</p>
      </div>
    </div>
    <div class="settings-card-footer btn-row">
      <button type="button" class="primary-btn" onclick={() => void showWidget()}>Show widget now</button>
      <button type="button" class="btn" onclick={() => void hideWidget()}>Hide widget</button>
    </div>
  </section>
{/if}

{#if category === "autotag" && show("Auto-tag actions tag all untagged reactions")}
  <section class="settings-card stacked" data-search-text="auto-tag actions tag all untagged reactions">
    <div class="settings-card-row">
      <span class="settings-card-icon">{@html renderIcon("play")}</span>
      <div class="settings-card-text">
        <h3>Auto-tag actions</h3>
        <p>Run auto-tagging across your entire library for untagged reactions.</p>
      </div>
    </div>
    <div class="settings-card-footer">
      <button type="button" class="primary-btn" onclick={() => void autoTagAll()}>Tag all untagged reactions</button>
    </div>
  </section>
{/if}

{#if category === "advanced"}
  {#if show("Thumbnail cache rebuild clear webp")}
    <section class="settings-card stacked" data-search-text="thumbnail cache rebuild clear webp">
      <div class="settings-card-row">
        <span class="settings-card-icon">{@html renderIcon("image")}</span>
        <div class="settings-card-text">
          <h3>Thumbnail cache</h3>
          <p>First-frame and downscaled WebP thumbnails keep large libraries scrolling smoothly.</p>
        </div>
        {#if cacheStats}<span class="count-pill">{cacheStats.thumb_count} thumbs · {formatBytes(cacheStats.thumb_bytes)}</span>{/if}
      </div>
      <div class="settings-card-footer btn-row">
        <button type="button" class="btn" onclick={() => void runMaintenance("rebuild")}>{@html renderIcon("refresh")}<span>Rebuild thumbnails</span></button>
        <button type="button" class="btn" onclick={() => void runMaintenance("clear")}>{@html renderIcon("broom")}<span>Clear cache</span></button>
        <button type="button" class="btn" onclick={() => void openDirectory("cache")}>{@html renderIcon("folderOpen")}<span>Open cache folder</span></button>
      </div>
    </section>
  {/if}
  {#if show("Maintenance folders usage history reset window size config directory")}
    <section class="settings-card stacked" data-search-text="maintenance folders usage history reset window size config directory">
      <div class="settings-card-row">
        <span class="settings-card-icon">{@html renderIcon("wrench")}</span>
        <div class="settings-card-text">
          <h3>Maintenance &amp; folders</h3>
          <p>Reset window dimensions, clear recency counters, or open configuration files.</p>
        </div>
      </div>
      <div class="settings-card-footer btn-row">
        <button type="button" class="btn" onclick={() => void clearUsageHistory()}>Clear usage history</button>
        <button type="button" class="btn" onclick={() => void resetWindowSize()}>Reset window size</button>
        <button type="button" class="btn" onclick={() => void openDirectory("config")}>{@html renderIcon("folderOpen")}<span>Open config folder</span></button>
      </div>
    </section>
  {/if}
  {#if show("Diagnostics scan time stats version indexed images enabled folders last scan")}
    <section class="settings-card stacked" data-search-text="diagnostics scan time stats version indexed images enabled folders last scan">
      <div class="settings-card-row">
        <span class="settings-card-icon">{@html renderIcon("info")}</span>
        <div class="settings-card-text">
          <h3>Diagnostics</h3>
          <p>Current runtime metrics and scan timings.</p>
        </div>
      </div>
      {#if cacheStats}
        <div class="settings-card-footer diag-grid">
          <div class="diag-row"><span>App version</span><strong>v{cacheStats.version}</strong></div>
          <div class="diag-row"><span>Indexed images</span><strong>{cacheStats.image_count}</strong></div>
          <div class="diag-row"><span>Enabled folders</span><strong>{cacheStats.folder_count}</strong></div>
          <div class="diag-row"><span>Last scan duration</span><strong>{cacheStats.last_scan_ms} ms</strong></div>
          <div class="diag-row"><span>Thumbnail cache</span><strong>{cacheStats.thumb_count} files ({formatBytes(cacheStats.thumb_bytes)})</strong></div>
          <div class="diag-row"><span>Usage entries</span><strong>{cacheStats.usage_count}</strong></div>
        </div>
      {/if}
    </section>
  {/if}
{/if}

{#if category === "about"}
  {#if show("App version GitHub license credits")}
    <section class="settings-card" data-search-text="about version github license credits">
      <div class="settings-card-row">
        <span class="settings-card-icon">{@html renderIcon("info")}</span>
        <div class="settings-card-text">
          <h3>{appMeta ? `${appMeta.name} v${appMeta.version}` : "Reaction Picker"}</h3>
          <p>Instant Fluent reaction image launcher for Windows, built with Tauri, Svelte, TypeScript, and Rust.</p>
        </div>
        <div class="settings-card-control">
          <button type="button" class="btn" onclick={() => void openRepository()}>{@html renderIcon("externalLink")}<span>GitHub</span></button>
        </div>
      </div>
    </section>
  {/if}
  {#if show("App updates update download install check for updates version retry up to date")}
    <section class="settings-card" data-search-text="app updates update download install check for updates version retry">
      <div class="settings-card-row">
        <span class="settings-card-icon">{@html renderIcon("update")}</span>
        <div class="settings-card-text">
          <h3>App updates</h3>
          <p>
            {#if updateStatus.state === "idle"}Hosted on GitHub Releases (signed updater manifest).
            {:else if updateStatus.state === "checking"}Checking for updates…
            {:else if updateStatus.state === "up-to-date"}You're up to date{appMeta ? ` on v${appMeta.version}` : ""}.
            {:else if updateStatus.state === "available"}Version {updateStatus.version} is available!
            {:else if updateStatus.state === "downloading"}Downloading v{updateStatus.version}… {updateStatus.progress}%
            {:else if updateStatus.state === "ready"}Update v{updateStatus.version} is ready to install.
            {:else}Update check failed: {updateStatus.message}
            {/if}
          </p>
        </div>
        <div class="settings-card-control">
          {#if updateStatus.state === "idle" || updateStatus.state === "up-to-date" || updateStatus.state === "error"}
            <button type="button" class="btn" class:primary-btn={updateStatus.state === "idle" || updateStatus.state === "error"} onclick={() => void checkForUpdates(true)}>
              {@html renderIcon(updateStatus.state === "idle" ? "update" : "refresh")}<span>{updateStatus.state === "idle" ? "Check for updates" : updateStatus.state === "error" ? "Retry" : "Check again"}</span>
            </button>
          {:else if updateStatus.state === "available"}
            <button type="button" class="primary-btn" onclick={() => void downloadAndInstallUpdate()}>{@html renderIcon("update")}<span>Download &amp; install</span></button>
          {:else if updateStatus.state === "downloading"}
            <div class="update-progress"><div class="update-progress-fill" style={`width: ${updateStatus.progress}%`}></div></div>
          {:else if updateStatus.state === "ready"}
            <button type="button" class="primary-btn" onclick={() => void restartToFinishUpdate()}>{@html renderIcon("refresh")}<span>Restart to finish</span></button>
          {/if}
        </div>
      </div>
    </section>
  {/if}
{/if}
</div>
