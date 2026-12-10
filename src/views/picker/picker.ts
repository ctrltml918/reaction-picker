import {
  openInputModal,
  openShortcutsCheatSheet,
  openTagsModal,
  setModalCloseFocus,
} from "../../components/dialog";
import { closeDropdown } from "../../components/dropdown";
import { closeContextMenu, openContextMenuAt } from "../../components/menu";
import { store } from "../../core/store";
import { api } from "../../core/tauri";
import { applyAppearanceToDocument } from "../../core/theme";
import { showToast } from "../../core/toast";
import { Preferences, Reaction } from "../../core/types";
import { setIcon } from "../../icons";
import { scoreReaction } from "../../fuzzy";
import { initCommandBar, syncThemeButtonIcon } from "./commandbar";
import { initFilters, renderSidebar, syncFilterControls } from "./filters";
import {
  announceLive,
  getCardElement,
  initGridObservers,
  pruneCardCache,
  renderGrid,
  syncGridSelection,
} from "./grid";
import { hidePreview } from "./preview";
import { clearMultiSelection, getActiveImportRoot } from "./selection";

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let openSettingsCallback: (() => void) | null = null;

export function setOpenSettingsCallback(cb: () => void) {
  openSettingsCallback = cb;
}

function getSearchInput(): HTMLInputElement {
  return document.getElementById("q") as HTMLInputElement;
}

function getCardCallbacks() {
  return {
    onPick: (r: Reaction, el: HTMLElement, asFile: boolean) => pick(r, el, asFile),
    onToggleFavorite: (r: Reaction) => toggleFavorite(r),
    onOpenContextMenu: (r: Reaction, x: number, y: number) => openCardContextMenu(r, x, y),
  };
}

export function initSidebarToggle() {
  const sidebar = document.getElementById("picker-sidebar") as HTMLElement;
  const toggleBtn = document.getElementById("sidebar-toggle") as HTMLButtonElement;
  const pinnedBtn = document.querySelector(".pin-window-btn") as HTMLButtonElement | null;

  let isCollapsed = store.get().preferences.sidebar_collapsed;

  function toggleSidebar() {
    isCollapsed = !isCollapsed;
    store.set({ preferences: { ...store.get().preferences, sidebar_collapsed: isCollapsed } });
    sidebar.classList.toggle("collapsed", isCollapsed);
    toggleBtn.setAttribute("aria-expanded", String(!isCollapsed));
    if (pinnedBtn) {
      pinnedBtn.style.display = isCollapsed ? "none" : "flex";
    }
  }

  toggleBtn.onclick = toggleSidebar;

  // Handle window resize to recalculate layout
  window.addEventListener("resize", () => {
    if (isCollapsed) {
      sidebar.style.width = "0";
      sidebar.style.opacity = "0";
      sidebar.style.pointerEvents = "none";
    } else {
      sidebar.style.width = "";
      sidebar.style.opacity = "";
      sidebar.style.pointerEvents = "";
    }
  });
}

function updateEmptyAndMeta() {
  const { all, shown, query, scope, folderFilter, activeTag } = store.get();
  const grid = document.getElementById("grid")!;
  const emptyState = document.getElementById("empty")!;
  const emptyTitle = document.getElementById("empty-title")!;
  const emptyDesc = document.getElementById("empty-desc")!;
  const emptyClearBtn = document.getElementById("empty-clear") as HTMLButtonElement;
  const searchMeta = document.getElementById("search-meta")!;

  const hasFilters =
    query.trim().length > 0 ||
    scope !== "all" ||
    folderFilter.rootPath !== null ||
    activeTag !== null;

  if (query.trim().length > 0) {
    searchMeta.hidden = false;
    searchMeta.textContent = `${shown.length} ${shown.length === 1 ? "match" : "matches"} · sorted by best match`;
  } else if (activeTag) {
    searchMeta.hidden = false;
    searchMeta.textContent = `Filtered by #${activeTag} (${shown.length})`;
  } else {
    searchMeta.hidden = true;
  }

  if (shown.length > 0) {
    emptyState.hidden = true;
    grid.hidden = false;
    return;
  }

  grid.hidden = true;
  emptyState.hidden = false;
  if (all.length === 0) {
    emptyTitle.textContent = "No reactions yet";
    emptyDesc.textContent = "Drop or paste images here, or configure folders in Settings.";
    emptyClearBtn.hidden = true;
  } else if (hasFilters) {
    emptyTitle.textContent = "No matching reactions";
    emptyDesc.textContent = "Try a different keyword or clear the active filter.";
    emptyClearBtn.hidden = false;
  }
}

export function updateStatusBar() {
  const { all, folders, multiSel, folderFilter, scope, activeTag } = store.get();
  const statusSummary = document.getElementById("status-summary")!;
  const statusFilter = document.getElementById("status-filter")!;
  const selWrap = document.getElementById("status-selection")!;
  const selText = document.getElementById("status-sel-text")!;
  const hint = document.getElementById("status-hint")!;

  const enabledFolders = folders.filter((f) => f.enabled).length;
  const favCount = all.filter((r) => r.favorite).length;
  statusSummary.textContent = `${all.length} ${all.length === 1 ? "image" : "images"} · ${enabledFolders} ${enabledFolders === 1 ? "folder" : "folders"} · ${favCount} ${favCount === 1 ? "favorite" : "favorites"}`;

  const filterParts: string[] = [];
  if (scope !== "all") filterParts.push(scope === "favorites" ? "Favorites" : "Recent");
  if (folderFilter.rootPath) {
    const root = folders.find((f) => f.path === folderFilter.rootPath);
    const label = root?.display_name ?? "Folder";
    filterParts.push(folderFilter.relDir ? `${label}/${folderFilter.relDir}` : label);
  }
  if (activeTag) filterParts.push(`#${activeTag}`);

  if (filterParts.length > 0) {
    statusFilter.hidden = false;
    statusFilter.textContent = filterParts.join(" · ");
  } else {
    statusFilter.hidden = true;
  }

  if (multiSel.length > 0) {
    selWrap.hidden = false;
    hint.hidden = true;
    selText.textContent = `${multiSel.length} selected`;
  } else {
    selWrap.hidden = true;
    hint.hidden = false;
  }

  // Update busy indicator
  const busyEl = document.getElementById("status-busy");
  if (busyEl) {
    busyEl.hidden = !store.get().busy;
  }
}

export function applyFilters(keepSelectionOn?: string) {
  const { all, query, scope, folderFilter, activeTag, sel } = store.get();
  const trimmed = query.trim();
  const highlights = new Map<string, number[]>();

  let candidates = all;
  if (scope === "favorites") {
    candidates = candidates.filter((r) => r.favorite);
  } else if (scope === "recent") {
    candidates = candidates.filter((r) => r.last_used !== null);
  }

  if (folderFilter.rootPath !== null) {
    candidates = candidates.filter((r) => r.root_path === folderFilter.rootPath);
    if (folderFilter.relDir !== null) {
      candidates = candidates.filter((r) => r.rel_dir === folderFilter.relDir);
    }
  }

  if (activeTag) {
    candidates = candidates.filter((r) => r.tags.includes(activeTag));
  }

  let nextShown: Reaction[];
  if (trimmed.length > 0) {
    const scored: Array<{ item: Reaction; score: number; index: number }> = [];
    candidates.forEach((item, index) => {
      const m = scoreReaction(trimmed, item.name, item.rel_dir, item.tags, item.root_name);
      if (m !== null) {
        scored.push({ item, score: m.score, index });
        if (m.nameIndices.length > 0) {
          highlights.set(item.path, m.nameIndices);
        }
      }
    });
    scored.sort((a, b) => b.score - a.score || a.index - b.index);
    nextShown = scored.map((e) => e.item);
  } else {
    nextShown = candidates;
  }

  let nextSel = sel;
  if (keepSelectionOn) {
    const idx = nextShown.findIndex((r) => r.path === keepSelectionOn);
    nextSel = idx >= 0 ? idx : 0;
  } else if (trimmed.length > 0) {
    nextSel = 0;
  } else {
    nextSel = Math.max(0, Math.min(sel, Math.max(0, nextShown.length - 1)));
  }

  store.set({
    shown: nextShown,
    matchHighlights: highlights,
    sel: nextSel,
  });

  updateEmptyAndMeta();
  updateStatusBar();
  renderSidebar({
    onFilterChanged: () => applyFilters(),
    onSortChanged: handleSortChange,
  });
  renderGrid(getCardCallbacks(), true);
  announceLive(
    nextShown.length === 0
      ? "No reactions match the current filter."
      : `${nextShown.length} ${nextShown.length === 1 ? "reaction" : "reactions"} shown.`
  );
}

export async function loadImages(keepSelectionOn?: string, forceRescan = false) {
  const sortMode = store.get().preferences.sort_mode;
  const [reactions, folders] = await Promise.all([
    api.listReactions(forceRescan, sortMode),
    api.getLibraryFolders(),
  ]);

  const validPaths = new Set(reactions.map((r) => r.path));
  pruneCardCache(validPaths);

  const nextMulti = store.get().multiSel.filter((p) => validPaths.has(p));
  const ff = store.get().folderFilter;
  const folderStillExists =
    !ff.rootPath || folders.some((f) => f.enabled && f.path === ff.rootPath);

  store.set({
    all: reactions,
    folders,
    multiSel: nextMulti,
    folderFilter: folderStillExists ? ff : { rootPath: null, relDir: null },
  });

  syncFilterControls();
  applyFilters(keepSelectionOn);
}

async function handleSortChange(mode: Preferences["sort_mode"]) {
  const saved = (await api.setSortMode(mode).catch(() => mode)) as Preferences["sort_mode"];
  const prefs = { ...store.get().preferences, sort_mode: saved };
  store.set({ preferences: prefs });
  try {
    await loadImages(store.get().shown[store.get().sel]?.path);
  } catch (err) {
    showToast(`Failed to reload reactions: ${err}`, true);
  }
}

export async function toggleFavorite(r: Reaction) {
  await api.toggleFavorite(r.path);
  try {
    await loadImages(r.path);
  } catch (err) {
    showToast(`Failed to reload reactions: ${err}`, true);
  }
}

async function toggleFavoriteBatch(targets: Reaction[]) {
  const allFav = targets.every((t) => t.favorite);
  for (const item of targets) {
    if (allFav ? item.favorite : !item.favorite) {
      await api.toggleFavorite(item.path);
    }
  }
  try {
    await loadImages(targets[0]?.path);
  } catch (err) {
    showToast(`Failed to reload reactions: ${err}`, true);
  }
  showToast(
    allFav
      ? `Removed ${targets.length} from favorites`
      : `Added ${targets.length} to favorites`
  );
}

export async function pick(r: Reaction, el?: Element, asFile = false) {
  if (store.get().busy) return;
  store.set({ busy: true });
  closeContextMenu();
  hidePreview();
  el?.classList.add("pressed", "copied");
  try {
    await Promise.all([
      asFile ? api.copyImageAsFile(r.path) : api.copyImage(r.path),
      sleep(90),
    ]);
    if (store.get().preferences.copy_and_close) {
      await api.hidePicker();
    } else {
      showToast(`Copied ${r.name}`);
      await loadImages(r.path);
    }
  } catch (err) {
    showToast(`Copy failed: ${err}`, true);
  } finally {
    el?.classList.remove("pressed", "copied");
    store.set({ busy: false });
  }
}

export async function pickMultiple(paths: string[]) {
  if (store.get().busy || paths.length === 0) return;
  store.set({ busy: true });
  closeContextMenu();
  hidePreview();
  const els = paths.map((p) => getCardElement(p)).filter(Boolean) as HTMLElement[];
  els.forEach((el) => el.classList.add("pressed", "copied"));
  try {
    await Promise.all([api.copyImagesAsFiles(paths), sleep(110)]);
    clearMultiSelection();
    if (store.get().preferences.copy_and_close) {
      await api.hidePicker();
    } else {
      showToast(`Copied ${paths.length} files`);
      await loadImages();
    }
  } catch (err) {
    showToast(`Bulk copy failed: ${err}`, true);
  } finally {
    els.forEach((el) => el.classList.remove("pressed", "copied"));
    store.set({ busy: false });
  }
}

async function deleteReactions(targets: Reaction[]) {
  if (targets.length === 0) return;
  closeContextMenu();
  hidePreview();
  const promptText =
    targets.length === 1
      ? `Delete "${targets[0].file_name}" from disk?`
      : `Delete ${targets.length} selected reactions from disk?`;
  const ok = await api.confirmDialog(promptText, "Delete reaction");
  if (!ok) return;

  try {
    for (const item of targets) {
      await api.deleteReaction(item.path);
    }
    const deleted = new Set(targets.map((t) => t.path));
    store.set({
      multiSel: store.get().multiSel.filter((p) => !deleted.has(p)),
    });
    showToast(
      targets.length === 1
        ? `Deleted ${targets[0].file_name}`
        : `Deleted ${targets.length} reactions`
    );
    await loadImages();
  } catch (err) {
    showToast(`Couldn't delete: ${err}`, true);
  }
}

export function openCardContextMenu(r: Reaction, x: number, y: number) {
  const { multiSel, shown, all } = store.get();
  const multiActive = multiSel.length > 1 && multiSel.includes(r.path);
  const targets = multiActive
    ? multiSel
        .map(
          (p) =>
            shown.find((item) => item.path === p) ?? all.find((item) => item.path === p)
        )
        .filter((item): item is Reaction => Boolean(item))
    : [r];

  const isMulti = targets.length > 1;
  const allFav = targets.every((t) => t.favorite);

  openContextMenuAt(
    x,
    y,
    [
      { id: "copy", label: "Copy image", icon: "copy", hidden: isMulti },
      {
        id: "copy-file",
        label: isMulti ? `Copy ${targets.length} as files` : "Copy as file",
        icon: "file",
      },
      {
        id: "favorite",
        label: isMulti
          ? allFav
            ? "Remove all from favorites"
            : "Add all to favorites"
          : r.favorite
          ? "Remove from favorites"
          : "Add to favorites",
        icon: "star",
      },
      { id: "tags", label: "Edit tags…", icon: "tag", hidden: isMulti },
      { id: "rename", label: "Rename…", icon: "edit", hidden: isMulti },
      { id: "reveal", label: "Show in folder", icon: "folderOpen", hidden: isMulti },
      "separator",
      {
        id: "delete",
        label: isMulti ? `Delete ${targets.length} reactions` : "Delete",
        icon: "trash",
        danger: true,
      },
    ],
    async (action) => {
      const primary = targets[0];
      if (action === "copy") {
        await pick(primary, getCardElement(primary.path), false);
      } else if (action === "copy-file") {
        if (targets.length > 1) {
          await pickMultiple(targets.map((t) => t.path));
        } else {
          await pick(primary, getCardElement(primary.path), true);
        }
      } else if (action === "favorite") {
        if (targets.length > 1) {
          await toggleFavoriteBatch(targets);
        } else {
          await toggleFavorite(primary);
        }
      } else if (action === "tags") {
        openTagsModal({
          name: primary.name,
          tags: primary.tags,
          onSave: async (combined) => {
            await api.setReactionTags(primary.path, combined);
            showToast("Tags saved");
            try {
              await loadImages(primary.path);
            } catch (err) {
              showToast(`Failed to reload reactions: ${err}`, true);
            }
          },
        });
      } else if (action === "rename") {
        openInputModal({
          title: "Rename reaction",
          desc: `Enter a new name for "${primary.file_name}" (extension stays the same).`,
          initialValue: primary.name,
          placeholder: "New file name…",
          selectAll: true,
          onSubmit: async (val) => {
            const newPath = await api.renameReaction(primary.path, val);
            showToast("Reaction renamed");
            try {
              await loadImages(newPath, true);
            } catch (err) {
              showToast(`Failed to reload reactions: ${err}`, true);
            }
          },
        });
      } else if (action === "reveal") {
        try {
          await api.revealInFolder(primary.path);
        } catch (err) {
          showToast(`Couldn't open folder: ${err}`, true);
        }
      } else if (action === "delete") {
        await deleteReactions(targets);
      }
    }
  );
}

export async function checkOnboarding() {
  const onboarding = document.getElementById("onboarding")!;
  try {
    if (localStorage.getItem("onboardingDismissed") === "1") {
      onboarding.hidden = true;
      return;
    }
    const hk = await api.getHotkey();
    onboarding.hidden = hk.toLowerCase() !== "ctrl+shift+space";
  } catch {
    onboarding.hidden = true;
  }
}

export function clearAllPickerFilters() {
  const q = getSearchInput();
  const clearBtn = document.getElementById("clear-q") as HTMLButtonElement;
  q.value = "";
  clearBtn.hidden = true;
  store.set({
    query: "",
    scope: "all",
    folderFilter: { rootPath: null, relDir: null },
    activeTag: null,
  });
  syncFilterControls();
  applyFilters();
  q.focus();
}

export function initPickerView() {
  setModalCloseFocus(() => {
    if (store.get().view === "picker") getSearchInput().focus();
  });

  initGridObservers();

  initCommandBar({
    onSearchChange: () => applyFilters(),
    onOpenSettings: () => openSettingsCallback?.(),
    onRefresh: async () => {
      try {
        await loadImages(store.get().shown[store.get().sel]?.path, true);
      } catch (err) {
        showToast(`Failed to refresh library: ${err}`, true);
      }
    },
    onThemeCycle: async () => {
      const order: Array<Preferences["theme_mode"]> = ["system", "dark", "light"];
      const curr = store.get().preferences.theme_mode;
      const next = order[(order.indexOf(curr) + 1) % order.length];
      const nextPrefs = { ...store.get().preferences, theme_mode: next };
      store.set({ preferences: nextPrefs });
      applyAppearanceToDocument(nextPrefs, store.get().systemAppearance);
      syncThemeButtonIcon();
      await api.setTheme(next).catch(() => {});
    },
  });

  initFilters({
    onFilterChanged: () => applyFilters(),
    onSortChanged: handleSortChange,
  });

  // Sidebar toggle
  const sidebar = document.getElementById("picker-sidebar")!;
  const sidebarToggle = document.getElementById("sidebar-toggle")!;
  const sidebarToggleIcon = sidebarToggle.querySelector(".sidebar-toggle-icon") as HTMLElement;

  // Apply initial collapsed state from preferences
  const applySidebarState = (collapsed: boolean) => {
    sidebar.classList.toggle("collapsed", collapsed);
    sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
    // When collapsed, show chevronRight (">") to indicate "open sidebar"
    // When expanded, show chevronLeft ("<") to indicate "close sidebar"
    setIcon(sidebarToggleIcon, collapsed ? "chevronRight" : "chevronLeft");
  };

  applySidebarState(store.get().preferences.sidebar_collapsed);

  sidebarToggle.onclick = async () => {
    const nextCollapsed = !store.get().preferences.sidebar_collapsed;
    const nextPrefs = { ...store.get().preferences, sidebar_collapsed: nextCollapsed };
    store.set({ preferences: nextPrefs });
    applySidebarState(nextCollapsed);
    await api.setPreferences(nextPrefs).catch(() => {});
  };

  document.getElementById("onboarding-dismiss")!.onclick = () => {
    document.getElementById("onboarding")!.hidden = true;
    try {
      localStorage.setItem("onboardingDismissed", "1");
    } catch {}
  };

  document.getElementById("empty-clear")!.onclick = clearAllPickerFilters;
  document.getElementById("empty-settings")!.onclick = () => openSettingsCallback?.();

  document.getElementById("status-copy")!.onclick = () =>
    pickMultiple([...store.get().multiSel]);
  document.getElementById("status-clear")!.onclick = () => {
    clearMultiSelection();
    getSearchInput().focus();
  };
  document.getElementById("status-shortcuts")!.onclick = () => {
    openShortcutsCheatSheet();
  };

  // Re-sync grid selection and status bar whenever selection changes
  store.subscribe((state, prev) => {
    if (state.view === "picker" && (state.sel !== prev.sel || state.multiSel !== prev.multiSel)) {
      syncGridSelection();
      updateStatusBar();
    }
  });

  const grid = document.getElementById("grid")!;
  grid.addEventListener("scroll", () => {
    closeContextMenu();
    closeDropdown();
    hidePreview();
  });

  // Drag-and-drop import (uses active filtered root if one is selected, else default import root)
  const dropOverlay = document.getElementById("drop-overlay")!;
  api.onDragDrop(async (payload) => {
    if (store.get().view !== "picker") return;
    if (payload.type === "enter" || payload.type === "over") {
      dropOverlay.hidden = false;
    } else if (payload.type === "leave") {
      dropOverlay.hidden = true;
    } else if (payload.type === "drop") {
      dropOverlay.hidden = true;
      if (!payload.paths.length) return;
      try {
        const imported = await api.importReactions(payload.paths, getActiveImportRoot());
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

  // Paste-to-add
  window.addEventListener("paste", async (ev) => {
    if (store.get().view !== "picker") return;
    if (!store.get().preferences.paste_to_add) return;
    if (!document.getElementById("modal-backdrop")!.hidden) return;

    const q = getSearchInput();
    const targetRoot = getActiveImportRoot();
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
            const saved = await api.importPastedBytes(
              Array.from(new Uint8Array(buf)),
              ext,
              targetRoot
            );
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
      return;
    }

    if (document.activeElement !== q || text.length === 0) {
      try {
        const saved = await api.pasteReactionFromClipboard(targetRoot);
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
}
