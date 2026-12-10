<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "../../core/store";
  import { renderIcon } from "../../icons";
  import { SETTINGS_CATEGORIES } from "./nav";

  let activeCategory = $state(store.get().settingsCategory);
  let searchActive = $state(store.get().settingsQuery.trim().length > 0);

  onMount(() =>
    store.subscribe((state, previous) => {
      if (state.settingsCategory !== previous.settingsCategory) {
        activeCategory = state.settingsCategory;
      }
      if (state.settingsQuery !== previous.settingsQuery) {
        searchActive = state.settingsQuery.trim().length > 0;
      }
    }),
  );

  function selectCategory(category: (typeof SETTINGS_CATEGORIES)[number]["id"]) {
    store.set({ settingsCategory: category, settingsQuery: "" });
  }
</script>

<div id="settings-nav" class="settings-nav" role="tablist" aria-label="Settings categories">
  {#each SETTINGS_CATEGORIES as category}
    {@const selected = !searchActive && activeCategory === category.id}
    <button
      type="button"
      class="settings-nav-item"
      class:active={selected}
      role="tab"
      aria-selected={selected}
      onclick={() => selectCategory(category.id)}
    >
      <span class="nav-ic">{@html renderIcon(category.icon, selected)}</span>
      <span>{category.label}</span>
    </button>
  {/each}
</div>
