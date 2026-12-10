<script lang="ts">
  import { onMount } from "svelte";
  import { api, resolveAssetUrl } from "../../core/tauri";
  import type { Reaction } from "../../core/types";
  import { renderIcon } from "../../icons";
  import { showToast } from "../../core/toast";
  import ToastHost from "../../components/ToastHost.svelte";

  const maxItems = 6;
  let isPanelOpen = $state(false);
  let reactions = $state<Reaction[]>([]);
  let panelEl: HTMLDivElement;
  let buttonEl: HTMLButtonElement;

  async function loadReactions() {
    try {
      const all = await api.listReactions();
      reactions = [...all]
        .sort((a, b) => {
          if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
          return (b.last_used ?? 0) - (a.last_used ?? 0);
        })
        .slice(0, maxItems);
    } catch (error) {
      showToast(`Failed to load widget reactions: ${error}`, true);
    }
  }

  async function copyReaction(reaction: Reaction) {
    try {
      await api.copyImage(reaction.path);
      showToast(`Copied "${reaction.name}"`);
      closePanel();
    } catch (error) {
      showToast(`Copy failed: ${error}`, true);
    }
  }

  async function toggleFavorite(reaction: Reaction) {
    try {
      await api.toggleFavorite(reaction.path);
      await loadReactions();
    } catch (error) {
      showToast(`Couldn't update favorite: ${error}`, true);
    }
  }

  function openPanel() {
    if (isPanelOpen) return;
    isPanelOpen = true;
    void loadReactions();
  }

  function closePanel() {
    isPanelOpen = false;
  }

  function togglePanel() {
    if (isPanelOpen) closePanel();
    else openPanel();
  }

  function handleWindowMouseDown(event: MouseEvent) {
    const target = event.target;
    if (
      isPanelOpen &&
      target instanceof Node &&
      !panelEl.contains(target) &&
      !buttonEl.contains(target)
    ) {
      closePanel();
    }
  }

  function handleWindowKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") closePanel();
  }

  onMount(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    const registerEvents = async () => {
      const listeners = await Promise.all([
        api.listenEvent("reactions-updated", () => {
          if (isPanelOpen) void loadReactions();
        }),
        api.listenEvent("widget-show", openPanel),
        api.listenEvent("widget-hide", closePanel),
        api.listenEvent("widget-toggle", togglePanel),
      ]);
      if (disposed) listeners.forEach((unlisten) => unlisten());
      else unlisteners.push(...listeners);
    };

    void registerEvents().catch((error) => {
      showToast(`Failed to initialize widget events: ${error}`, true);
    });

    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  });
</script>

<svelte:window onmousedown={handleWindowMouseDown} onkeydown={handleWindowKeyDown} />

<div id="widget-root">
  <button
    bind:this={buttonEl}
    id="widget-btn"
    class="widget-btn"
    type="button"
    aria-label="Open Reaction Picker"
    aria-expanded={isPanelOpen}
    onclick={(event) => {
      event.stopPropagation();
      togglePanel();
    }}
  >
    {@html renderIcon("image")}
  </button>
  <div bind:this={panelEl} id="widget-panel" class="widget-panel" hidden={!isPanelOpen}>
    <div class="widget-header">
      <span class="widget-title">Reactions</span>
      <button id="widget-close" type="button" aria-label="Close" onclick={closePanel}>
        {@html renderIcon("dismiss")}
      </button>
    </div>
    <ToastHost />
    <div id="widget-grid" role="listbox" aria-label="Recent reactions" hidden={reactions.length === 0}>
      {#each reactions as reaction (reaction.path)}
        <div
          class="widget-tile"
          role="option"
          aria-label={reaction.name}
          aria-selected="false"
          tabindex="0"
          onclick={() => void copyReaction(reaction)}
          onkeydown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              void copyReaction(reaction);
            }
          }}
        >
          <div class="widget-tile-media">
            <img
              class="widget-tile-img"
              alt={reaction.name}
              loading="lazy"
              decoding="async"
              src={resolveAssetUrl(reaction.thumb_path ?? reaction.path)}
            />
            <span class="widget-badge gif" hidden={!reaction.is_gif}>GIF</span>
            <button
              class="widget-fav"
              type="button"
              tabindex="-1"
              aria-label={reaction.favorite ? "Remove from favorites" : "Add to favorites"}
              onclick={(event) => {
                event.stopPropagation();
                void toggleFavorite(reaction);
              }}
            >
              {@html renderIcon("star", reaction.favorite)}
            </button>
          </div>
          <div class="widget-tile-label">{reaction.name}</div>
        </div>
      {/each}
    </div>
    <div id="widget-empty" class="widget-empty" hidden={reactions.length > 0}>
      {@html renderIcon("folder")}
      <p>No reactions yet</p>
    </div>
  </div>
</div>
