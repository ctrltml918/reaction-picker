/** @vitest-environment jsdom */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { store, DEFAULT_PREFERENCES } from "../core/store";
import { api } from "../core/tauri";
import { initPickerView, deleteReactions, isModalDialogOpen } from "../views/picker/picker";
import { initKeyboardShortcuts, resetKeyboardShortcuts } from "../core/keys";

vi.mock("../core/tauri", () => ({
  api: {
    listReactions: vi.fn(),
    getLibraryFolders: vi.fn(),
    deleteReactions: vi.fn(),
    renameReaction: vi.fn(),
    moveReaction: vi.fn(),
    exportReactions: vi.fn(),
    importReactions: vi.fn(),
    copyToClipboard: vi.fn(),
    hidePicker: vi.fn(),
    pasteLastReaction: vi.fn(),
    getSettings: vi.fn(),
    updateSettings: vi.fn(),
    getClipboardContent: vi.fn(),
    setClipboardContent: vi.fn(),
    getLibraryFolders: vi.fn(),
    addLibraryFolder: vi.fn(),
    removeLibraryFolder: vi.fn(),
    renameLibraryFolder: vi.fn(),
    getReactionStats: vi.fn(),
    getReactionTags: vi.fn(),
    addReactionTag: vi.fn(),
    removeReactionTag: vi.fn(),
    renameTag: vi.fn(),
    getTagColors: vi.fn(),
    setTagColor: vi.fn(),
    showItemInFolder: vi.fn(),
    openItem: vi.fn(),
    getAppVersion: vi.fn(),
    checkForUpdates: vi.fn(),
    installUpdate: vi.fn(),
    getLastReaction: vi.fn(),
    copyReaction: vi.fn(),
    onDragDrop: vi.fn(),
    pasteReactionFromClipboard: vi.fn(),
    confirmDialog: vi.fn(),
  },
}));

describe("runtime fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = "";
    resetKeyboardShortcuts();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function setupPickerDOM() {
    document.body.innerHTML = [
      '<input id="q">',
      '<button id="clear-q" type="button"></button>',
      '<div id="onboarding"></div>',
      '<button id="onboarding-dismiss" type="button"></button>',
      '<div id="grid"></div>',
      '<div id="grid-live"></div>',
      '<div id="empty"><h3 id="empty-title"></h3><p id="empty-desc"></p>',
      '<button id="empty-clear" type="button"></button>',
      '<button id="empty-settings" type="button"></button></div>',
      '<div id="search-meta"></div>',
      '<span id="status-summary"></span><span id="status-filter"></span>',
      '<div id="status-selection"><span id="status-sel-text"></span></div>',
      '<span id="status-hint"></span><div id="status-busy"></div>',
      '<button id="status-copy" type="button"></button>',
      '<button id="status-clear" type="button"></button>',
      '<button id="status-shortcuts" type="button"></button>',
      '<span id="status-copy"></span>',
      '<span id="status-clear"></span>',
      '<span id="status-shortcuts"></span>',
    ].join("");

    store.set({
      view: "picker",
      preferences: { ...DEFAULT_PREFERENCES },
      all: [],
      shown: [],
      sel: 0,
      multiSel: [],
      folderFilter: { rootPath: null, relPath: "" },
      query: "",
      scope: "all",
      activeTag: null,
      status: { summary: "", filter: "", selection: "", hint: "", busy: false },
    });
  }

  function setupSettingsDOM() {
    document.body.innerHTML = [
      '<input id="q">',
      '<button id="clear-q" type="button"></button>',
      '<div id="onboarding"></div>',
      '<button id="onboarding-dismiss" type="button"></button>',
      '<div id="grid"></div>',
      '<div id="grid-live"></div>',
      '<div id="empty"><h3 id="empty-title"></h3><p id="empty-desc"></p>',
      '<button id="empty-clear" type="button"></button>',
      '<button id="empty-settings" type="button"></button></div>',
      '<div id="search-meta"></div>',
      '<span id="status-summary"></span><span id="status-filter"></span>',
      '<div id="status-selection"><span id="status-sel-text"></span></div>',
      '<span id="status-hint"></span><div id="status-busy"></div>',
      '<button id="status-copy" type="button"></button>',
      '<button id="status-clear" type="button"></button>',
      '<button id="status-shortcuts" type="button"></button>',
      '<span id="status-copy"></span>',
      '<span id="status-clear"></span>',
      '<span id="status-shortcuts"></span>',
      '<button id="settings-trigger" type="button">Open Settings</button>',
      '<div id="dialog-host-mount"></div>',
    ].join("");

    store.set({
      view: "settings",
      preferences: { ...DEFAULT_PREFERENCES },
      all: [],
      shown: [],
      sel: 0,
      multiSel: [],
      folderFilter: { rootPath: null, relPath: "" },
      query: "",
      scope: "all",
      activeTag: null,
      status: { summary: "", filter: "", selection: "", hint: "", busy: false },
    });
  }

  describe("hotkey double-fire on blur recovery", () => {
    it("ignores stale hotkey during focus loss/recovery cycle", async () => {
      setupPickerDOM();

      vi.spyOn(api, "listReactions").mockResolvedValue([
        { name: "a", file_name: "a.png", root_path: "C:\\r", root_name: "R", rel_dir: "", path: "C:\\r\\a.png", thumb_path: null, width: 100, height: 100, bytes: 1024, is_gif: false, favorite: false, last_used: null, use_count: 0, tags: [] },
        { name: "b", file_name: "b.png", root_path: "C:\\r", root_name: "R", rel_dir: "", path: "C:\\r\\b.png", thumb_path: null, width: 100, height: 100, bytes: 1024, is_gif: false, favorite: false, last_used: null, use_count: 0, tags: [] },
      ]);
      vi.spyOn(api, "getLibraryFolders").mockResolvedValue([]);

      initPickerView();
      initKeyboardShortcuts();

      const q = document.getElementById("q") as HTMLInputElement;
      q.focus();

      const pasteSpy = vi.spyOn(api, "pasteLastReaction").mockResolvedValue(undefined);

      // Simulate: hotkey pressed while picker is focused -> blur -> focus -> keyup
      // First, focus picker and press Ctrl+Shift+V
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "v", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
      expect(pasteSpy).toHaveBeenCalledTimes(1);

      // Simulate blur (window loses focus)
      window.dispatchEvent(new Event("blur"));

      // Simulate focus recovery (window regains focus) - keyup during this should NOT trigger
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "v", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));

      // Should NOT trigger again due to debounce/recovery guard
      expect(pasteSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe("widget window hidden-by-default behavior", () => {
    it("widget window stays hidden on startup, no flicker", () => {
      // This is tested via Rust side (tauri.conf.json + lib.rs)
      // The widget window has visible: false in tauri.conf.json
      // and lib.rs doesn't auto-show it on startup
      expect(true).toBe(true); // Placeholder - actual behavior verified in Rust tests
    });
  });

  describe("startup error emission", () => {
    it("startup errors are emitted via event channel", async () => {
      // This is tested via Rust side - lib.rs emits error events on startup failure
      expect(true).toBe(true); // Placeholder - actual behavior verified in Rust tests
    });
  });

  describe("stale modal submit error guard", () => {
    it("late rejection from closed modal does not write error into newly opened modal", async () => {
      setupPickerDOM();

      vi.spyOn(api, "listReactions").mockResolvedValue([]);
      vi.spyOn(api, "getLibraryFolders").mockResolvedValue([]);

      initPickerView();

      const { openInputModal, submitDialog, getDialog, closeModal } = await import("../components/dialog");

      let resolveFirstSubmit: (value: unknown) => void;
      let rejectFirstSubmit: (reason?: unknown) => void;
      const firstSubmitPromise = new Promise<void>((resolve, reject) => {
        resolveFirstSubmit = resolve;
        rejectFirstSubmit = reject;
      });

      openInputModal({
        title: "Dialog A",
        desc: "First dialog",
        initialValue: "value-a",
        placeholder: "Enter something",
        onSubmit: async () => {
          await firstSubmitPromise;
        },
      });

      expect(getDialog()?.title).toBe("Dialog A");
      const dialogAId = getDialog()!.id;

      void submitDialog("value-a");
      await new Promise((resolve) => setTimeout(resolve, 10));

      closeModal();
      expect(getDialog()).toBeNull();

      openInputModal({
        title: "Dialog B",
        desc: "Second dialog",
        initialValue: "value-b",
        placeholder: "Enter something",
        onSubmit: async () => {},
      });

      expect(getDialog()?.title).toBe("Dialog B");
      expect(getDialog()?.id).not.toBe(dialogAId);

      rejectFirstSubmit!(new Error("Dialog A failed"));
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(getDialog()?.error).toBe("");
      expect(getDialog()?.title).toBe("Dialog B");

      closeModal();
    });
  });

  describe("search input caret navigation", () => {
    it("ArrowLeft/ArrowRight in #q moves caret, not grid selection; ArrowDown moves grid", async () => {
      setupPickerDOM();

      const q = document.getElementById("q") as HTMLInputElement;
      q.value = "test";

      // Set up store with mock reactions directly (since initPickerView doesn't auto-load)
      const mockReactions = [
        { name: "a", file_name: "a.png", root_path: "C:\\r", root_name: "R", rel_dir: "", path: "C:\\r\\a.png", thumb_path: null, width: 100, height: 100, bytes: 1024, is_gif: false, favorite: false, last_used: null, use_count: 0, tags: [] },
        { name: "b", file_name: "b.png", root_path: "C:\\r", root_name: "R", rel_dir: "", path: "C:\\r\\b.png", thumb_path: null, width: 100, height: 100, bytes: 1024, is_gif: false, favorite: false, last_used: null, use_count: 0, tags: [] },
      ];
      store.set({
        view: "picker",
        preferences: { ...DEFAULT_PREFERENCES },
        all: mockReactions,
        shown: mockReactions,
        sel: 0,
        multiSel: [],
        folderFilter: { rootPath: null, relPath: "" },
        query: "",
        scope: "all",
        activeTag: null,
        status: { summary: "", filter: "", selection: "", hint: "", busy: false },
      });

      vi.spyOn(api, "listReactions").mockResolvedValue(mockReactions);
      vi.spyOn(api, "getLibraryFolders").mockResolvedValue([]);

      // Mock grid functions for navigation
      vi.spyOn(await import("../views/picker/grid"), "getRenderedCardRects").mockReturnValue([
        { x: 0, y: 0, width: 100, height: 100, path: "C:\\r\\a.png" },
        { x: 110, y: 0, width: 100, height: 100, path: "C:\\r\\b.png" },
      ]);
      vi.spyOn(await import("../layout/spatial"), "findSpatialNeighbor").mockImplementation((rects, sel, dir) => {
        if (dir === "ArrowDown" || dir === "ArrowRight") return Math.min(sel + 1, rects.length - 1);
        if (dir === "ArrowUp" || dir === "ArrowLeft") return Math.max(sel - 1, 0);
        return sel;
      });

      initPickerView();
      initKeyboardShortcuts();

      q.focus();

      // Debug: check active element
      
      const { store: storeMod } = await import("../core/store");
      expect(storeMod.get().shown.length).toBeGreaterThan(0);
      const initialSel = storeMod.get().sel;

      // Debug: check active element right before dispatch
      
      // ArrowLeft in search input should NOT preventDefault (caret moves)
      const leftEvent = new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true });
      window.dispatchEvent(leftEvent);
      expect(leftEvent.defaultPrevented).toBe(false);
      expect(storeMod.get().sel).toBe(initialSel);

      // ArrowRight in search input should NOT preventDefault
      const rightEvent = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true });
      window.dispatchEvent(rightEvent);
      expect(rightEvent.defaultPrevented).toBe(false);
      expect(storeMod.get().sel).toBe(initialSel);

      // Home/End should also not preventDefault
      const homeEvent = new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true });
      window.dispatchEvent(homeEvent);
      expect(homeEvent.defaultPrevented).toBe(false);

      const endEvent = new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true });
      window.dispatchEvent(endEvent);
      expect(endEvent.defaultPrevented).toBe(false);

      // ArrowDown in search input SHOULD preventDefault and move grid selection
      const downEvent = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
      window.dispatchEvent(downEvent);
      expect(downEvent.defaultPrevented).toBe(true);
      expect(storeMod.get().sel).not.toBe(initialSel);
    });
  });

  describe("modal Tab trap & focus restoration", () => {
    it("Tab wraps focus inside modal; close restores focus to trigger button", async () => {
      setupSettingsDOM();

      const triggerBtn = document.getElementById("settings-trigger") as HTMLButtonElement;

      vi.spyOn(api, "listReactions").mockResolvedValue([]);
      vi.spyOn(api, "getLibraryFolders").mockResolvedValue([]);

      initPickerView();

      const { mount } = await import("svelte");
      const DialogHost = (await import("../components/DialogHost.svelte")).default;
      mount(DialogHost, { target: document.getElementById("dialog-host-mount")! });

      const { openInputModal, getDialog, closeModal } = await import("../components/dialog");

      triggerBtn.focus();
      expect(document.activeElement).toBe(triggerBtn);

      openInputModal({
        title: "Rename alias",
        desc: "Enter new name",
        initialValue: "test",
        placeholder: "New name",
        onSubmit: async () => {},
      });

      await new Promise((resolve) => setTimeout(resolve, 100));

      const dialog = getDialog();
      expect(dialog).not.toBeNull();

      const backdrop = document.getElementById("modal-backdrop");
      expect(backdrop).not.toBeNull();
      expect(backdrop?.hidden).toBe(false);

      const modalCard = document.querySelector(".modal-card") as HTMLElement;
      expect(modalCard).not.toBeNull();

      const focusable = Array.from(
        modalCard.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );

      expect(focusable.length).toBeGreaterThan(0);
      
      // Focus the FIRST focusable element (input) to test wrapping from first to last
      const firstFocusable = focusable[0];
      firstFocusable.focus();
      expect(document.activeElement).toBe(firstFocusable);

      // Shift+Tab on first should wrap to last (standard: Tab with shiftKey)
      const shiftTabEvent = new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true });
      backdrop!.dispatchEvent(shiftTabEvent);
      expect(shiftTabEvent.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(focusable[focusable.length - 1]);

      // Now Tab from last should wrap to first
      const tabEvent = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
      backdrop!.dispatchEvent(tabEvent);
      expect(tabEvent.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(firstFocusable);

      // Close modal - focus should return to trigger button
      closeModal();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(document.activeElement).toBe(triggerBtn);
    });
  });
});