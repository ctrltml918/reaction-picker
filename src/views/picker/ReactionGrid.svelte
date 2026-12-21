<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "../../core/store";
  import type { Preferences, Reaction } from "../../core/types";
  import { computeJustifiedRows } from "../../layout/justified";
  import { computeMosaicLayout } from "../../layout/mosaic";
  import { openCardContextMenu, pick, toggleFavorite } from "./picker";
  import ReactionTile from "./ReactionTile.svelte";

  const INITIAL_CHUNK = 120;
  const CHUNK_STEP = 80;
  let grid: HTMLDivElement;
  let sentinel = $state<HTMLDivElement>();
  let shown = $state<Reaction[]>(store.get().shown);
  let selectedIndex = $state(store.get().sel);
  let multiSelection = $state<string[]>(store.get().multiSel);
  let preferences = $state<Preferences>(store.get().preferences);
  let highlights = $state<Map<string, number[]>>(store.get().matchHighlights);
  let renderedCount = $state(INITIAL_CHUNK);
  let containerWidth = $state(0);
  let introActive = $state(true);

  const rendered = $derived(shown.slice(0, Math.min(shown.length, renderedCount)));
  const gridStyle = $derived.by(() => {
    const gap = preferences.grid_gap;
    const tileSize = preferences.tile_size;
    if (preferences.grid_layout === "justified") return `gap:${gap}px`;
    if (preferences.grid_layout === "mosaic") {
      const cols = Math.max(2, Math.floor((Math.max(240, containerWidth - 16) + gap) / (tileSize + gap)));
      return `grid-template-columns:repeat(${cols},minmax(0,1fr));grid-auto-rows:${tileSize}px;gap:${gap}px`;
    }
    return `grid-template-columns:repeat(auto-fill,minmax(${tileSize}px,1fr));grid-auto-rows:${Math.round(tileSize * 0.96)}px;gap:${gap}px`;
  });

  const tileStyles = $derived.by(() => {
    const tileStyle = new Array<string>(rendered.length).fill("");
    if (preferences.grid_layout === "mosaic") {
      const gap = preferences.grid_gap;
      const size = preferences.tile_size;
      const cols = Math.max(2, Math.floor((Math.max(240, containerWidth - 16) + gap) / (size + gap)));
      const { placements } = computeMosaicLayout(rendered, cols, preferences.featured_favorites);
      for (const placement of placements) {
        tileStyle[placement.index] =
          `grid-column:${placement.col}/span ${placement.colSpan};grid-row:${placement.row}/span ${placement.rowSpan}`;
      }
    } else if (preferences.grid_layout === "justified") {
      const rows = computeJustifiedRows(
        rendered,
        Math.max(240, containerWidth - 16),
        preferences.tile_size + 18,
        preferences.grid_gap,
      );
      for (const row of rows) {
        for (const box of row.items) {
          tileStyle[box.index] = `width:${box.width}px;height:${box.height}px`;
        }
      }
    }
    return tileStyle;
  });

  let sentinelObserver: IntersectionObserver | undefined;

  onMount(() => {
    const introTimer = setTimeout(() => {
      introActive = false;
    }, 700);
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.shown !== previous.shown) {
        shown = state.shown;
        renderedCount = Math.max(INITIAL_CHUNK, state.sel + 20);
      }
      if (state.sel !== previous.sel) {
        selectedIndex = state.sel;
        renderedCount = Math.max(renderedCount, state.sel + 20);
      }
      if (state.multiSel !== previous.multiSel) multiSelection = state.multiSel;
      if (state.preferences !== previous.preferences) preferences = state.preferences;
      if (state.matchHighlights !== previous.matchHighlights) highlights = state.matchHighlights;
    });

    if (typeof IntersectionObserver !== "undefined") {
      sentinelObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            renderedCount = Math.min(shown.length, renderedCount + CHUNK_STEP);
          }
        },
        { root: grid, rootMargin: "240px" },
      );
    }

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        containerWidth = grid.clientWidth;
      });
      resizeObserver.observe(grid);
    }
    containerWidth = grid.clientWidth;

    return () => {
      clearTimeout(introTimer);
      unsubscribe();
      sentinelObserver?.disconnect();
      resizeObserver?.disconnect();
    };
  });

  $effect(() => {
    if (sentinel && rendered.length < shown.length) sentinelObserver?.observe(sentinel);
    else if (sentinel) sentinelObserver?.unobserve(sentinel);
  });

  $effect(() => {
    const selected = shown[selectedIndex];
    if (!selected || typeof requestAnimationFrame === "undefined") return;
    requestAnimationFrame(() => {
      const tile = Array.from(grid.children).find(
        (child) => (child as HTMLElement).dataset.path === selected.path,
      ) as HTMLElement | undefined;
      tile?.scrollIntoView({ block: "nearest" });
    });
  });
</script>

<div
  bind:this={grid}
  id="grid"
  role="listbox"
  aria-label="Reaction images"
  aria-multiselectable="true"
  aria-activedescendant={shown[selectedIndex] ? `tile-${selectedIndex}` : undefined}
  tabindex="-1"
  data-layout={preferences.grid_layout}
  data-fit={preferences.image_fit}
  data-letterbox={preferences.letterbox_mode}
  data-labels={preferences.card_labels}
  style={gridStyle}
>
  {#each rendered as reaction, index (reaction.path)}
    <ReactionTile
      {reaction}
      {index}
      selected={index === selectedIndex}
      multiSelected={multiSelection.includes(reaction.path)}
      multiIndex={multiSelection.indexOf(reaction.path) + 1}
      stagger={introActive && index < 16}
      {preferences}
      highlightIndices={highlights.get(reaction.path) ?? []}
      style={tileStyles[index]}
      onPick={(item, element, asFile) => pick(item, element, asFile)}
      onToggleFavorite={(item) => toggleFavorite(item)}
      onOpenContextMenu={(item, x, y) => openCardContextMenu(item, x, y)}
    />
  {/each}
  {#if rendered.length < shown.length}
    <div bind:this={sentinel} class="grid-sentinel" aria-hidden="true"></div>
  {/if}
</div>
