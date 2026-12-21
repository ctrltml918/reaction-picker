<script lang="ts">
  import { isContextMenuOpen } from "../../components/menu";
  import { isModalOpen } from "../../components/dialog";
  import { store } from "../../core/store";
  import { resolveAssetUrl } from "../../core/tauri";
  import type { Preferences, Reaction } from "../../core/types";
  import { renderIcon } from "../../icons";
  import {
    clearPreviewHoverTimer,
    hidePreview,
    isPreviewKeyActive,
    setPreviewHoverTimer,
    showPreview,
  } from "./preview";
  import { clearMultiSelection, rangeMultiSelect, toggleMultiSelect } from "./selection";

  let {
    reaction,
    index,
    selected,
    multiSelected,
    multiIndex,
    stagger,
    preferences,
    highlightIndices,
    style,
    onPick,
    onToggleFavorite,
    onOpenContextMenu,
  }: {
    reaction: Reaction;
    index: number;
    selected: boolean;
    multiSelected: boolean;
    multiIndex: number;
    stagger: boolean;
    preferences: Preferences;
    highlightIndices: number[];
    style: string;
    onPick: (reaction: Reaction, el: HTMLElement, asFile: boolean) => void;
    onToggleFavorite: (reaction: Reaction) => void;
    onOpenContextMenu: (reaction: Reaction, x: number, y: number) => void;
  } = $props();

  let element: HTMLElement;
  let hovering = $state(false);
  let loadedSrc = $state("");
  const tileStyle = $derived(
    `${style ?? ""}${stagger ? `;--stagger-i:${Math.min(index, 15)}` : ""}`,
  );

  const dirText = $derived([reaction.root_name, reaction.rel_dir].filter(Boolean).join(" / "));
  const tooltip = $derived([
    dirText ? `${dirText} / ${reaction.file_name}` : reaction.file_name,
    ...(reaction.width > 1 && reaction.height > 1 ? [`${reaction.width}×${reaction.height}`] : []),
    ...(reaction.tags.length > 0 ? [reaction.tags.map((tag) => `#${tag}`).join(" ")] : []),
    ...(reaction.use_count > 0 ? [`${reaction.use_count} copies`] : []),
  ].join(" · "));
  const animateGif = $derived(reaction.is_gif && (selected || hovering));
  const imagePath = $derived(
    reaction.is_gif && (preferences.gif_playback === "always" ||
      (preferences.gif_playback === "hover" && animateGif))
      ? reaction.path
      : reaction.thumb_path ?? reaction.path,
  );
  const imageSrc = $derived(resolveAssetUrl(imagePath));
  const thumbSrc = $derived(resolveAssetUrl(reaction.thumb_path ?? reaction.path));
  const showAmbient = $derived(
    preferences.image_fit === "contain" && preferences.letterbox_mode === "ambient",
  );
  const labelSegments = $derived.by(() => {
    if (highlightIndices.length === 0) return [{ text: reaction.name, highlight: false }];
    const hits = new Set(highlightIndices);
    const segments: Array<{ text: string; highlight: boolean }> = [];
    let start = 0;
    for (let i = 1; i <= reaction.name.length; i++) {
      if (i === reaction.name.length || hits.has(i) !== hits.has(i - 1)) {
        segments.push({
          text: reaction.name.slice(start, i),
          highlight: hits.has(i - 1),
        });
        start = i;
      }
    }
    return segments;
  });

  function selectIndex(path: string): number {
    return store.get().shown.findIndex((item) => item.path === path);
  }

  function handleClick(event: MouseEvent) {
    hidePreview();
    const { sel, multiSel } = store.get();
    const idx = selectIndex(reaction.path);
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      if (idx >= 0) store.set({ sel: idx });
      toggleMultiSelect(reaction.path);
      return;
    }
    if (event.shiftKey && idx >= 0) {
      event.preventDefault();
      rangeMultiSelect(sel, idx);
      store.set({ sel: idx });
      return;
    }
    if (multiSel.length > 0) clearMultiSelection();
    if (idx >= 0) store.set({ sel: idx });
    onPick(reaction, element, preferences.default_click_action === "copy_file");
  }

  function handleContextMenu(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    hidePreview();
    const idx = selectIndex(reaction.path);
    if (idx >= 0 && idx !== store.get().sel) store.set({ sel: idx });
    onOpenContextMenu(reaction, event.clientX, event.clientY);
  }

  function handleMouseEnter() {
    hovering = true;
    const currentPreferences = store.get().preferences;
    if (!currentPreferences.hover_preview) return;
    clearPreviewHoverTimer();
    setPreviewHoverTimer(() => {
      if (store.get().view === "picker" && !isContextMenuOpen() && !isModalOpen()) {
        showPreview(reaction, element, false);
      }
    }, currentPreferences.hover_preview_delay_ms);
  }

  function handleMouseLeave() {
    hovering = false;
    if (!isPreviewKeyActive()) hidePreview();
  }

  function handleToggleSelection(event: MouseEvent) {
    event.stopPropagation();
    const idx = selectIndex(reaction.path);
    if (idx >= 0) store.set({ sel: idx });
    toggleMultiSelect(reaction.path);
  }

  function handleFavorite(event: MouseEvent) {
    event.stopPropagation();
    onToggleFavorite(reaction);
  }

  function handleLoad() {
    loadedSrc = imageSrc;
  }
</script>

<div
  bind:this={element}
  id="tile-{index}"
  class="tile"
  class:sel={selected}
  class:multi={multiSelected}
  class:stagger={stagger}
  role="option"
  aria-selected={selected || multiSelected}
  aria-label="{reaction.name}, {reaction.file_name}"
  tabindex={selected ? 0 : -1}
  data-path={reaction.path}
  title={tooltip}
  style={tileStyle}
  onclick={handleClick}
  onkeydown={(event) => {
    if (event.key === "Enter") event.preventDefault();
  }}
  oncontextmenu={handleContextMenu}
  onmouseenter={handleMouseEnter}
  onmouseleave={handleMouseLeave}
>
  <div class="tile-media" class:media-loaded={loadedSrc === imageSrc}>
    <img
      class="tile-ambient"
      alt=""
      decoding="async"
      loading="lazy"
      aria-hidden="true"
      hidden={!showAmbient}
      src={thumbSrc}
    />
    <div class="tile-scrim"></div>
    <img
      class="tile-img"
      class:loaded={loadedSrc === imageSrc}
      src={imageSrc}
      alt={reaction.name}
      loading="lazy"
      decoding="async"
      onload={handleLoad}
    />
    <div class="tile-badges">
      <span class="tile-badge gif" hidden={!preferences.show_badge_gif || !reaction.is_gif}>GIF</span>
      <span class="tile-badge uses" hidden={!preferences.show_badge_use_count || reaction.use_count < 10}>
        {reaction.use_count}×
      </span>
      <span
        class="tile-badge folder"
        hidden={!preferences.show_badge_folder || !(reaction.rel_dir || reaction.root_name)}
      >{reaction.rel_dir || reaction.root_name}</span>
    </div>
    <button
      type="button"
      class="tile-check"
      class:checked={selected || multiSelected}
      aria-label="Select reaction"
      aria-pressed={multiSelected}
      tabindex="-1"
      onclick={handleToggleSelection}
    >
      {#if multiSelected}
        <span class="tile-num">{multiIndex}</span>
      {:else}
        {@html renderIcon(selected ? "checkmarkCircle" : "circle", selected)}
      {/if}
    </button>
    <button
      type="button"
      class="tile-fav"
      class:on={reaction.favorite}
      aria-label={reaction.favorite ? "Remove from favorites" : "Add to favorites"}
      tabindex="-1"
      onclick={handleFavorite}
    >{@html renderIcon("star", reaction.favorite)}</button>
    <div class="tile-label-scrim"></div>
    <div class="tile-overlay">
      <div class="tile-label">
        {#each labelSegments as segment}
          {#if segment.highlight}<mark>{segment.text}</mark>{:else}{segment.text}{/if}
        {/each}
      </div>
      <div class="tile-tags" hidden={!preferences.show_badge_tags || reaction.tags.length === 0}>
        {#each reaction.tags.slice(0, 2) as tag}
          <span class="tile-tag-pill">#{tag}</span>
        {/each}
      </div>
    </div>
  </div>
</div>
