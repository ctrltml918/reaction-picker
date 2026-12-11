/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";
import { store } from "../core/store";
import { api } from "../core/tauri";
import { getToasts } from "../core/toast";
import { DEFAULT_PREFERENCES, Reaction } from "../core/types";
import { deleteReactions, initPickerView, isModalDialogOpen } from "../views/picker/picker";

function makeReaction(name: string): Reaction {
  return {
    name,
    file_name: name + ".png",
    root_path: "C:\\reactions",
    root_name: "Reactions",
    rel_dir: "",
    path: "C:\\reactions\\" + name + ".png",
    thumb_path: null,
    width: 100,
    height: 100,
    bytes: 1024,
    is_gif: false,
    favorite: false,
    last_used: null,
    use_count: 0,
    tags: [],
  };
}

async function flushUntil(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 50 && !condition(); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("paste-to-add modal guard", () => {
  it("does not throw when #modal-backdrop is absent and paste proceeds", async () => {
    const previous = store.get();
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
    ].join("");

    // Guard itself: absent backdrop (the DialogHost closed state) is "not open".
    expect(document.getElementById("modal-backdrop")).toBeNull();
    expect(isModalDialogOpen()).toBe(false);

    const pasteFromClipboard = vi.fn(async () => "C:\\reactions\\pasted.png");
    vi.spyOn(api, "pasteReactionFromClipboard").mockImplementation(pasteFromClipboard);
    vi.spyOn(api, "listReactions").mockResolvedValue([]);
    vi.spyOn(api, "getLibraryFolders").mockResolvedValue([]);

    store.set({
      view: "picker",
      preferences: { ...DEFAULT_PREFERENCES, paste_to_add: true },
    });
    initPickerView();

    const dispatchPaste = () => {
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: { items: [], getData: () => "" },
      });
      window.dispatchEvent(event);
    };

    // No #modal-backdrop in the DOM: the paste handler must reach the
    // clipboard import instead of dereferencing null.
    dispatchPaste();
    await flushUntil(() => pasteFromClipboard.mock.calls.length > 0);
    expect(pasteFromClipboard).toHaveBeenCalledTimes(1);

    // With a modal actually open, paste-to-add stays blocked.
    const backdrop = document.createElement("div");
    backdrop.id = "modal-backdrop";
    document.body.append(backdrop);
    expect(isModalDialogOpen()).toBe(true);
    dispatchPaste();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(pasteFromClipboard).toHaveBeenCalledTimes(1);
    backdrop.remove();

    store.set({
      view: previous.view,
      preferences: previous.preferences,
      all: previous.all,
      shown: previous.shown,
      sel: previous.sel,
      multiSel: previous.multiSel,
      folderFilter: previous.folderFilter,
    });
  });
});

describe("batch delete partial failure", () => {
  it("continues past a rejected deleteReaction and refreshes the grid", async () => {
    const previous = store.get();
    const first = makeReaction("first");
    const locked = makeReaction("locked");
    const third = makeReaction("third");

    const calls: string[] = [];
    vi.spyOn(api, "confirmDialog").mockResolvedValue(true);
    vi.spyOn(api, "deleteReaction").mockImplementation(async (path: string) => {
      calls.push(path);
      if (path === locked.path) throw new Error("file is locked by another program");
    });
    // After the deletions, the library only still contains the locked file.
    vi.spyOn(api, "listReactions").mockResolvedValue([locked]);
    vi.spyOn(api, "getLibraryFolders").mockResolvedValue([]);

    store.set({
      view: "picker",
      preferences: { ...DEFAULT_PREFERENCES },
      all: [first, locked, third],
      shown: [first, locked, third],
      sel: 0,
      multiSel: [first.path, locked.path, third.path],
    });

    await deleteReactions([first, locked, third]);

    // Every item was attempted, including the one after the failure.
    expect(calls).toEqual([first.path, locked.path, third.path]);
    // Grid refreshed: the deleted files are gone, the locked one remains.
    expect(store.get().all.map((r) => r.path)).toEqual([locked.path]);
    expect(store.get().multiSel).toEqual([locked.path]);
    // The failure is reported by name.
    expect(
      getToasts().some((t) => t.isError && t.message.includes("locked.png")),
    ).toBe(true);

    store.set({
      view: previous.view,
      preferences: previous.preferences,
      all: previous.all,
      shown: previous.shown,
      sel: previous.sel,
      multiSel: previous.multiSel,
      folderFilter: previous.folderFilter,
    });
  });
});
