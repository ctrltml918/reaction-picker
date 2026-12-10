import { openJsonImportModal } from "../../components/dialog";
import { setTooltip } from "../../components/tooltip";
import { store } from "../../core/store";
import { api } from "../../core/tauri";
import { applyAppearanceToDocument } from "../../core/theme";
import { showToast } from "../../core/toast";
import { Preferences, SettingsCategory } from "../../core/types";
import { syncThemeButtonIcon } from "../picker/commandbar";
import { loadImages } from "../picker/picker";
import { renderAboutCards } from "./cards/about";
import { renderAdvancedCards } from "./cards/advanced";
import { renderAppearanceCards } from "./cards/appearance";
import { renderCopyCards } from "./cards/copy";
import { renderGeneralCards } from "./cards/general";
import { renderGridCards } from "./cards/grid";
import { renderLibraryCards } from "./cards/library";
import {
  cancelHotkeyRecording,
  renderShortcutsCards,
} from "./cards/shortcuts";
import { renderWidgetCards } from "./cards/widget";
import { renderAutoTagCards } from "./cards/autotag";
import { renderSettingsNav, SETTINGS_CATEGORIES } from "./nav";

let onCloseSettingsCb: (() => void) | null = null;
let onHotkeyChangedCb: (() => void) | null = null;

async function applyAndPersistPrefs(patch: Partial<Preferences>) {
  const prev = store.get().preferences;
  const next: Preferences = {
    ...prev,
    ...patch,
    formats: {
      ...prev.formats,
      ...(patch.formats ?? {}),
    },
  };
  const saved = await api.setPreferences(next);
  store.set({ preferences: saved });
  applyAppearanceToDocument(saved, store.get().systemAppearance);
  syncThemeButtonIcon();

  // Re-render current settings category if dependent controls exist
  if (
    patch.hover_preview !== undefined ||
    patch.accent_mode !== undefined ||
    patch.theme_mode !== undefined ||
    patch.grid_layout !== undefined
  ) {
    await renderSettingsContent();
  }
}

async function renderCategoryCards(
  cat: SettingsCategory
): Promise<HTMLElement[]> {
  const prefs = store.get().preferences;
  const onLibChanged = async () => {
    try {
      await loadImages(undefined, true);
    } catch (err) {
      showToast(`Failed to reload reactions: ${err}`, true);
    }
  };

  switch (cat) {
    case "general":
      return renderGeneralCards(prefs, applyAndPersistPrefs);
    case "appearance":
      return renderAppearanceCards(prefs, applyAndPersistPrefs);
    case "library":
      return renderLibraryCards(prefs, applyAndPersistPrefs, onLibChanged);
    case "grid":
      return renderGridCards(prefs, applyAndPersistPrefs);
    case "copy":
      return renderCopyCards(prefs, applyAndPersistPrefs);
    case "shortcuts":
      return renderShortcutsCards(prefs, applyAndPersistPrefs, () =>
        onHotkeyChangedCb?.()
      );
    case "widget":
      return renderWidgetCards(prefs, applyAndPersistPrefs);
    case "autotag":
      return renderAutoTagCards(prefs, applyAndPersistPrefs);
    case "advanced":
      return renderAdvancedCards(prefs, applyAndPersistPrefs, onLibChanged);
    case "about":
      return renderAboutCards();
    default:
      return [];
  }
}

export async function renderSettingsContent() {
  const { settingsCategory, settingsQuery } = store.get();
  const body = document.getElementById("settings-content")!;
  const query = settingsQuery.trim().toLowerCase();

  // Indev branch banner
  const banner = document.createElement("div");
  banner.className = "indev-banner";
  banner.innerHTML = `
    <span data-icon="warning"></span>
    <strong>Development build (indev branch)</strong>
    <span>This is an in-development branch. Bugs are expected — features may be incomplete or unstable.</span>
  `;
  body.appendChild(banner);

  renderSettingsNav(settingsCategory, query.length > 0, async (cat) => {
    store.set({ settingsCategory: cat, settingsQuery: "" });
    const searchInput = document.getElementById("settings-search") as HTMLInputElement;
    if (searchInput) searchInput.value = "";
    await renderSettingsContent();
  });

  if (!query) {
    const catMeta = SETTINGS_CATEGORIES.find((c) => c.id === settingsCategory)!;
    const heading = document.createElement("h2");
    heading.className = "settings-cat-heading";
    heading.textContent = catMeta.label;
    const cards = await renderCategoryCards(settingsCategory);
    body.replaceChildren(heading, ...cards);
    return;
  }

  // Search across all categories
  const nodes: HTMLElement[] = [];
  for (const cat of SETTINGS_CATEGORIES) {
    const cards = await renderCategoryCards(cat.id);
    const matches = cards.filter((c) => {
      const txt = c.dataset.searchText ?? "";
      return txt.includes(query);
    });
    if (matches.length > 0) {
      const heading = document.createElement("h2");
      heading.className = "settings-cat-heading";
      heading.textContent = cat.label;
      nodes.push(heading, ...matches);
    }
  }

  if (nodes.length === 0) {
    const empty = document.createElement("div");
    empty.className = "settings-empty";
    empty.textContent = `No settings match "${settingsQuery}".`;
    body.replaceChildren(empty);
  } else {
    body.replaceChildren(...nodes);
  }
}

export async function openSettings(category?: SettingsCategory) {
  if (category) {
    store.set({ settingsCategory: category });
  }
  store.set({ view: "settings", settingsQuery: "" });
  const searchInput = document.getElementById("settings-search") as HTMLInputElement;
  if (searchInput) searchInput.value = "";
  document.getElementById("main-view")!.hidden = true;
  document.getElementById("settings")!.hidden = false;
  await renderSettingsContent();
}

export async function closeSettings() {
  await cancelHotkeyRecording();
  if (store.get().view === "settings") {
    store.set({ view: "picker" });
    document.getElementById("settings")!.hidden = true;
    document.getElementById("main-view")!.hidden = false;
    onCloseSettingsCb?.();
  }
}

export function initSettingsView(opts: {
  onClose: () => void;
  onHotkeyChanged: () => void;
}) {
  onCloseSettingsCb = opts.onClose;
  onHotkeyChangedCb = opts.onHotkeyChanged;

  const backBtn = document.getElementById("back") as HTMLButtonElement;
  const searchInput = document.getElementById("settings-search") as HTMLInputElement;
  const resetBtn = document.getElementById("settings-reset") as HTMLButtonElement;
  const exportBtn = document.getElementById("settings-export") as HTMLButtonElement;
  const importBtn = document.getElementById("settings-import") as HTMLButtonElement;

  setTooltip(backBtn, "Back to picker (Esc)");
  backBtn.onclick = () => closeSettings();

  searchInput.addEventListener("input", () => {
    store.set({ settingsQuery: searchInput.value });
    renderSettingsContent();
  });

  resetBtn.onclick = async () => {
    const ok = await api.confirmDialog(
      "Reset all preferences to their default values? Your library folders, favorites, and tags will be kept.",
      "Reset settings"
    );
    if (!ok) return;
    const defaults = await api.resetAllSettings();
    store.set({ preferences: defaults });
    applyAppearanceToDocument(defaults, store.get().systemAppearance);
    syncThemeButtonIcon();
    await renderSettingsContent();
        try {
          await loadImages(undefined, true);
        } catch (err) {
          showToast(`Failed to reload reactions: ${err}`, true);
        }
    showToast("Settings reset to defaults");
  };

  exportBtn.onclick = async () => {
    try {
      const json = await api.exportSettings();
      await navigator.clipboard?.writeText(json).catch(() => {});
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "reaction-picker-settings.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Settings exported (also copied to clipboard)");
    } catch (err) {
      showToast(`Export failed: ${err}`, true);
    }
  };

  importBtn.onclick = () => {
    openJsonImportModal({
      onImport: async (json) => {
        const imported = await api.importSettings(json);
        store.set({ preferences: imported });
        applyAppearanceToDocument(imported, store.get().systemAppearance);
        syncThemeButtonIcon();
        await renderSettingsContent();
          try {
            await loadImages(undefined, true);
          } catch (err) {
            showToast(`Failed to reload reactions: ${err}`, true);
          }
        showToast("Settings imported");
      },
    });
  };

  // Update About page live if update status changes while viewing About
  store.subscribe((state, prev) => {
    if (
      state.view === "settings" &&
      state.settingsCategory === "about" &&
      state.updateStatus !== prev.updateStatus
    ) {
      renderSettingsContent();
    }
  });
}
