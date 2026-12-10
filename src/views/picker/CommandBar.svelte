<script lang="ts">
  import { onMount } from "svelte";
  import { openDropdown } from "../../components/dropdown";
  import { openShortcutsCheatSheet } from "../../components/dialog";
  import { store } from "../../core/store";
  import { api } from "../../core/tauri";
  import { applyAppearanceToDocument } from "../../core/theme";
  import type { Preferences } from "../../core/types";
  import { showToast } from "../../core/toast";
  import { renderIcon } from "../../icons";

  let {
    onSearchChange,
    onOpenSettings,
    onRefresh,
  }: {
    onSearchChange: () => void;
    onOpenSettings: () => void;
    onRefresh: () => Promise<void>;
  } = $props();

  let query = $state(store.get().query);
  let preferences = $state<Preferences>(store.get().preferences);

  const themeIcon = $derived(
    preferences.theme_mode === "light"
      ? "sun"
      : preferences.theme_mode === "dark"
        ? "moon"
        : "systemTheme",
  );
  const themeLabel = $derived(
    `Theme: ${preferences.theme_mode === "system" ? "System" : preferences.theme_mode === "dark" ? "Dark" : "Light"}`,
  );

  onMount(() =>
    store.subscribe((state, previous) => {
      if (state.query !== previous.query) query = state.query;
      if (state.preferences !== previous.preferences) preferences = state.preferences;
    }),
  );

  function handleInput() {
    store.set({ query });
    onSearchChange();
  }

  function clearSearch() {
    query = "";
    store.set({ query: "" });
    onSearchChange();
    document.getElementById("q")?.focus();
  }

  async function cycleTheme() {
    const order: Array<Preferences["theme_mode"]> = ["system", "dark", "light"];
    const next = order[(order.indexOf(store.get().preferences.theme_mode) + 1) % order.length];
    const nextPreferences = { ...store.get().preferences, theme_mode: next };
    store.set({ preferences: nextPreferences });
    applyAppearanceToDocument(nextPreferences, store.get().systemAppearance);
    try {
      await api.setTheme(next);
    } catch (error) {
      showToast(`Couldn't change theme: ${error}`, true);
    }
  }

  function togglePin() {
    store.set({
      preferences: {
        ...store.get().preferences,
        auto_pin_window: !store.get().preferences.auto_pin_window,
      },
    });
  }

  function openMoreMenu(event: MouseEvent) {
    event.stopPropagation();
    openDropdown(event.currentTarget as HTMLElement, [
      { type: "item", id: "refresh", label: "Refresh library", icon: "refresh" },
      { type: "item", id: "open-folder", label: "Open default folder", icon: "folderOpen" },
      { type: "item", id: "shortcuts", label: "Keyboard shortcuts", icon: "keyboard", shortcut: "?" },
      { type: "separator" },
      { type: "item", id: "settings", label: "Settings", icon: "settings", shortcut: "Ctrl+," },
      { type: "item", id: "quit", label: "Quit Reaction Picker", icon: "dismiss" },
    ], async (id) => {
      if (id === "refresh") {
        await onRefresh();
        showToast("Library refreshed");
      } else if (id === "open-folder") {
        const folders = store.get().folders;
        const path = folders.find((folder) => folder.is_default_import)?.path ?? folders[0]?.path;
        if (path) {
          try {
            await api.revealFolderInExplorer(path);
          } catch (error) {
            showToast(`Couldn't open folder: ${error}`, true);
          }
        }
      } else if (id === "shortcuts") {
        openShortcutsCheatSheet();
      } else if (id === "settings") {
        onOpenSettings();
      } else if (id === "quit") {
        await api.quitApp();
      }
    }, { align: "right", minWidth: 205 });
  }
</script>

<header class="command-row" data-tauri-drag-region>
  <div class="command-brand" data-tauri-drag-region>
    <img id="app-logo-img" class="app-glyph" alt="" width="20" height="20" />
    <span class="app-title">Reaction Picker</span>
  </div>
  <div class="search">
    <span class="search-icon">{@html renderIcon("search")}</span>
    <input
      id="q"
      bind:value={query}
      placeholder="Search reactions, folders, or #tag…"
      autocomplete="off"
      spellcheck="false"
      aria-label="Search reactions"
      oninput={handleInput}
    />
    <button
      id="clear-q"
      class="clear-btn"
      type="button"
      aria-label="Clear search"
      title="Clear search"
      hidden={query.length === 0}
      onclick={clearSearch}
    >{@html renderIcon("x")}</button>
  </div>
  <div class="command-actions">
    <button
      id="theme"
      class="icon-btn cmd-btn"
      type="button"
      aria-label={themeLabel}
      title="{themeLabel} (click to cycle)"
      onclick={cycleTheme}
    >{@html renderIcon(themeIcon)}</button>
    <button
      id="gear"
      class="icon-btn cmd-btn"
      type="button"
      aria-label="Open settings"
      title="Settings (Ctrl+,)"
      onclick={onOpenSettings}
    >{@html renderIcon("settings")}</button>
    <button
      id="pin-window"
      class="pin-window-btn"
      class:pinned={preferences.auto_pin_window}
      type="button"
      aria-label={preferences.auto_pin_window ? "Unpin window" : "Pin window (keep open after copy)"}
      title={preferences.auto_pin_window ? "Unpin window" : "Pin window (keep open after copy)"}
      onclick={togglePin}
      hidden
    >{@html renderIcon("pin", preferences.auto_pin_window)}</button>
    <button
      id="cmd-more"
      class="icon-btn cmd-btn"
      type="button"
      aria-label="More options"
      title="More options"
      aria-haspopup="menu"
      aria-expanded="false"
      onclick={openMoreMenu}
    >{@html renderIcon("more")}</button>
  </div>
</header>
