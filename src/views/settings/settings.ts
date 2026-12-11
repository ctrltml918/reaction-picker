import { store } from "../../core/store";
import { api } from "../../core/tauri";
import { applyAppearanceToDocument } from "../../core/theme";
import { cancelHotkeyRecording } from "../../core/hotkey-recorder";
import type { Preferences, SettingsCategory } from "../../core/types";

let onCloseSettingsCb: (() => void) | null = null;
let onHotkeyChangedCb: (() => void) | null = null;

// Promise queue for serializing preference updates
let prefsWriteQueue: Promise<unknown> = Promise.resolve();

export async function updateSettingsPreferences(patch: Partial<Preferences>) {
  // Queue this update after any pending writes
  const task = prefsWriteQueue.then(async () => {
    // Read fresh preferences at execution time (after prior queued writes resolved)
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
  });

  prefsWriteQueue = task.catch(() => {}); // suppress rejections to keep queue flowing
  return task;
}

export async function openSettings(category?: SettingsCategory) {
  if (category) {
    store.set({ settingsCategory: category });
  }
  store.set({ view: "settings", settingsQuery: "" });
}

export async function closeSettings() {
  await cancelHotkeyRecording();
  if (store.get().view === "settings") {
    store.set({ view: "picker" });
    onCloseSettingsCb?.();
  }
}

export function initSettingsView(opts: {
  onClose: () => void;
  onHotkeyChanged: () => void;
}) {
  onCloseSettingsCb = opts.onClose;
  onHotkeyChangedCb = opts.onHotkeyChanged;
}

export function notifyHotkeyChanged() {
  onHotkeyChangedCb?.();
}
