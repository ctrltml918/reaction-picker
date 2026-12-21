<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "./core/store";
  import { showToast } from "./core/toast";
  import { applyFilters, loadImages } from "./views/picker/picker";
  import CommandBar from "./views/picker/CommandBar.svelte";
  import PickerBrowser from "./views/picker/PickerBrowser.svelte";
  import PreviewOverlay from "./views/picker/PreviewOverlay.svelte";
  import { openSettings } from "./views/settings/settings";
  import SettingsView from "./views/settings/SettingsView.svelte";
  import ToastHost from "./components/ToastHost.svelte";
  import DropOverlay from "./components/DropOverlay.svelte";
  import DialogHost from "./components/DialogHost.svelte";
  import ContextMenuHost from "./components/ContextMenuHost.svelte";

  let view = $state(store.get().view);

  onMount(() =>
    store.subscribe((state, previous) => {
      if (state.view !== previous.view) view = state.view;
    }),
  );

  async function refreshReactions() {
    try {
      await loadImages(store.get().shown[store.get().sel]?.path, true);
    } catch (error) {
      showToast(`Failed to refresh library: ${error}`, true);
    }
  }
</script>

<a href="#main-view" class="skip-link">Skip to picker</a>
<div id="panel">
  <div id="main-view" hidden={view !== "picker"}>
    <CommandBar
      onSearchChange={applyFilters}
      onOpenSettings={() => openSettings()}
      onRefresh={refreshReactions}
    />

    <div id="onboarding" class="onboarding" hidden>
      <span class="onboarding-ic" data-icon="keyboard"></span>
      <span id="onboarding-text">Tip: Press Ctrl + Shift + Space anywhere to summon Reaction Picker.</span>
      <button id="onboarding-dismiss" type="button" aria-label="Dismiss tip">Got it</button>
    </div>
    <div id="search-meta" class="search-meta" hidden></div>

    <PickerBrowser />

    <footer id="status-bar" class="status-bar">
      <div class="status-left">
        <span id="status-summary">0 images · 0 folders</span>
        <span id="status-filter" class="status-pill" hidden></span>
      </div>
      <div class="status-right">
        <div id="status-selection" class="status-selection" hidden>
          <span id="status-sel-text">0 selected</span>
          <button id="status-copy" type="button" class="status-btn primary">Copy files</button>
          <button id="status-clear" type="button" class="status-btn">Clear</button>
        </div>
        <button id="status-shortcuts" type="button" class="status-hint-btn">
          <span id="status-hint">Enter to copy · ? shortcuts</span>
        </button>
        <span id="status-busy" class="status-busy" hidden aria-label="Copying"><span></span><span></span><span></span></span>
      </div>
    </footer>
  </div>

  <SettingsView />

  <DropOverlay />

  <PreviewOverlay />

  <DialogHost />

  <ContextMenuHost />
  <ToastHost />
</div>
