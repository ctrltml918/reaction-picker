import { getName, getVersion } from "@tauri-apps/api/app";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { confirm, open } from "@tauri-apps/plugin-dialog";
import { scoreReaction } from "./fuzzy";
import { icons, hydrateIcons } from "./icons";

type Reaction = {
  name: string;
  file_name: string;
  rel_dir: string;
  path: string;
  thumb_path: string | null;
  is_gif: boolean;
  favorite: boolean;
  last_used: number | null;
  use_count: number;
  tags: string[];
};

type CacheStats = {
  thumb_count: number;
  thumb_bytes: number;
  usage_count: number;
};

type UiPreferences = {
  copy_quality: "original" | "compact";
  density: "comfortable" | "compact";
  sort_mode: "recent" | "most_used" | "alpha";
};

type SortMode = UiPreferences["sort_mode"];

const SORT_LABELS: Record<SortMode, string> = {
  recent: "Recent",
  most_used: "Top",
  alpha: "A–Z",
};
const SORT_ORDER: SortMode[] = ["recent", "most_used", "alpha"];

let all: Reaction[] = [];
let shown: Reaction[] = [];
let matchHighlights = new Map<string, number[]>();
let sel = 0;
let multiSel: string[] = [];
let busy = false;
let activeFolder: string | null = null;
let ctxTargets: Reaction[] = [];
let sortMode: SortMode = "recent";
let hoverTimer: number | undefined;
let previewKeyActive = false;

const cardCache = new Map<string, HTMLElement>();

const $ = (id: string) => document.getElementById(id)!;
const q = $("q") as HTMLInputElement;
const clearQBtn = $("clear-q") as HTMLButtonElement;
const sortBtn = $("sort-btn") as HTMLButtonElement;
const sortLabel = $("sort-label");
const onboarding = $("onboarding");
const onboardingDismiss = $("onboarding-dismiss") as HTMLButtonElement;
const searchMeta = $("search-meta");
const folderChipsWrap = $("folder-chips-wrap");
const folderChips = $("folder-chips");
const folderMoreBtn = $("folder-more") as HTMLButtonElement;
const folderPopover = $("folder-popover");
const grid = $("grid");
const emptyState = $("empty");
const emptyTitle = $("empty-title");
const emptyDesc = $("empty-desc");
const emptyClearBtn = $("empty-clear") as HTMLButtonElement;
const emptySettingsBtn = $("empty-settings") as HTMLButtonElement;
const selectionBar = $("selection-bar");
const selectionText = $("selection-text");
const selectionCopyBtn = $("selection-copy") as HTMLButtonElement;
const selectionClearBtn = $("selection-clear") as HTMLButtonElement;
const mainView = $("main-view");
const settings = $("settings");
const appBrand = $("app-brand");
const folderInput = $("folder") as HTMLInputElement;
const folderCount = $("folder-count");
const hotkeyInput = $("hotkey") as HTMLInputElement;
const hotkeyMsg = $("hotkey-msg");
const recordBtn = $("record") as HTMLButtonElement;
const setRecordLabel = (text: string) =>
  (recordBtn.lastChild!.textContent = text); // keeps the SVG, changes only the text
const autostartInput = $("autostart") as HTMLInputElement;
const autostartMsg = $("autostart-msg");
const cacheSummary = $("cache-summary");
const themeBtn = $("theme");
const dropOverlay = $("drop-overlay");
const previewOverlay = $("preview-overlay");
const previewImg = $("preview-img") as HTMLImageElement;
const previewTitle = $("preview-title");
const previewSub = $("preview-sub");
const modalBackdrop = $("modal-backdrop");
const modalForm = $("modal-form") as HTMLFormElement;
const modalTitle = $("modal-title");
const modalDesc = $("modal-desc");
const modalTagsList = $("modal-tags-list");
const modalInput = $("modal-input") as HTMLInputElement;
const modalErr = $("modal-err");
const modalCancel = $("modal-cancel") as HTMLButtonElement;
const ctxMenu = $("ctx-menu");
const ctxCopyLabel = ctxMenu.querySelector(".ctx-copy-label") as HTMLElement;
const ctxCopyFileLabel = ctxMenu.querySelector(".ctx-copy-file-label") as HTMLElement;
const ctxFavLabel = ctxMenu.querySelector(".ctx-fav-label") as HTMLElement;
const ctxDeleteLabel = ctxMenu.querySelector(".ctx-delete-label") as HTMLElement;
const toastStack = $("toast-stack");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function showToast(message: string, isErr = false) {
  const item = document.createElement("div");
  item.className = "toast" + (isErr ? " err" : "");
  item.textContent = message;
  toastStack.appendChild(item);

  while (toastStack.children.length > 4) {
    toastStack.firstElementChild?.remove();
  }

  window.setTimeout(() => {
    item.classList.add("leaving");
    window.setTimeout(() => item.remove(), 180);
  }, 2200);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------- theme & preferences ----------
function applyTheme(theme: "dark" | "light") {
  document.body.classList.toggle("dark-theme", theme === "dark");
  document.body.classList.toggle("light-theme", theme === "light");
  // shows the icon of the mode you'd switch TO
  themeBtn.innerHTML = theme === "dark" ? icons.sun : icons.moon;
  try {
    localStorage.setItem("theme", theme);
  } catch {}
  invoke("set_theme", { theme }).catch(() => {});
}

function applyDensityUi(next: UiPreferences["density"]) {
  document.body.classList.toggle("density-compact", next === "compact");
  document.querySelectorAll<HTMLButtonElement>("[data-density]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.density === next);
  });
}

function applyCopyQualityUi(next: UiPreferences["copy_quality"]) {
  document.querySelectorAll<HTMLButtonElement>("[data-quality]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.quality === next);
  });
}

function applySortUi(next: SortMode) {
  sortMode = next;
  sortLabel.textContent = SORT_LABELS[next];
  sortBtn.title = `Sort order: ${SORT_LABELS[next]} (click to switch)`;
}

hydrateIcons();
applyTheme((localStorage.getItem("theme") as "dark" | "light") ?? "dark");
themeBtn.onclick = () =>
  applyTheme(document.body.classList.contains("dark-theme") ? "light" : "dark");

Promise.all([getName(), getVersion()])
  .then(([name, version]) => {
    appBrand.textContent = `${name} v${version}`;
  })
  .catch(() => {
    appBrand.textContent = "Reaction Picker";
  });

async function loadPreferences() {
  try {
    const prefs = await invoke<UiPreferences>("get_ui_preferences");
    applyCopyQualityUi(prefs.copy_quality);
    applyDensityUi(prefs.density);
    applySortUi(prefs.sort_mode);
  } catch {}
}

async function checkOnboarding() {
  try {
    if (localStorage.getItem("onboardingDismissed") === "1") {
      onboarding.hidden = true;
      return;
    }
    const hk = await invoke<string>("get_hotkey");
    onboarding.hidden = hk.toLowerCase() !== "ctrl+shift+space";
  } catch {
    onboarding.hidden = true;
  }
}

onboardingDismiss.onclick = () => {
  onboarding.hidden = true;
  try {
    localStorage.setItem("onboardingDismissed", "1");
  } catch {}
};

// ---------- folder chips & overflow popover ----------
function closeFolderPopover() {
  folderPopover.hidden = true;
}

function updateChipOverflowState() {
  requestAnimationFrame(() => {
    if (folderChipsWrap.hidden) return;
    const overflows = folderChips.scrollWidth > folderChips.clientWidth + 2;
    folderChips.classList.toggle("overflowing", overflows);
    folderMoreBtn.hidden = !overflows;
  });
}

function renderFolderChips() {
  closeFolderPopover();
  const dirs = Array.from(
    new Set(all.map((r) => r.rel_dir).filter((d) => d.length > 0))
  ).sort((a, b) => a.localeCompare(b));

  if (dirs.length === 0) {
    activeFolder = null;
    folderChipsWrap.hidden = true;
    folderChips.replaceChildren();
    folderPopover.replaceChildren();
    return;
  }

  if (activeFolder && !dirs.includes(activeFolder)) {
    activeFolder = null;
  }

  const selectFolder = (value: string | null) => {
    activeFolder = activeFolder === value ? null : value;
    closeFolderPopover();
    renderFolderChips();
    filter();
    q.focus();
  };

  const makeChip = (label: string, value: string | null) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip" + (activeFolder === value ? " active" : "");
    btn.textContent = label;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(activeFolder === value));
    btn.onclick = () => selectFolder(value);
    return btn;
  };

  const chips: HTMLElement[] = [makeChip("All", null)];
  const popItems: HTMLElement[] = [];

  const makePopItem = (label: string, value: string | null) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = activeFolder === value ? "active" : "";
    btn.textContent = label;
    btn.setAttribute("role", "menuitem");
    btn.onclick = () => selectFolder(value);
    return btn;
  };

  popItems.push(makePopItem("All folders", null));
  for (const dir of dirs) {
    chips.push(makeChip(dir, dir));
    popItems.push(makePopItem(dir, dir));
  }

  folderChips.replaceChildren(...chips);
  folderPopover.replaceChildren(...popItems);
  folderChipsWrap.hidden = false;
  updateChipOverflowState();
}

folderMoreBtn.onclick = (ev) => {
  ev.stopPropagation();
  if (!folderPopover.hidden) {
    closeFolderPopover();
    return;
  }
  const rect = folderMoreBtn.getBoundingClientRect();
  folderPopover.hidden = false;
  const popRect = folderPopover.getBoundingClientRect();
  folderPopover.style.left = `${Math.max(
    8,
    Math.min(rect.right - popRect.width, window.innerWidth - popRect.width - 8)
  )}px`;
  folderPopover.style.top = `${rect.bottom + 4}px`;
};

// ---------- preview overlay ----------
function showPreview(r: Reaction, anchorEl?: Element) {
  const src = convertFileSrc(r.path);
  if (previewImg.dataset.srcPath !== r.path) {
    previewImg.dataset.srcPath = r.path;
    previewImg.src = src;
  }
  previewTitle.textContent = r.name;
  const metaParts: string[] = [];
  if (r.rel_dir) metaParts.push(r.rel_dir);
  if (r.is_gif) metaParts.push("GIF");
  if (r.use_count > 0) metaParts.push(`${r.use_count}× used`);
  if (r.tags.length > 0) metaParts.push(r.tags.map((t) => `#${t}`).join(" "));
  previewSub.textContent = metaParts.join(" · ");
  previewOverlay.hidden = false;

  if (anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    const pw = 240;
    const ph = 240;
    const placeRight = rect.right + 12 + pw <= window.innerWidth - 8;
    const x = placeRight
      ? rect.right + 10
      : Math.max(8, rect.left - pw - 10);
    const y = Math.max(
      8,
      Math.min(rect.top, window.innerHeight - ph - 12)
    );
    previewOverlay.style.left = `${x}px`;
    previewOverlay.style.top = `${y}px`;
  } else {
    previewOverlay.style.left = `${Math.max(8, (window.innerWidth - 240) / 2)}px`;
    previewOverlay.style.top = `${Math.max(8, (window.innerHeight - 240) / 2)}px`;
  }
}

function hidePreview() {
  if (hoverTimer) {
    window.clearTimeout(hoverTimer);
    hoverTimer = undefined;
  }
  previewKeyActive = false;
  previewOverlay.hidden = true;
}

// ---------- multi-selection ----------
function updateSelectionBar() {
  if (multiSel.length === 0) {
    selectionBar.hidden = true;
    return;
  }
  selectionText.textContent = `${multiSel.length} selected — Enter to copy, Esc to clear`;
  selectionBar.hidden = false;
}

function clearMultiSelection() {
  if (multiSel.length === 0) return;
  multiSel = [];
  updateSelectionBar();
  syncSelection();
}

function toggleMultiSelect(path: string) {
  const idx = multiSel.indexOf(path);
  if (idx >= 0) {
    multiSel.splice(idx, 1);
  } else {
    multiSel.push(path);
  }
  updateSelectionBar();
  syncSelection();
}

function rangeMultiSelect(fromIdx: number, toIdx: number) {
  const start = Math.min(fromIdx, toIdx);
  const end = Math.max(fromIdx, toIdx);
  const set = new Set(multiSel);
  for (let i = start; i <= end; i++) {
    if (shown[i]) set.add(shown[i].path);
  }
  multiSel = Array.from(set);
  updateSelectionBar();
  syncSelection();
}

// ---------- grid ----------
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

function attachCardHandlers(el: HTMLElement, r: Reaction) {
  el.onclick = (ev) => {
    hidePreview();
    const idx = shown.findIndex((item) => item.path === r.path);
    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault();
      if (idx >= 0) sel = idx;
      toggleMultiSelect(r.path);
      return;
    }
    if (ev.shiftKey && idx >= 0) {
      ev.preventDefault();
      rangeMultiSelect(sel, idx);
      sel = idx;
      syncSelection();
      return;
    }
    if (multiSel.length > 0) {
      clearMultiSelection();
    }
    pick(r, el, false);
  };

  el.oncontextmenu = (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    hidePreview();
    const idx = shown.findIndex((item) => item.path === r.path);
    if (idx >= 0 && idx !== sel) {
      sel = idx;
      syncSelection();
    }
    openContextMenu(r, ev.clientX, ev.clientY);
  };

  el.onmouseenter = () => {
    if (hoverTimer) window.clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => {
      if (settings.hidden && ctxMenu.hidden && modalBackdrop.hidden) {
        showPreview(r, el);
      }
    }, 600);
  };

  el.onmouseleave = () => {
    if (!previewKeyActive) hidePreview();
  };
}

function createCard(r: Reaction): HTMLElement {
  const el = document.createElement("div");
  el.className = "item";
  el.setAttribute("role", "option");
  el.tabIndex = 0;

  const thumbWrap = document.createElement("div");
  thumbWrap.className = "thumb-wrap";

  const img = document.createElement("img");
  img.loading = "lazy";
  img.alt = r.name;
  img.onload = () => img.classList.add("loaded");

  const gifBadge = document.createElement("span");
  gifBadge.className = "gif-badge";
  gifBadge.textContent = "GIF";

  const useBadge = document.createElement("span");
  useBadge.className = "use-badge";

  thumbWrap.append(img, gifBadge, useBadge);

  const label = document.createElement("div");
  label.className = "label";

  const meta = document.createElement("div");
  meta.className = "card-meta";

  const star = document.createElement("button");
  star.type = "button";
  star.className = "fav";
  star.innerHTML = icons.star;

  el.append(thumbWrap, label, meta, star);
  return el;
}

function updateCard(el: HTMLElement, r: Reaction, isSelected: boolean, isMulti: boolean) {
  el.classList.toggle("sel", isSelected);
  el.classList.toggle("multi", isMulti);
  el.setAttribute("aria-selected", String(isSelected || isMulti));

  const tipParts = [r.rel_dir ? `${r.rel_dir}/${r.file_name}` : r.file_name];
  if (r.tags.length > 0) tipParts.push(r.tags.map((t) => `#${t}`).join(" "));
  if (r.use_count > 0) tipParts.push(`${r.use_count} copies`);
  el.title = tipParts.join(" · ");

  const thumbWrap = el.children[0] as HTMLElement;
  const img = thumbWrap.children[0] as HTMLImageElement;
  const gifBadge = thumbWrap.children[1] as HTMLElement;
  const useBadge = thumbWrap.children[2] as HTMLElement;

  const displayPath = r.thumb_path ?? r.path;
  if (img.dataset.srcPath !== displayPath) {
    img.classList.remove("loaded");
    img.dataset.srcPath = displayPath;
    img.src = convertFileSrc(displayPath);
    if (img.complete && img.naturalWidth > 0) {
      img.classList.add("loaded");
    }
  }

  gifBadge.hidden = !r.is_gif;
  if (r.use_count >= 10) {
    useBadge.hidden = false;
    useBadge.textContent = `${r.use_count}×`;
  } else {
    useBadge.hidden = true;
  }

  const label = el.children[1] as HTMLElement;
  renderHighlightedLabel(label, r.name, matchHighlights.get(r.path) ?? []);

  const meta = el.children[2] as HTMLElement;
  const metaParts: HTMLElement[] = [];
  if (r.rel_dir) {
    const sub = document.createElement("span");
    sub.className = "sublabel";
    sub.textContent = r.rel_dir;
    metaParts.push(sub);
  }
  for (const tag of r.tags.slice(0, 2)) {
    const pill = document.createElement("span");
    pill.className = "tag-pill";
    pill.textContent = `#${tag}`;
    metaParts.push(pill);
  }
  meta.hidden = metaParts.length === 0;
  meta.replaceChildren(...metaParts);

  const star = el.children[3] as HTMLButtonElement;
  star.classList.toggle("on", r.favorite);
  star.title = r.favorite ? "Remove from favorites" : "Add to favorites";
  star.setAttribute("aria-label", star.title);
  star.onclick = (ev) => {
    ev.stopPropagation();
    toggleFavorite(r);
  };

  attachCardHandlers(el, r);
}

function syncSelection() {
  const multiSet = new Set(multiSel);
  for (let i = 0; i < grid.children.length; i++) {
    const child = grid.children[i] as HTMLElement;
    const item = shown[i];
    const isSel = i === sel;
    const isMulti = item ? multiSet.has(item.path) : false;
    child.classList.toggle("sel", isSel);
    child.classList.toggle("multi", isMulti);
    child.setAttribute("aria-selected", String(isSel || isMulti));
  }
  grid.children[sel]?.scrollIntoView({ block: "nearest" });
}

function updateEmptyState() {
  const hasFilters = q.value.trim().length > 0 || activeFolder !== null;
  if (shown.length > 0) {
    emptyState.hidden = true;
    grid.hidden = false;
    return;
  }

  grid.hidden = true;
  emptyState.hidden = false;
  if (all.length === 0) {
    emptyTitle.textContent = "No reactions yet";
    emptyDesc.textContent =
      "Drop or paste images here, or pick a folder in Settings.";
    emptyClearBtn.hidden = true;
  } else if (hasFilters) {
    emptyTitle.textContent = "No matching reactions";
    emptyDesc.textContent = "Try a different keyword or clear the active filter.";
    emptyClearBtn.hidden = false;
  }
}

function render() {
  updateEmptyState();
  updateSelectionBar();
  if (shown.length === 0) {
    grid.replaceChildren();
    return;
  }

  const multiSet = new Set(multiSel);
  const nodes: HTMLElement[] = shown.map((r, i) => {
    let el = cardCache.get(r.path);
    if (!el) {
      el = createCard(r);
      cardCache.set(r.path, el);
    }
    updateCard(el, r, i === sel, multiSet.has(r.path));
    return el;
  });

  const sameSequence =
    grid.children.length === nodes.length &&
    nodes.every((node, idx) => grid.children[idx] === node);

  if (!sameSequence) {
    grid.replaceChildren(...nodes);
  }
  grid.children[sel]?.scrollIntoView({ block: "nearest" });
}

function filter(keepSelectionOn?: string) {
  const query = q.value.trim();
  clearQBtn.hidden = query.length === 0;
  matchHighlights.clear();

  let candidates = all;
  if (activeFolder !== null) {
    candidates = candidates.filter((r) => r.rel_dir === activeFolder);
  }

  if (query.length > 0) {
    const scored: Array<{ item: Reaction; score: number; index: number }> = [];
    candidates.forEach((item, index) => {
      const m = scoreReaction(query, item.name, item.rel_dir, item.tags);
      if (m !== null) {
        scored.push({ item, score: m.score, index });
        if (m.nameIndices.length > 0) {
          matchHighlights.set(item.path, m.nameIndices);
        }
      }
    });
    scored.sort((a, b) => b.score - a.score || a.index - b.index);
    shown = scored.map((entry) => entry.item);

    searchMeta.hidden = false;
    const countLabel = `${shown.length} ${shown.length === 1 ? "match" : "matches"}`;
    searchMeta.textContent = `${countLabel} · sorted by best match`;
  } else {
    shown = candidates;
    searchMeta.hidden = true;
  }

  if (keepSelectionOn) {
    const idx = shown.findIndex((r) => r.path === keepSelectionOn);
    sel = idx >= 0 ? idx : 0;
  } else {
    sel = Math.max(0, Math.min(sel, Math.max(0, shown.length - 1)));
    if (query.length > 0) sel = 0;
  }
  render();
}

async function loadImages(keepSelectionOn?: string, forceRescan = false) {
  all = await invoke<Reaction[]>("list_reactions", {
    forceRescan,
    sortMode,
  });
  const validPaths = new Set(all.map((r) => r.path));
  for (const key of cardCache.keys()) {
    if (!validPaths.has(key)) cardCache.delete(key);
  }
  multiSel = multiSel.filter((p) => validPaths.has(p));
  folderCount.textContent = `${all.length} ${all.length === 1 ? "image" : "images"}`;
  renderFolderChips();
  filter(keepSelectionOn);
}

async function toggleFavorite(r: Reaction) {
  await invoke("toggle_favorite", { path: r.path });
  await loadImages(r.path);
}

async function toggleFavoriteBatch(targets: Reaction[]) {
  const allFav = targets.every((t) => t.favorite);
  for (const item of targets) {
    if (allFav ? item.favorite : !item.favorite) {
      await invoke("toggle_favorite", { path: item.path });
    }
  }
  await loadImages(targets[0]?.path);
  showToast(
    allFav
      ? `Removed ${targets.length} from favorites`
      : `Added ${targets.length} to favorites`
  );
}

// copy + short press/highlight animation in parallel, then vanish immediately
async function pick(r: Reaction, el?: Element, asFile = false) {
  if (busy) return;
  busy = true;
  closeContextMenu();
  hidePreview();
  el?.classList.add("pressed", "copied");
  try {
    const cmd = asFile ? "copy_image_as_file" : "copy_image";
    await Promise.all([invoke(cmd, { path: r.path }), sleep(100)]);
    await invoke("hide_picker");
  } catch (err) {
    console.error(err);
    showToast(`Copy failed: ${err}`, true);
  } finally {
    el?.classList.remove("pressed", "copied");
    busy = false;
  }
}

async function pickMultiple(paths: string[]) {
  if (busy || paths.length === 0) return;
  busy = true;
  closeContextMenu();
  hidePreview();
  const els = paths.map((p) => cardCache.get(p)).filter(Boolean) as HTMLElement[];
  els.forEach((el) => el.classList.add("pressed", "copied"));
  try {
    await Promise.all([invoke("copy_images_as_files", { paths }), sleep(120)]);
    multiSel = [];
    updateSelectionBar();
    await invoke("hide_picker");
  } catch (err) {
    showToast(`Bulk copy failed: ${err}`, true);
  } finally {
    els.forEach((el) => el.classList.remove("pressed", "copied"));
    busy = false;
  }
}

async function deleteReactions(targets: Reaction[]) {
  if (targets.length === 0) return;
  closeContextMenu();
  hidePreview();
  await invoke("set_suppress_hide", { value: true });
  try {
    const promptText =
      targets.length === 1
        ? `Delete "${targets[0].file_name}" from disk?`
        : `Delete ${targets.length} selected reactions from disk?`;
    const ok = await confirm(promptText, {
      title: "Delete reaction",
      kind: "warning",
    });
    if (!ok) return;
    for (const item of targets) {
      await invoke("delete_reaction", { path: item.path });
    }
    multiSel = multiSel.filter((p) => !targets.some((t) => t.path === p));
    showToast(
      targets.length === 1
        ? `Deleted ${targets[0].file_name}`
        : `Deleted ${targets.length} reactions`
    );
    await loadImages();
  } catch (err) {
    showToast(`Couldn't delete: ${err}`, true);
  } finally {
    await invoke("set_suppress_hide", { value: false });
  }
}

// ---------- inline modal (rename & tags) ----------
let modalSubmitHandler: ((val: string) => Promise<void>) | null = null;
let draftTags: string[] = [];

function renderDraftTags() {
  if (draftTags.length === 0) {
    modalTagsList.hidden = true;
    modalTagsList.replaceChildren();
    return;
  }
  modalTagsList.hidden = false;
  const pills = draftTags.map((tag) => {
    const pill = document.createElement("span");
    pill.className = "modal-tag";
    pill.textContent = `#${tag}`;
    const rm = document.createElement("button");
    rm.type = "button";
    rm.setAttribute("aria-label", `Remove ${tag}`);
    rm.textContent = "×";
    rm.onclick = () => {
      draftTags = draftTags.filter((t) => t !== tag);
      renderDraftTags();
    };
    pill.appendChild(rm);
    return pill;
  });
  modalTagsList.replaceChildren(...pills);
}

function closeModal() {
  modalBackdrop.hidden = true;
  modalSubmitHandler = null;
  modalErr.textContent = "";
  q.focus();
}

function openRenameModal(r: Reaction) {
  closeContextMenu();
  hidePreview();
  modalTitle.textContent = "Rename reaction";
  modalDesc.textContent = `Enter a new name for "${r.file_name}" (extension stays the same).`;
  modalTagsList.hidden = true;
  modalInput.value = r.name;
  modalInput.placeholder = "New file name…";
  modalErr.textContent = "";
  modalBackdrop.hidden = false;
  modalInput.focus();
  modalInput.select();

  modalSubmitHandler = async (val) => {
    const newPath = await invoke<string>("rename_reaction", {
      path: r.path,
      newName: val,
    });
    showToast("Reaction renamed");
    await loadImages(newPath, true);
  };
}

function openTagsModal(r: Reaction) {
  closeContextMenu();
  hidePreview();
  modalTitle.textContent = "Edit tags";
  modalDesc.textContent = `Add comma-separated tags for "${r.name}". Search with #tag.`;
  draftTags = [...r.tags];
  renderDraftTags();
  modalInput.value = "";
  modalInput.placeholder = "e.g. angry, cat, blush";
  modalErr.textContent = "";
  modalBackdrop.hidden = false;
  modalInput.focus();

  modalSubmitHandler = async (val) => {
    const extra = val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const combined = [...draftTags, ...extra];
    await invoke<string[]>("set_reaction_tags", {
      path: r.path,
      tags: combined,
    });
    showToast("Tags saved");
    await loadImages(r.path);
  };
}

modalCancel.onclick = closeModal;
modalBackdrop.onclick = (ev) => {
  if (ev.target === modalBackdrop) closeModal();
};
modalForm.onsubmit = async (ev) => {
  ev.preventDefault();
  if (!modalSubmitHandler) return;
  modalErr.textContent = "";
  try {
    await modalSubmitHandler(modalInput.value);
    closeModal();
  } catch (err) {
    modalErr.textContent = String(err);
  }
};

// ---------- context menu ----------
function openContextMenu(r: Reaction, x: number, y: number) {
  const multiActive = multiSel.length > 1 && multiSel.includes(r.path);
  ctxTargets = multiActive
    ? multiSel
        .map((p) => shown.find((item) => item.path === p) ?? all.find((item) => item.path === p))
        .filter((item): item is Reaction => Boolean(item))
    : [r];

  const isMulti = ctxTargets.length > 1;
  const setActionVisible = (action: string, visible: boolean) => {
    const btn = ctxMenu.querySelector<HTMLElement>(`[data-action="${action}"]`);
    if (btn) btn.hidden = !visible;
  };

  setActionVisible("copy", !isMulti);
  setActionVisible("tags", !isMulti);
  setActionVisible("rename", !isMulti);
  setActionVisible("reveal", !isMulti);

  ctxCopyLabel.textContent = "Copy image";
  ctxCopyFileLabel.textContent = isMulti
    ? `Copy ${ctxTargets.length} as files`
    : "Copy as file";
  const allFav = ctxTargets.every((t) => t.favorite);
  ctxFavLabel.textContent = isMulti
    ? allFav
      ? "Remove all from favorites"
      : "Add all to favorites"
    : r.favorite
    ? "Remove from favorites"
    : "Add to favorites";
  ctxDeleteLabel.textContent = isMulti
    ? `Delete ${ctxTargets.length} reactions`
    : "Delete";

  ctxMenu.hidden = false;
  const rect = ctxMenu.getBoundingClientRect();
  const clampedX = Math.min(x, Math.max(8, window.innerWidth - rect.width - 8));
  const clampedY = Math.min(y, Math.max(8, window.innerHeight - rect.height - 8));
  ctxMenu.style.left = `${clampedX}px`;
  ctxMenu.style.top = `${clampedY}px`;
}

function closeContextMenu() {
  if (!ctxMenu.hidden) {
    ctxMenu.hidden = true;
    ctxTargets = [];
  }
}

ctxMenu.addEventListener("click", async (ev) => {
  const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-action]");
  if (!btn || ctxTargets.length === 0) return;
  const targets = [...ctxTargets];
  const primary = targets[0];
  const action = btn.dataset.action;
  closeContextMenu();

  if (action === "copy") {
    await pick(primary, cardCache.get(primary.path), false);
  } else if (action === "copy-file") {
    if (targets.length > 1) {
      await pickMultiple(targets.map((t) => t.path));
    } else {
      await pick(primary, cardCache.get(primary.path), true);
    }
  } else if (action === "favorite") {
    if (targets.length > 1) {
      await toggleFavoriteBatch(targets);
    } else {
      await toggleFavorite(primary);
    }
  } else if (action === "tags") {
    openTagsModal(primary);
  } else if (action === "rename") {
    openRenameModal(primary);
  } else if (action === "reveal") {
    try {
      await invoke("reveal_in_folder", { path: primary.path });
    } catch (err) {
      showToast(`Couldn't open folder: ${err}`, true);
    }
  } else if (action === "delete") {
    await deleteReactions(targets);
  }
});

window.addEventListener("click", (ev) => {
  if (!ctxMenu.hidden && !ctxMenu.contains(ev.target as Node)) {
    closeContextMenu();
  }
  if (
    !folderPopover.hidden &&
    !folderPopover.contains(ev.target as Node) &&
    ev.target !== folderMoreBtn
  ) {
    closeFolderPopover();
  }
});
grid.addEventListener("scroll", () => {
  closeContextMenu();
  if (!previewKeyActive) hidePreview();
});
window.addEventListener("resize", updateChipOverflowState);

// ---------- drag-and-drop & paste-to-add ----------
getCurrentWebview().onDragDropEvent(async (event) => {
  if (!settings.hidden) return;
  const payload = event.payload;
  if (payload.type === "enter" || payload.type === "over") {
    dropOverlay.hidden = false;
  } else if (payload.type === "leave") {
    dropOverlay.hidden = true;
  } else if (payload.type === "drop") {
    dropOverlay.hidden = true;
    if (!payload.paths.length) return;
    try {
      const imported = await invoke<string[]>("import_reactions", {
        paths: payload.paths,
      });
      if (imported.length > 0) {
        await loadImages(imported[0], true);
        showToast(
          `Added ${imported.length} ${imported.length === 1 ? "reaction" : "reactions"}`
        );
      } else {
        showToast("No supported image files found in drop.");
      }
    } catch (err) {
      showToast(`Import failed: ${err}`, true);
    }
  }
});

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

window.addEventListener("paste", async (ev) => {
  if (!settings.hidden || !modalBackdrop.hidden) return;

  const items = ev.clipboardData?.items;
  if (items) {
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        ev.preventDefault();
        const file = item.getAsFile();
        if (!file) continue;
        const ext = MIME_TO_EXT[item.type] ?? "png";
        try {
          const buf = await file.arrayBuffer();
          const saved = await invoke<string>("import_pasted_bytes", {
            bytes: Array.from(new Uint8Array(buf)),
            ext,
          });
          await loadImages(saved, true);
          showToast("Added pasted reaction");
        } catch (err) {
          showToast(`Paste failed: ${err}`, true);
        }
        return;
      }
    }
  }

  const text = ev.clipboardData?.getData("text/plain") ?? "";
  if (document.activeElement === q && text.length > 0) {
    return; // normal text paste into search box
  }

  if (document.activeElement !== q || text.length === 0) {
    try {
      const saved = await invoke<string>("paste_reaction_from_clipboard");
      ev.preventDefault();
      await loadImages(saved, true);
      showToast("Added pasted reaction");
    } catch (err) {
      if (document.activeElement !== q) {
        showToast(String(err), true);
      }
    }
  }
});

// ---------- sort toggle & selection bar ----------
sortBtn.onclick = async () => {
  const next = SORT_ORDER[(SORT_ORDER.indexOf(sortMode) + 1) % SORT_ORDER.length];
  applySortUi(next);
  await invoke("set_sort_mode", { sortMode: next }).catch(() => {});
  await loadImages(shown[sel]?.path);
  q.focus();
};

selectionCopyBtn.onclick = () => pickMultiple([...multiSel]);
selectionClearBtn.onclick = () => {
  clearMultiSelection();
  q.focus();
};

// ---------- hotkey recording ----------
const MODIFIER_CODES = new Set([
  "ControlLeft",
  "ControlRight",
  "ShiftLeft",
  "ShiftRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
]);
const NAMES: Record<string, string> = {
  ctrl: "Ctrl",
  alt: "Alt",
  shift: "Shift",
  super: "Win",
};
let recording = false;

const pretty = (combo: string) =>
  combo
    .split("+")
    .map((p) =>
      NAMES[p.toLowerCase()] ??
      p.replace(/^Key|^Digit/i, "").replace(/^./, (c) => c.toUpperCase())
    )
    .join(" + ");

function formatHotkeyError(err: unknown): string {
  const msg = String(err ?? "");
  const lower = msg.toLowerCase();
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "That shortcut is already used by another app.";
  }
  if (lower.includes("invalid shortcut")) {
    return "That key combination isn't supported as a global shortcut.";
  }
  return `Couldn't use that shortcut: ${msg}`;
}

function setMsg(el: HTMLElement, text: string, isErr = false) {
  el.textContent = text;
  el.classList.toggle("err", isErr);
}

async function startRecording() {
  recording = true;
  setRecordLabel("Press keys… (Esc cancels)");
  recordBtn.classList.add("recording");
  setMsg(hotkeyMsg, "");
  await invoke("set_hotkey_recording", { recording: true });
}

function endRecordingUi() {
  recording = false;
  setRecordLabel("Change…");
  recordBtn.classList.remove("recording");
}

async function cancelRecording() {
  endRecordingUi();
  await invoke("set_hotkey_recording", { recording: false });
}

recordBtn.onclick = () => (recording ? cancelRecording() : startRecording());

async function handleRecordKey(e: KeyboardEvent) {
  e.preventDefault();
  if (e.code === "Escape") return cancelRecording();
  if (MODIFIER_CODES.has(e.code)) return;

  const mods: string[] = [];
  if (e.ctrlKey) mods.push("ctrl");
  if (e.altKey) mods.push("alt");
  if (e.shiftKey) mods.push("shift");
  if (e.metaKey) mods.push("super");
  if (mods.length === 0) {
    setMsg(hotkeyMsg, "Include at least one of Ctrl, Alt, Shift or Win.", true);
    return;
  }

  const combo = [...mods, e.code].join("+");
  endRecordingUi();
  try {
    await invoke("set_hotkey", { combo });
    hotkeyInput.value = pretty(combo);
    setMsg(hotkeyMsg, "Shortcut saved.");
    checkOnboarding();
  } catch (err) {
    setMsg(hotkeyMsg, formatHotkeyError(err), true);
  }
}

// ---------- settings ----------
async function refreshCacheSummary() {
  try {
    const stats = await invoke<CacheStats>("get_cache_stats");
    cacheSummary.textContent = `${stats.thumb_count} thumbs · ${formatBytes(stats.thumb_bytes)}`;
  } catch {}
}

async function openSettings() {
  closeContextMenu();
  closeFolderPopover();
  hidePreview();
  folderInput.value = await invoke<string>("get_folder");
  folderCount.textContent = `${all.length} ${all.length === 1 ? "image" : "images"}`;
  hotkeyInput.value = pretty(await invoke<string>("get_hotkey"));
  autostartInput.checked = await invoke<boolean>("get_autostart");
  await refreshCacheSummary();
  setMsg(hotkeyMsg, "");
  setMsg(autostartMsg, "");
  mainView.hidden = true;
  settings.hidden = false;
}

function closeSettings() {
  if (recording) cancelRecording();
  settings.hidden = true;
  mainView.hidden = false;
  q.focus();
}

$("gear").onclick = openSettings;
emptySettingsBtn.onclick = openSettings;
$("back").onclick = closeSettings;

emptyClearBtn.onclick = () => {
  q.value = "";
  activeFolder = null;
  renderFolderChips();
  filter();
  q.focus();
};

clearQBtn.onclick = () => {
  q.value = "";
  filter();
  q.focus();
};

$("browse").onclick = async () => {
  await invoke("set_suppress_hide", { value: true });
  try {
    const dir = await open({
      directory: true,
      multiple: false,
      defaultPath: folderInput.value,
    });
    if (typeof dir === "string") {
      await invoke("set_folder", { path: dir });
      folderInput.value = dir;
      activeFolder = null;
      await loadImages(undefined, true);
    }
  } finally {
    await invoke("set_suppress_hide", { value: false });
  }
};

autostartInput.onchange = async () => {
  const wanted = autostartInput.checked;
  try {
    await invoke("set_autostart", { enabled: wanted });
    setMsg(
      autostartMsg,
      wanted ? "Will start with Windows." : "Won't start automatically."
    );
  } catch (err) {
    autostartInput.checked = !wanted; // revert
    setMsg(autostartMsg, `Couldn't change this: ${err}`, true);
  }
};

document.querySelectorAll<HTMLButtonElement>("[data-quality]").forEach((btn) => {
  btn.onclick = async () => {
    const qVal = btn.dataset.quality as UiPreferences["copy_quality"];
    const saved = await invoke<UiPreferences["copy_quality"]>("set_copy_quality", {
      quality: qVal,
    });
    applyCopyQualityUi(saved);
    showToast(`Copy quality: ${saved}`);
  };
});

document.querySelectorAll<HTMLButtonElement>("[data-density]").forEach((btn) => {
  btn.onclick = async () => {
    const dVal = btn.dataset.density as UiPreferences["density"];
    const saved = await invoke<UiPreferences["density"]>("set_density", {
      density: dVal,
    });
    applyDensityUi(saved);
    showToast(`Grid density: ${saved}`);
  };
});

$("clear-thumbs").onclick = async () => {
  const removed = await invoke<number>("clear_thumbnails");
  await refreshCacheSummary();
  await loadImages(undefined, false);
  showToast(`Cleared ${removed} cached thumbnails`);
};

$("clear-usage").onclick = async () => {
  await invoke("clear_usage_history");
  await refreshCacheSummary();
  await loadImages();
  showToast("Usage history cleared");
};

$("reset-size").onclick = async () => {
  await invoke("reset_window_size");
  showToast("Window size reset");
};

// ---------- show / keyboard ----------
async function onShown() {
  closeContextMenu();
  closeFolderPopover();
  if (!modalBackdrop.hidden) closeModal();
  hidePreview();
  dropOverlay.hidden = true;
  if (recording) endRecordingUi();
  closeSettings();
  q.value = "";
  multiSel = [];
  sel = 0;
  await loadPreferences();
  await checkOnboarding();
  await loadImages();
  q.focus();
}

q.addEventListener("input", () => filter());

window.addEventListener("keyup", (e) => {
  if (previewKeyActive && (e.code === "Space" || e.key === "F3")) {
    hidePreview();
  }
});

window.addEventListener("keydown", (e) => {
  if (!modalBackdrop.hidden) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
    }
    return;
  }

  if (!settings.hidden) {
    if (recording) {
      handleRecordKey(e);
      return;
    }
    if (e.key === "Escape") closeSettings();
    return;
  }

  if (!ctxMenu.hidden) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeContextMenu();
    }
    return;
  }

  if (!folderPopover.hidden && e.key === "Escape") {
    e.preventDefault();
    closeFolderPopover();
    return;
  }

  const cols = Math.max(
    1,
    getComputedStyle(grid).gridTemplateColumns.split(" ").length
  );
  const move: Record<string, number> = {
    ArrowRight: 1,
    ArrowLeft: -1,
    ArrowDown: cols,
    ArrowUp: -cols,
  };

  if (e.key in move && shown.length > 0) {
    e.preventDefault();
    hidePreview();
    sel = Math.max(0, Math.min(shown.length - 1, sel + move[e.key]));
    syncSelection();
  } else if (e.key === "Enter") {
    if (multiSel.length > 0) {
      e.preventDefault();
      pickMultiple([...multiSel]);
    } else if (shown[sel]) {
      pick(shown[sel], grid.children[sel], e.shiftKey);
    }
  } else if (e.ctrlKey && e.key.toLowerCase() === "d" && shown[sel]) {
    e.preventDefault();
    toggleFavorite(shown[sel]); // Ctrl+D favorites the highlighted card
  } else if (
    (e.code === "Space" && document.activeElement !== q) ||
    e.key === "F3"
  ) {
    if (shown[sel]) {
      e.preventDefault();
      previewKeyActive = true;
      showPreview(shown[sel], grid.children[sel]);
    }
  } else if (
    (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) &&
    shown[sel]
  ) {
    e.preventDefault();
    const rect = grid.children[sel]?.getBoundingClientRect();
    if (rect) {
      openContextMenu(
        shown[sel],
        rect.left + rect.width / 2,
        rect.top + rect.height / 2
      );
    }
  } else if (e.key === "Escape") {
    if (multiSel.length > 0) {
      clearMultiSelection();
    } else if (q.value.length > 0 || activeFolder !== null) {
      q.value = "";
      activeFolder = null;
      renderFolderChips();
      filter();
    } else {
      invoke("hide_picker");
    }
  }
});

listen("picker-shown", onShown);
listen("open-settings", openSettings);
listen("reactions-updated", () => {
  const currentPath = shown[sel]?.path;
  loadImages(currentPath);
});
getCurrentWindow().onFocusChanged(({ payload }) => {
  if (payload && settings.hidden && ctxMenu.hidden && modalBackdrop.hidden) {
    q.focus();
  }
});

onShown();
