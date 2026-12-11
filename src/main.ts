import { mount } from "svelte";
import App from "./App.svelte";
import { closeModal, isModalOpen } from "./components/dialog";
import { closeDropdown } from "./components/dropdown";
import { closeContextMenu } from "./components/menu";
import DropdownHost from "./components/DropdownHost.svelte";
import { initKeyboardShortcuts } from "./core/keys";
import { store } from "./core/store";
import { setDropOverlayVisible } from "./core/dropOverlay";
import { api } from "./core/tauri";
import { applyAppearanceToDocument } from "./core/theme";
import { showToast } from "./core/toast";
import { SystemAppearance } from "./core/types";
import { checkForUpdates, consumeDeferredUpdateNotice, downloadAndInstallUpdate } from "./core/updater";
import { hydrateIcons } from "./icons";
import { checkOnboarding, initPickerView, loadImages } from "./views/picker/picker";
import { hidePreview } from "./views/picker/preview";
import { setOpenSettingsCallback } from "./views/picker/picker";
import { closeSettings, initSettingsView, openSettings } from "./views/settings/settings";
import appLogoUrl from "./assets/app-logo.png";

mount(App, { target: document.getElementById("app")! });
mount(DropdownHost, { target: document.body });

async function syncAppearanceAndPrefs() {
  const [prefs, sys] = await Promise.all([
    api.getPreferences(),
    api.getSystemAppearance(),
  ]);
  store.set({ preferences: prefs, systemAppearance: sys });
  applyAppearanceToDocument(prefs, sys);
}

async function onPickerShown() {
  closeContextMenu();
  closeDropdown();
  if (isModalOpen()) closeModal();
  hidePreview();
  setDropOverlayVisible(false);
  await closeSettings();

  const q = document.getElementById("q") as HTMLInputElement;
  const clearBtn = document.getElementById("clear-q") as HTMLButtonElement;
  q.value = "";
  clearBtn.hidden = true;
  store.set({
    query: "",
    multiSel: [],
    sel: 0,
  });

  await syncAppearanceAndPrefs();
  await checkOnboarding();
  try {
    await loadImages();
  } catch (err) {
    showToast(`Failed to load reactions: ${err}`, true);
  }
  q.focus();
}

async function bootstrap() {
  const logoImg = document.getElementById("app-logo-img") as HTMLImageElement | null;
  if (logoImg) logoImg.src = appLogoUrl;

  hydrateIcons();

  initPickerView();
  initSettingsView({
    onClose: () => {
      document.getElementById("q")?.focus();
      const deferred = consumeDeferredUpdateNotice();
      if (deferred) {
        showToast(`Update v${deferred.version} available — open Settings → About`);
      }
    },
    onHotkeyChanged: () => {
      checkOnboarding();
    },
  });
  setOpenSettingsCallback(() => {
    openSettings();
  });

  initKeyboardShortcuts();

  await api.listenEvent("picker-shown", () => {
    onPickerShown();
  });

  await api.listenEvent("open-settings", () => {
    openSettings();
  });

  await api.listenEvent("reactions-updated", async () => {
    const currentPath = store.get().shown[store.get().sel]?.path;
      try {
        await loadImages(currentPath);
      } catch (err) {
        showToast(`Failed to reload reactions: ${err}`, true);
      }
  });

  await api.listenEvent<SystemAppearance>("system-appearance-changed", (sys) => {
    store.set({ systemAppearance: sys });
    applyAppearanceToDocument(store.get().preferences, sys);
  });

  await api.listenEvent("paste-last-reaction", () => {
    api.pasteLastReaction().catch((error) =>
      showToast(`Paste last reaction failed: ${error}`, true),
    );
  });

  await api.onWindowFocusChanged((focused) => {
    if (focused && store.get().view === "picker" && !isModalOpen()) {
      document.getElementById("q")?.focus();
    }
  });

  await onPickerShown();
  if (store.get().preferences.widget_enabled) {
    api.widgetCreate().catch((error) => showToast(`Widget failed to start: ${error}`, true));
  }

  // Silent update check 4 seconds after startup if enabled; never interrupts active picker
  window.setTimeout(() => {
    const prefs = store.get().preferences;
    if (prefs.auto_check_updates) {
      checkForUpdates(false).then(() => {
        const st = store.get().updateStatus;
        if (st.state === "available" && store.get().view === "settings") {
          showToast(`Update v${st.version} available in Settings → About`);
        }
      });
    }
  }, 4000);

  // Expose helper for potential toast-triggered install
  (window as unknown as Record<string, unknown>).__installUpdate = downloadAndInstallUpdate;
}

bootstrap();
