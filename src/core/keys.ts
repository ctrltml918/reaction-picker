import { closeModal, isModalOpen, openShortcutsCheatSheet } from "../components/dialog";
import { closeDropdown, isDropdownOpen } from "../components/dropdown";
import { closeContextMenu, isContextMenuOpen } from "../components/menu";
import { findSpatialNeighbor, NavDirection } from "../layout/spatial";
import { getCardElement, getRenderedCardRects } from "../views/picker/grid";
import {
  clearAllPickerFilters,
  openCardContextMenu,
  pick,
  pickMultiple,
  toggleFavorite,
} from "../views/picker/picker";
import {
  hidePreview,
  isPreviewKeyActive,
  showPreview,
} from "../views/picker/preview";
import { clearMultiSelection } from "../views/picker/selection";
import {
  handleHotkeyRecorderKey,
  isHotkeyRecording,
} from "./hotkey-recorder";
import { closeSettings, openSettings } from "../views/settings/settings";
import { store } from "./store";
import { api } from "./tauri";
import { showToast } from "./toast";

let holdPreviewTimer: number | undefined;
let keydownHandler: ((e: KeyboardEvent) => void) | null = null;
let keyupHandler: ((e: KeyboardEvent) => void) | null = null;

function clearHoldPreviewTimer() {
  if (holdPreviewTimer !== undefined) {
    window.clearTimeout(holdPreviewTimer);
    holdPreviewTimer = undefined;
  }
}

export function resetKeyboardShortcuts() {
  if (keydownHandler) {
    window.removeEventListener("keydown", keydownHandler);
    keydownHandler = null;
  }
  if (keyupHandler) {
    window.removeEventListener("keyup", keyupHandler);
    keyupHandler = null;
  }
}

export function initKeyboardShortcuts() {
  const q = document.getElementById("q") as HTMLInputElement;

  keyupHandler = (e: KeyboardEvent) => {
    if (e.code === "Space" || e.key === "F3") {
      clearHoldPreviewTimer();
      if (isPreviewKeyActive()) {
        hidePreview();
      }
    }
  };
  window.addEventListener("keyup", keyupHandler);

  keydownHandler = (e: KeyboardEvent) => {
    if (isModalOpen()) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
      }
      return;
    }

    if (store.get().view === "settings") {
      if (isHotkeyRecording()) {
        handleHotkeyRecorderKey(e);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closeSettings();
      }
      return;
    }

    if (isContextMenuOpen()) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeContextMenu();
      }
      return;
    }

    if (isDropdownOpen()) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeDropdown();
      }
      return;
    }

    // Ctrl+, opens Settings
    if ((e.ctrlKey || e.metaKey) && e.key === ",") {
      e.preventDefault();
      openSettings();
      return;
    }

    // Ctrl+W closes the picker (standard Windows shortcut)
    if ((e.ctrlKey || e.metaKey) && e.key === "w") {
      e.preventDefault();
      api.hidePicker();
      return;
    }

    // ? opens keyboard cheat sheet when search box is empty or unfocused
    if (e.key === "?" && (document.activeElement !== q || q.value.length === 0)) {
      e.preventDefault();
      openShortcutsCheatSheet();
      return;
    }

    const { shown, sel, multiSel, preferences, query, scope, folderFilter, activeTag } =
      store.get();

    const isArrowKey = e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight";
    const isCaretKey = e.key === "Home" || e.key === "End";
    if ((isArrowKey || isCaretKey) && shown.length > 0) {
      // Allow text caret movement (ArrowLeft/ArrowRight/Home/End) in search input
      // while keeping ArrowUp/ArrowDown for grid navigation.
      if (document.activeElement === q) {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight" || isCaretKey) {
          return; // let input handle caret movement natively
        }
        // ArrowUp/ArrowDown in search input still navigate grid (with Shift for selection)
        if (e.shiftKey) return;
      } else if (e.shiftKey) {
        // Shift + arrows outside search input selects text in input if focused? No, just return
        return;
      }
      e.preventDefault();
      hidePreview();
      const rects = getRenderedCardRects();
      const next = findSpatialNeighbor(rects, sel, e.key as NavDirection);
      store.set({ sel: next });
      return;
    }

    if (e.key === "Enter") {
      if (multiSel.length > 0) {
        e.preventDefault();
        pickMultiple([...multiSel]);
      } else if (shown[sel]) {
        e.preventDefault();
        const defaultAsFile = preferences.default_click_action === "copy_file";
        const asFile = e.shiftKey ? !defaultAsFile : defaultAsFile;
        pick(shown[sel], getCardElement(shown[sel].path), asFile);
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && shown[sel]) {
      e.preventDefault();
      toggleFavorite(shown[sel]);
      return;
    }

    if (((e.code === "Space" && document.activeElement !== q) || e.key === "F3") && shown[sel]) {
      e.preventDefault();
      if (e.repeat) return;
      const target = shown[sel];
      const anchor = getCardElement(target.path);
      const delay = preferences.hold_preview_delay_ms;
      clearHoldPreviewTimer();
      if (delay <= 0) {
        showPreview(target, anchor, true);
      } else {
        holdPreviewTimer = window.setTimeout(() => {
          showPreview(target, anchor, true);
        }, delay);
      }
      return;
    }

    if ((e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && shown[sel]) {
      e.preventDefault();
      const rect = getCardElement(shown[sel].path)?.getBoundingClientRect();
      if (rect) {
        openCardContextMenu(
          shown[sel],
          rect.left + rect.width / 2,
          rect.top + rect.height / 2
        );
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      if (multiSel.length > 0) {
        clearMultiSelection();
      } else if (
        query.length > 0 ||
        scope !== "all" ||
        folderFilter.rootPath !== null ||
        activeTag !== null
      ) {
        clearAllPickerFilters();
      } else {
        api.hidePicker();
      }
    }

    // Ctrl+Shift+V to paste last copied reaction image
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "v") {
      e.preventDefault();
      api.pasteLastReaction().catch((error) =>
        showToast("Paste last reaction failed: " + error, true),
      );
    }
  };
  window.addEventListener("keydown", keydownHandler);
}
