<script lang="ts">
  import { onMount } from "svelte";
  import { openJsonImportModal } from "../../components/dialog";
  import { store } from "../../core/store";
  import { api } from "../../core/tauri";
  import { applyAppearanceToDocument } from "../../core/theme";
  import { showToast } from "../../core/toast";
  import { renderIcon } from "../../icons";
  import { loadImages } from "../picker/picker";
  import { closeSettings } from "./settings";
  import SettingsNav from "./SettingsNav.svelte";
  import SettingsContent from "./SettingsContent.svelte";

  let query = $state(store.get().settingsQuery);
  let visible = $state(store.get().view === "settings");

  onMount(() =>
    store.subscribe((state, previous) => {
      if (state.settingsQuery !== previous.settingsQuery) query = state.settingsQuery;
      if (state.view !== previous.view) visible = state.view === "settings";
    }),
  );

  function handleSearchInput() {
    store.set({ settingsQuery: query });
  }

  async function resetSettings() {
    const confirmed = await api.confirmDialog(
      "Reset all preferences to their default values? Your library folders, favorites, and tags will be kept.",
      "Reset settings",
    );
    if (!confirmed) return;
    try {
      const defaults = await api.resetAllSettings();
      store.set({ preferences: defaults });
      applyAppearanceToDocument(defaults, store.get().systemAppearance);
      await loadImages(undefined, true);
      showToast("Settings reset to defaults");
    } catch (error) {
      showToast(`Couldn't reset settings: ${error}`, true);
    }
  }

  async function exportSettings() {
    try {
      const json = await api.exportSettings();
      await navigator.clipboard?.writeText(json).catch(() => {});
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "reaction-picker-settings.json";
      link.click();
      URL.revokeObjectURL(url);
      showToast("Settings exported (also copied to clipboard)");
    } catch (error) {
      showToast(`Export failed: ${error}`, true);
    }
  }

  function importSettings() {
    openJsonImportModal({
      onImport: async (json) => {
        const imported = await api.importSettings(json);
        store.set({ preferences: imported });
        applyAppearanceToDocument(imported, store.get().systemAppearance);
        await loadImages(undefined, true);
        showToast("Settings imported");
      },
    });
  }
</script>

<section id="settings" hidden={!visible}>
  <div class="settings-header" data-tauri-drag-region>
    <button id="back" class="icon-btn" type="button" aria-label="Back to picker" title="Back to picker (Esc)" onclick={() => void closeSettings()}>
      {@html renderIcon("back")}
    </button>
    <h2 data-tauri-drag-region>Settings</h2>
    <div class="search settings-search-box">
      <span class="search-icon">{@html renderIcon("search")}</span>
      <input
        id="settings-search"
        bind:value={query}
        placeholder="Search settings…"
        autocomplete="off"
        spellcheck="false"
        aria-label="Search settings"
        oninput={handleSearchInput}
      />
    </div>
  </div>
  <div class="settings-layout">
    <SettingsNav />
    <SettingsContent />
  </div>
  <footer class="settings-footer">
    <button id="settings-reset" type="button" onclick={() => void resetSettings()}>
      <span>{@html renderIcon("reset")}</span><span>Reset to defaults</span>
    </button>
    <div class="settings-footer-right">
      <button id="settings-export" type="button" onclick={() => void exportSettings()}>
        <span>{@html renderIcon("exportIcon")}</span><span>Export JSON</span>
      </button>
      <button id="settings-import" type="button" onclick={importSettings}>
        <span>{@html renderIcon("importIcon")}</span><span>Import JSON</span>
      </button>
    </div>
  </footer>
</section>
