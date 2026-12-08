import { store } from "../../core/store";
import { resolveAssetUrl } from "../../core/tauri";
import { Reaction } from "../../core/types";
import { computeJustifiedRows } from "../../layout/justified";
import { computeMosaicLayout } from "../../layout/mosaic";
import { CardCallbacks, createCard, updateCard } from "./card";

const INITIAL_CHUNK = 120;
const CHUNK_STEP = 80;

const cardCache = new Map<string, HTMLElement>();
let renderedCount = 0;
let sentinelEl: HTMLElement | null = null;
let sentinelObserver: IntersectionObserver | null = null;
let resizeObserver: ResizeObserver | null = null;
let currentCallbacks: CardCallbacks | null = null;

function getGridEl(): HTMLElement {
  return document.getElementById("grid")!;
}

function getLiveEl(): HTMLElement | null {
  return document.getElementById("grid-live");
}

export function getCardElement(path: string): HTMLElement | undefined {
  return cardCache.get(path);
}

export function pruneCardCache(validPaths: Set<string>) {
  for (const key of cardCache.keys()) {
    if (!validPaths.has(key)) cardCache.delete(key);
  }
}

export function announceLive(text: string) {
  const live = getLiveEl();
  if (live) live.textContent = text;
}

function clearTileLayoutStyles(el: HTMLElement) {
  el.style.gridColumn = "";
  el.style.gridRow = "";
  el.style.width = "";
  el.style.height = "";
}

function applyLayoutGeometry(items: Reaction[], count: number) {
  const grid = getGridEl();
  const { preferences } = store.get();
  const gap = preferences.grid_gap;
  const tileSize = preferences.tile_size;

  grid.dataset.layout = preferences.grid_layout;
  grid.dataset.fit = preferences.image_fit;
  grid.dataset.letterbox = preferences.letterbox_mode;
  grid.dataset.labels = preferences.card_labels;

  const containerW = Math.max(240, grid.clientWidth - 16);
  const slice = items.slice(0, count);

  if (preferences.grid_layout === "mosaic") {
    const cols = Math.max(2, Math.floor((containerW + gap) / (tileSize + gap)));
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    grid.style.gridAutoRows = `${tileSize}px`;
    grid.style.gap = `${gap}px`;

    const { placements } = computeMosaicLayout(
      slice,
      cols,
      preferences.featured_favorites
    );
    for (let i = 0; i < placements.length; i++) {
      const el = cardCache.get(slice[i].path);
      if (!el) continue;
      const p = placements[i];
      el.style.width = "";
      el.style.height = "";
      el.style.gridColumn = `${p.col} / span ${p.colSpan}`;
      el.style.gridRow = `${p.row} / span ${p.rowSpan}`;
    }
  } else if (preferences.grid_layout === "justified") {
    grid.style.gridTemplateColumns = "";
    grid.style.gridAutoRows = "";
    grid.style.gap = `${gap}px`;

    const rows = computeJustifiedRows(slice, containerW, tileSize + 18, gap);
    for (const row of rows) {
      for (const box of row.items) {
        const el = cardCache.get(slice[box.index].path);
        if (!el) continue;
        clearTileLayoutStyles(el);
        el.style.width = `${box.width}px`;
        el.style.height = `${box.height}px`;
      }
    }
  } else {
    // Uniform grid
    grid.style.gridTemplateColumns = `repeat(auto-fill, minmax(${tileSize}px, 1fr))`;
    grid.style.gridAutoRows = `${Math.round(tileSize * 0.96)}px`;
    grid.style.gap = `${gap}px`;
    for (let i = 0; i < slice.length; i++) {
      const el = cardCache.get(slice[i].path);
      if (el) clearTileLayoutStyles(el);
    }
  }
}

function ensureSentinel(): HTMLElement {
  if (!sentinelEl) {
    sentinelEl = document.createElement("div");
    sentinelEl.className = "grid-sentinel";
    sentinelEl.setAttribute("aria-hidden", "true");
  }
  return sentinelEl;
}

function mountNodes(upTo: number) {
  const grid = getGridEl();
  const { shown, sel, multiSel, preferences, matchHighlights } = store.get();
  if (!currentCallbacks) return;

  const limit = Math.min(shown.length, upTo);
  renderedCount = limit;
  const multiSet = new Set(multiSel);

  const nodes: HTMLElement[] = [];
  for (let i = 0; i < limit; i++) {
    const r = shown[i];
    let el = cardCache.get(r.path);
    if (!el) {
      el = createCard();
      cardCache.set(r.path, el);
    }
    updateCard(
      el,
      r,
      i,
      i === sel,
      multiSet.has(r.path),
      preferences,
      matchHighlights.get(r.path) ?? [],
      currentCallbacks
    );
    nodes.push(el);
  }

  if (limit < shown.length) {
    nodes.push(ensureSentinel());
  }

  const sameSequence =
    grid.children.length === nodes.length &&
    nodes.every((node, idx) => grid.children[idx] === node);

  if (!sameSequence) {
    grid.replaceChildren(...nodes);
  }

  applyLayoutGeometry(shown, limit);

  if (limit < shown.length && sentinelObserver) {
    sentinelObserver.disconnect();
    sentinelObserver.observe(ensureSentinel());
  } else {
    sentinelObserver?.disconnect();
  }

  if (shown[sel]) {
    grid.setAttribute("aria-activedescendant", `tile-${sel}`);
  } else {
    grid.removeAttribute("aria-activedescendant");
  }
}

export function renderGrid(callbacks: CardCallbacks, resetChunk = true) {
  currentCallbacks = callbacks;
  const grid = getGridEl();
  const { shown, sel } = store.get();

  if (shown.length === 0) {
    renderedCount = 0;
    sentinelObserver?.disconnect();
    grid.replaceChildren();
    grid.removeAttribute("aria-activedescendant");
    return;
  }

  const targetCount = resetChunk
    ? Math.max(INITIAL_CHUNK, sel + 20)
    : Math.max(renderedCount, sel + 20);

  mountNodes(targetCount);
  cardCache.get(shown[sel]?.path ?? "")?.scrollIntoView({ block: "nearest" });
}

export function syncGridSelection() {
  const grid = getGridEl();
  const { shown, sel, multiSel, preferences } = store.get();
  if (sel >= renderedCount && sel < shown.length) {
    mountNodes(Math.min(shown.length, sel + CHUNK_STEP));
  }

  const multiSet = new Set(multiSel);
  for (let i = 0; i < renderedCount; i++) {
    const item = shown[i];
    if (!item) continue;
    const child = cardCache.get(item.path);
    if (!child) continue;
    const isSel = i === sel;
    const isMulti = multiSet.has(item.path);
    child.classList.toggle("sel", isSel);
    child.classList.toggle("multi", isMulti);
    child.tabIndex = isSel ? 0 : -1;
    child.setAttribute("aria-selected", String(isSel || isMulti));

    if (item.is_gif && preferences.gif_playback === "hover") {
      const img = child.querySelector<HTMLImageElement>(".tile-img");
      if (img) {
        const want = isSel || child.matches(":hover") ? item.path : item.thumb_path ?? item.path;
        const resolved = resolveAssetUrl(want);
        if (img.dataset.resolvedSrc !== resolved) {
          img.dataset.resolvedSrc = resolved;
          img.src = resolved;
        }
      }
    }
  }

  if (shown[sel]) {
    grid.setAttribute("aria-activedescendant", `tile-${sel}`);
    cardCache.get(shown[sel].path)?.scrollIntoView({ block: "nearest" });
  }
}

export function initGridObservers() {
  const grid = getGridEl();

  if (!sentinelObserver && typeof IntersectionObserver !== "undefined") {
    sentinelObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          const { shown } = store.get();
          if (renderedCount < shown.length) {
            mountNodes(Math.min(shown.length, renderedCount + CHUNK_STEP));
          }
        }
      },
      { root: grid, rootMargin: "240px" }
    );
  }

  if (!resizeObserver && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      const { shown, view } = store.get();
      if (view === "picker" && shown.length > 0 && renderedCount > 0) {
        applyLayoutGeometry(shown, renderedCount);
      }
    });
    resizeObserver.observe(grid);
  }
}

export function getRenderedCardRects(): Array<{
  left: number;
  top: number;
  width: number;
  height: number;
}> {
  const { shown } = store.get();
  const limit = Math.min(shown.length, renderedCount);
  const rects = [];
  for (let i = 0; i < limit; i++) {
    const el = cardCache.get(shown[i].path);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    rects.push({ left: r.left, top: r.top, width: r.width, height: r.height });
  }
  return rects;
}
