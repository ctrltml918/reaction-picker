import { relaunch } from "@tauri-apps/plugin-process";
import { check, Update } from "@tauri-apps/plugin-updater";
import { store } from "./store";
import { isTauriRuntime } from "./tauri";
import { showToast } from "./toast";

let pendingUpdate: Update | null = null;
let deferredPromptUpdate: Update | null = null;

export async function checkForUpdates(manual = false): Promise<void> {
  if (!isTauriRuntime()) {
    if (manual) {
      store.set({ updateStatus: { state: "up-to-date", checkedAt: Date.now() } });
      showToast("You're on the latest version (preview)");
    }
    return;
  }

  store.set({ updateStatus: { state: "checking" } });
  try {
    const update = await check();
    if (!update) {
      pendingUpdate = null;
      store.set({ updateStatus: { state: "up-to-date", checkedAt: Date.now() } });
      if (manual) showToast("Reaction Picker is up to date");
      return;
    }

    pendingUpdate = update;
    store.set({
      updateStatus: {
        state: "available",
        version: update.version,
        body: update.body ?? undefined,
      },
    });

    if (manual) {
      showToast(`Update v${update.version} available`);
    } else {
      // Never interrupt an active picker session; notify only when user opens settings or picker is idle
      deferredPromptUpdate = update;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    store.set({ updateStatus: { state: "error", message: msg } });
    if (manual) {
      showToast(`Update check failed: ${msg}`, true);
    }
  }
}

export function consumeDeferredUpdateNotice(): Update | null {
  const u = deferredPromptUpdate;
  deferredPromptUpdate = null;
  return u;
}

export async function downloadAndInstallUpdate(): Promise<void> {
  if (!pendingUpdate) return;
  const update = pendingUpdate;
  let downloaded = 0;
  let contentLength = 0;

  store.set({
    updateStatus: { state: "downloading", version: update.version, progress: 0 },
  });

  try {
    await update.downloadAndInstall((event) => {
      if (event.event === "Started") {
        contentLength = event.data.contentLength ?? 0;
      } else if (event.event === "Progress") {
        downloaded += event.data.chunkLength;
        const pct =
          contentLength > 0
            ? Math.min(100, Math.round((downloaded / contentLength) * 100))
            : 50;
        store.set({
          updateStatus: {
            state: "downloading",
            version: update.version,
            progress: pct,
          },
        });
      } else if (event.event === "Finished") {
        store.set({
          updateStatus: { state: "ready", version: update.version },
        });
      }
    });

    store.set({
      updateStatus: { state: "ready", version: update.version },
    });
    showToast(`Update v${update.version} installed — restart to finish`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    store.set({ updateStatus: { state: "error", message: msg } });
    showToast(`Update failed: ${msg}`, true);
  }
}

export async function restartToFinishUpdate(): Promise<void> {
  if (!isTauriRuntime()) return;
  await relaunch();
}
