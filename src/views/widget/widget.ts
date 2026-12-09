import { store } from "../../core/store";
import { api } from "../../core/tauri";
import { resolveAssetUrl } from "../../core/tauri";
import { Reaction } from "../../core/types";
import { renderIcon } from "../../icons";
import { showToast } from "../../core/toast";

const MAX_WIDGET_ITEMS = 6;

let widgetBtn: HTMLButtonElement;
let widgetClose: HTMLButtonElement;
let isPanelOpen = false;

function getWidgetBtn(): HTMLButtonElement {
  return document.getElementById("widget-btn") as HTMLButtonElement;
}

function getWidgetPanel(): HTMLElement {
  return document.getElementById("widget-panel")!;
}

function getWidgetGrid(): HTMLElement {
  return document.getElementById("widget-grid")!;
}

function getWidgetEmpty(): HTMLElement {
  return document.getElementById("widget-empty")!;
}

function getWidgetClose(): HTMLButtonElement {
  return document.getElementById("widget-close") as HTMLButtonElement;
}

function renderReactionCard(r: Reaction): HTMLElement {
  const tile = document.createElement("div");
  tile.className = "widget-tile";
  tile.setAttribute("role", "option");
  tile.tabIndex = 0;
  tile.dataset.path = r.path;

  const media = document.createElement("div");
  media.className = "widget-tile-media";

  const img = document.createElement("img");
  img.className = "widget-tile-img";
  img.alt = r.name;
  img.loading = "lazy";
  img.decoding = "async";
  img.src = resolveAssetUrl(r.thumb_path ?? r.path);

  const gifBadge = document.createElement("span");
  gifBadge.className = "widget-badge gif";
  gifBadge.textContent = "GIF";
  gifBadge.hidden = !r.is_gif;

  const favBtn = document.createElement("button");
  favBtn.type = "button";
  favBtn.className = "widget-fav";
  favBtn.tabIndex = -1;
  favBtn.innerHTML = renderIcon("star", r.favorite);
  favBtn.setAttribute(
    "aria-label",
    r.favorite ? "Remove from favorites" : "Add to favorites"
  );

  const label = document.createElement("div");
  label.className = "widget-tile-label";
  label.textContent = r.name;

  media.append(img, gifBadge, favBtn);
  tile.append(media, label);

  // Click to copy
  tile.onclick = async (ev) => {
    ev.stopPropagation();
    await api.copyImage(r.path);
    showToast(`Copied "${r.name}"`);
    closePanel();
  };

  // Favorite toggle
  favBtn.onclick = async (ev) => {
    ev.stopPropagation();
    await api.toggleFavorite(r.path);
    favBtn.innerHTML = renderIcon("star", !r.favorite);
    favBtn.setAttribute(
      "aria-label",
      r.favorite ? "Remove from favorites" : "Add to favorites"
    );
  };

  // Keyboard: Enter to copy
  tile.onkeydown = async (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      await api.copyImage(r.path);
      showToast(`Copied "${r.name}"`);
      closePanel();
    }
  };

  return tile;
}

async function loadWidgetReactions() {
  const { all } = store.get();

  // Show favorites first, then most recent
  const sorted = [...all].sort((a, b) => {
    if (a.favorite && !b.favorite) return -1;
    if (!a.favorite && b.favorite) return 1;
    const aUsed = a.last_used ?? 0;
    const bUsed = b.last_used ?? 0;
    return bUsed - aUsed;
  });

  const top = sorted.slice(0, MAX_WIDGET_ITEMS);
  const grid = getWidgetGrid();
  const empty = getWidgetEmpty();

  grid.replaceChildren();
  if (top.length === 0) {
    grid.hidden = true;
    empty.hidden = false;
    return;
  }

  grid.hidden = false;
  empty.hidden = true;

  for (const r of top) {
    grid.appendChild(renderReactionCard(r));
  }
}

function openPanel() {
  if (isPanelOpen) return;
  isPanelOpen = true;
  const panel = getWidgetPanel();
  panel.hidden = false;
  loadWidgetReactions();

  // Close when clicking outside
  document.addEventListener("mousedown", onOutsideClick);
  document.addEventListener("keydown", onKeyDown);
}

function closePanel() {
  if (!isPanelOpen) return;
  isPanelOpen = false;
  const panel = getWidgetPanel();
  panel.hidden = true;
  document.removeEventListener("mousedown", onOutsideClick);
  document.removeEventListener("keydown", onKeyDown);
}

function onOutsideClick(ev: MouseEvent) {
  const panel = getWidgetPanel();
  const btn = getWidgetBtn();
  if (!panel.contains(ev.target as Node) && !btn.contains(ev.target as Node)) {
    closePanel();
  }
}

function onKeyDown(ev: KeyboardEvent) {
  if (ev.key === "Escape") closePanel();
}

function togglePanel() {
  if (isPanelOpen) closePanel();
  else openPanel();
}

export function initWidget() {
  widgetBtn = getWidgetBtn();
  widgetClose = getWidgetClose();

  widgetBtn.onclick = (ev) => {
    ev.stopPropagation();
    togglePanel();
  };

  widgetClose.onclick = (ev) => {
    ev.stopPropagation();
    closePanel();
  };

  // Listen for reactions-updated to refresh widget content
  api.listenEvent("reactions-updated", () => {
    if (isPanelOpen) loadWidgetReactions();
  });

  // Listen for widget-show/hide/toggle from native side
  api.listenEvent("widget-show", () => {
    openPanel();
  });
  api.listenEvent("widget-hide", () => {
    closePanel();
  });
  api.listenEvent("widget-toggle", () => {
    togglePanel();
  });
}
