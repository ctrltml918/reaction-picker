import { openDropdown } from "../../components/dropdown";
import { openShortcutsCheatSheet } from "../../components/dialog";
import { setTooltip } from "../../components/tooltip";
import { store } from "../../core/store";
import { api } from "../../core/tauri";
import { showToast } from "../../core/toast";
import { setIcon } from "../../icons";

export type CommandBarCallbacks = {
  onSearchChange: () => void;
  onOpenSettings: () => void;
  onRefresh: () => Promise<void>;
  onThemeCycle: () => Promise<void>;
};

export function initCommandBar(callbacks: CommandBarCallbacks) {
  const q = document.getElementById("q") as HTMLInputElement;
  const clearBtn = document.getElementById("clear-q") as HTMLButtonElement;
  const themeBtn = document.getElementById("theme") as HTMLButtonElement;
  const gearBtn = document.getElementById("gear") as HTMLButtonElement;
  const moreBtn = document.getElementById("cmd-more") as HTMLButtonElement;
  const pinBtn = document.getElementById("pin-window") as HTMLButtonElement | null;

  setTooltip(clearBtn, "Clear search");
  setTooltip(gearBtn, "Settings (Ctrl+,)");
  setTooltip(moreBtn, "More options");

  q.addEventListener("input", () => {
    store.set({ query: q.value });
    clearBtn.hidden = q.value.length === 0;
    callbacks.onSearchChange();
  });

  clearBtn.onclick = () => {
    q.value = "";
    clearBtn.hidden = true;
    store.set({ query: "" });
    callbacks.onSearchChange();
    q.focus();
  };

  themeBtn.onclick = () => {
    callbacks.onThemeCycle();
  };

  gearBtn.onclick = () => {
    callbacks.onOpenSettings();
  };

  if (pinBtn) {
    const prefs = store.get().preferences;
    pinBtn.hidden = true;
    pinBtn.classList.toggle("pinned", prefs.auto_pin_window);
    pinBtn.setAttribute("aria-label", prefs.auto_pin_window ? "Unpin window" : "Pin window (keep open after copy)");
    pinBtn.onclick = () => {
      store.set({ preferences: { ...prefs, auto_pin_window: !prefs.auto_pin_window } });
      pinBtn.classList.toggle("pinned", !prefs.auto_pin_window);
      pinBtn.setAttribute("aria-label", !prefs.auto_pin_window ? "Unpin window" : "Pin window (keep open after copy)");
    };
  }

  moreBtn.onclick = (ev) => {
    ev.stopPropagation();
    openDropdown(
      moreBtn,
      [
        {
          type: "item",
          id: "refresh",
          label: "Refresh library",
          icon: "refresh",
        },
        {
          type: "item",
          id: "open-folder",
          label: "Open default folder",
          icon: "folderOpen",
        },
        {
          type: "item",
          id: "shortcuts",
          label: "Keyboard shortcuts",
          icon: "keyboard",
          shortcut: "?",
        },
        { type: "separator" },
        {
          type: "item",
          id: "settings",
          label: "Settings",
          icon: "settings",
          shortcut: "Ctrl+,",
        },
        {
          type: "item",
          id: "quit",
          label: "Quit Reaction Picker",
          icon: "dismiss",
        },
      ],
      async (id) => {
        if (id === "refresh") {
          await callbacks.onRefresh();
          showToast("Library refreshed");
        } else if (id === "open-folder") {
          const def =
            store.get().folders.find((f) => f.is_default_import)?.path ??
            store.get().folders[0]?.path;
          if (def) {
            await api.revealFolderInExplorer(def).catch((e) =>
              showToast(`Couldn't open folder: ${e}`, true)
            );
          }
        } else if (id === "shortcuts") {
          openShortcutsCheatSheet();
        } else if (id === "settings") {
          callbacks.onOpenSettings();
        } else if (id === "quit") {
          await api.quitApp();
        }
      },
      { align: "right", minWidth: 205 }
    );
  };
}

export function syncThemeButtonIcon() {
  const themeBtn = document.getElementById("theme") as HTMLButtonElement | null;
  if (!themeBtn) return;
  const mode = store.get().preferences.theme_mode;
  if (mode === "light") {
    setIcon(themeBtn, "sun", false);
    setTooltip(themeBtn, "Theme: Light (click to cycle)");
    themeBtn.setAttribute("aria-label", "Theme: Light");
  } else if (mode === "dark") {
    setIcon(themeBtn, "moon", false);
    setTooltip(themeBtn, "Theme: Dark (click to cycle)");
    themeBtn.setAttribute("aria-label", "Theme: Dark");
  } else {
    setIcon(themeBtn, "systemTheme", false);
    setTooltip(themeBtn, "Theme: System (click to cycle)");
    themeBtn.setAttribute("aria-label", "Theme: System");
  }
}
