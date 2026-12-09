import { isContextMenuOpen } from "../../components/menu";
import { isModalOpen } from "../../components/dialog";
import { setTooltip } from "../../components/tooltip";
import { store } from "../../core/store";
import { resolveAssetUrl } from "../../core/tauri";
import { Preferences, Reaction } from "../../core/types";
import { renderIcon, setIcon } from "../../icons";
import {
  clearPreviewHoverTimer,
  hidePreview,
  isPreviewKeyActive,
  setPreviewHoverTimer,
  showPreview,
} from "./preview";
import { clearMultiSelection, rangeMultiSelect, toggleMultiSelect } from "./selection";

export type CardCallbacks = {
  onPick: (r: Reaction, el: HTMLElement, asFile: boolean) => void;
  onToggleFavorite: (r: Reaction) => void;
  onOpenContextMenu: (r: Reaction, x: number, y: number) => void;
};

function renderHighlightedLabel(el: HTMLElement, text: string, indices: number[]) {
  if (!indices || indices.length === 0) {
    if (el.childElementCount > 0 || el.textContent !== text) {
      el.textContent = text;
    }
    return;
  }
  const indexSet = new Set(indices);
  const frag = document.createDocumentFragment();
  let buf = "";
  let inMark = false;

  const flush = () => {
    if (!buf) return;
    if (inMark) {
      const m = document.createElement("mark");
      m.textContent = buf;
      frag.appendChild(m);
    } else {
      frag.appendChild(document.createTextNode(buf));
    }
    buf = "";
  };

  for (let i = 0; i < text.length; i++) {
    const isHit = indexSet.has(i);
    if (isHit !== inMark) {
      flush();
      inMark = isHit;
    }
    buf += text[i];
  }
  flush();
  el.replaceChildren(frag);
}

export function createCard(): HTMLElement {
  const el = document.createElement("div");
  el.className = "tile";
  el.setAttribute("role", "option");
  el.tabIndex = -1;

  const media = document.createElement("div");
  media.className = "tile-media";

  const ambient = document.createElement("img");
  ambient.className = "tile-ambient";
  ambient.alt = "";
  ambient.decoding = "async";
  ambient.loading = "lazy";
  ambient.setAttribute("aria-hidden", "true");

  const scrim = document.createElement("div");
  scrim.className = "tile-scrim";

  const img = document.createElement("img");
  img.className = "tile-img";
  img.loading = "lazy";
  img.decoding = "async";
  img.onload = () => {
    img.classList.add("loaded");
    media.classList.add("media-loaded");
  };

  const badges = document.createElement("div");
  badges.className = "tile-badges";

  const gifBadge = document.createElement("span");
  gifBadge.className = "tile-badge gif";
  gifBadge.textContent = "GIF";

  const useBadge = document.createElement("span");
  useBadge.className = "tile-badge uses";

  const folderBadge = document.createElement("span");
  folderBadge.className = "tile-badge folder";

  badges.append(gifBadge, useBadge, folderBadge);

  const checkBtn = document.createElement("button");
  checkBtn.type = "button";
  checkBtn.className = "tile-check";
  checkBtn.setAttribute("aria-label", "Select reaction");
  checkBtn.tabIndex = -1;
  checkBtn.innerHTML = renderIcon("circle", false);

  const starBtn = document.createElement("button");
  starBtn.type = "button";
  starBtn.className = "tile-fav";
  starBtn.tabIndex = -1;
  setIcon(starBtn, "star", false);

  // Number badges for keyboard navigation (1-9 when holding Alt/Ctrl)
  const numBadge = document.createElement("span");
  numBadge.className = "tile-num-badge";
  numBadge.textContent = "1";
  numBadge.setAttribute("aria-label", "Press 1 to copy");
  numBadge.style.cssText = "position: absolute; left: 6px; top: 6px; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); color: var(--text-on-accent); font-size: 10px; font-weight: 600; display: none; justify-content: center; align-items: center;";

  // Gradient scrim behind label for readability on bright images
  const labelScrim = document.createElement("div");
  labelScrim.className = "tile-label-scrim";
  labelScrim.style.cssText = "position: absolute; left: 0; right: 0; bottom: 0; height: 30px; background: linear-gradient(to top, rgba(0,0,0,0.85), transparent); pointer-events: none;";

  const overlay = document.createElement("div");
  overlay.className = "tile-overlay";

  const label = document.createElement("div");
  label.className = "tile-label";

  const tagsRow = document.createElement("div");
  tagsRow.className = "tile-tags";

  overlay.append(label, tagsRow);
  media.append(ambient, scrim, img, badges, checkBtn, starBtn, numBadge, labelScrim, overlay);
  el.append(media);

  return el;
}

function resolveTileSrc(r: Reaction, prefs: Preferences, animateGif: boolean): string {
  if (r.is_gif) {
    if (prefs.gif_playback === "always" || (prefs.gif_playback === "hover" && animateGif)) {
      return resolveAssetUrl(r.path);
    }
    return resolveAssetUrl(r.thumb_path ?? r.path);
  }
  return resolveAssetUrl(r.thumb_path ?? r.path);
}

function syncImgSrc(img: HTMLImageElement, url: string) {
  if (img.dataset.resolvedSrc === url) return;
  img.classList.remove("loaded");
  img.dataset.resolvedSrc = url;
  img.src = url;
  if (img.complete && img.naturalWidth > 0) {
    img.classList.add("loaded");
    img.parentElement?.classList.add("media-loaded");
  }
}

export function updateCard(
  el: HTMLElement,
  r: Reaction,
  index: number,
  isSelected: boolean,
  isMulti: boolean,
  prefs: Preferences,
  highlightIndices: number[],
  callbacks: CardCallbacks
) {
  el.id = `tile-${index}`;
  el.dataset.path = r.path;
  el.tabIndex = isSelected ? 0 : -1;
  el.classList.toggle("sel", isSelected);
  el.classList.toggle("multi", isMulti);
  el.setAttribute("aria-selected", String(isSelected || isMulti));
  el.setAttribute("aria-label", `${r.name}, ${r.file_name}`);

  const dirText = [r.root_name, r.rel_dir].filter(Boolean).join(" / ");
  const tipParts = [dirText ? `${dirText} / ${r.file_name}` : r.file_name];
  if (r.width > 1 && r.height > 1) tipParts.push(`${r.width}×${r.height}`);
  if (r.tags.length > 0) tipParts.push(r.tags.map((t) => `#${t}`).join(" "));
  if (r.use_count > 0) tipParts.push(`${r.use_count} copies`);
  setTooltip(el, tipParts.join(" · "));

  const media = el.firstElementChild as HTMLElement;
  const ambient = media.children[0] as HTMLImageElement;
  const img = media.children[2] as HTMLImageElement;
  const badges = media.children[3] as HTMLElement;
  const gifBadge = badges.children[0] as HTMLElement;
  const useBadge = badges.children[1] as HTMLElement;
  const folderBadge = badges.children[2] as HTMLElement;
  const checkBtn = media.children[4] as HTMLButtonElement;
  const starBtn = media.children[5] as HTMLButtonElement;
  const overlay = media.children[6] as HTMLElement;
  const label = overlay.children[0] as HTMLElement;
  const tagsRow = overlay.children[1] as HTMLElement;

  img.alt = r.name;

  const isHovering = el.matches(":hover");
  const shouldAnimateGif = isSelected || isHovering;
  const primarySrc = resolveTileSrc(r, prefs, shouldAnimateGif);
  const thumbSrc = resolveAssetUrl(r.thumb_path ?? r.path);

  const showAmbient = prefs.image_fit === "contain" && prefs.letterbox_mode === "ambient";
  ambient.hidden = !showAmbient;
  if (showAmbient) {
    syncImgSrc(ambient, thumbSrc);
  }
  syncImgSrc(img, primarySrc);

  // Badges
  gifBadge.hidden = !(prefs.show_badge_gif && r.is_gif);
  if (prefs.show_badge_use_count && r.use_count >= 10) {
    useBadge.hidden = false;
    useBadge.textContent = `${r.use_count}×`;
  } else {
    useBadge.hidden = true;
  }

  const folderText = r.rel_dir || r.root_name;
  if (prefs.show_badge_folder && folderText) {
    folderBadge.hidden = false;
    folderBadge.textContent = folderText;
  } else {
    folderBadge.hidden = true;
  }

  // Labels + tags
  renderHighlightedLabel(label, r.name, highlightIndices);
  if (prefs.show_badge_tags && r.tags.length > 0) {
    tagsRow.hidden = false;
    tagsRow.replaceChildren(
      ...r.tags.slice(0, 2).map((t) => {
        const s = document.createElement("span");
        s.className = "tile-tag-pill";
        s.textContent = `#${t}`;
        return s;
      })
    );
  } else {
    tagsRow.hidden = true;
    tagsRow.replaceChildren();
  }

  // Multi-select check circle
  setIcon(checkBtn, isMulti ? "checkmarkCircle" : "circle", isMulti);
  checkBtn.onclick = (ev) => {
    ev.stopPropagation();
    const idx = store.get().shown.findIndex((item) => item.path === r.path);
    if (idx >= 0) store.set({ sel: idx });
    toggleMultiSelect(r.path);
  };

  // Favorite star (regular vs filled Fluent icon)
  starBtn.classList.toggle("on", r.favorite);
  setIcon(starBtn, "star", r.favorite);
  const favLabel = r.favorite ? "Remove from favorites" : "Add to favorites";
  starBtn.setAttribute("aria-label", favLabel);
  setTooltip(starBtn, favLabel);
  starBtn.onclick = (ev) => {
    ev.stopPropagation();
    callbacks.onToggleFavorite(r);
  };

  // Interactions
  el.onclick = (ev) => {
    hidePreview();
    const { shown, sel } = store.get();
    const idx = shown.findIndex((item) => item.path === r.path);
    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault();
      if (idx >= 0) store.set({ sel: idx });
      toggleMultiSelect(r.path);
      return;
    }
    if (ev.shiftKey && idx >= 0) {
      ev.preventDefault();
      rangeMultiSelect(sel, idx);
      store.set({ sel: idx });
      return;
    }
    if (store.get().multiSel.length > 0) {
      clearMultiSelection();
    }
    if (idx >= 0) store.set({ sel: idx });
    callbacks.onPick(r, el, prefs.default_click_action === "copy_file");
  };

  el.oncontextmenu = (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    hidePreview();
    const { shown, sel } = store.get();
    const idx = shown.findIndex((item) => item.path === r.path);
    if (idx >= 0 && idx !== sel) {
      store.set({ sel: idx });
    }
    callbacks.onOpenContextMenu(r, ev.clientX, ev.clientY);
  };

  el.onmouseenter = () => {
    const currentPrefs = store.get().preferences;
    if (r.is_gif && currentPrefs.gif_playback === "hover") {
      syncImgSrc(img, resolveAssetUrl(r.path));
    }
    if (!currentPrefs.hover_preview) return;
    clearPreviewHoverTimer();
    setPreviewHoverTimer(() => {
      if (store.get().view === "picker" && !isContextMenuOpen() && !isModalOpen()) {
        showPreview(r, el, false);
      }
    }, currentPrefs.hover_preview_delay_ms);
  };

  el.onmouseleave = () => {
    const currentPrefs = store.get().preferences;
    if (r.is_gif && currentPrefs.gif_playback === "hover" && !el.classList.contains("sel")) {
      syncImgSrc(img, resolveAssetUrl(r.thumb_path ?? r.path));
    }
    if (!isPreviewKeyActive()) {
      hidePreview();
    }
  };
}
