import { getName, getVersion } from "@tauri-apps/api/app";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { confirm, open, save } from "@tauri-apps/plugin-dialog";
import {
  CacheStats,
  DEFAULT_PREFERENCES,
  LibraryFolderInfo,
  Preferences,
  Reaction,
  SystemAppearance,
} from "./types";

export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>)
  );
}

export function resolveAssetUrl(path: string): string {
  if (!isTauriRuntime() || path.startsWith("data:") || path.startsWith("http")) {
    return path;
  }
  return convertFileSrc(path);
}

// ---------- Browser-preview mock data (only used when running outside Tauri) ----------
function makeMockSvg(bg: string, fg: string, w: number, h: number, label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg}"/><stop offset="100%" stop-color="${fg}"/></linearGradient></defs><rect width="${w}" height="${h}" rx="12" fill="url(#g)"/><text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" fill="#fff" font-family="Segoe UI, sans-serif" font-weight="600" font-size="${Math.round(Math.min(w, h) * 0.16)}">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

let mockPrefs: Preferences = {
  ...DEFAULT_PREFERENCES,
  formats: { ...DEFAULT_PREFERENCES.formats },
};
let mockFolders: LibraryFolderInfo[] = [
  {
    path: "C:\\Users\\Demo\\Pictures\\Reactions",
    name: "Reactions",
    display_name: "Reactions",
    enabled: true,
    exists: true,
    image_count: 8,
    is_default_import: true,
    overlap_warning: null,
  },
  {
    path: "D:\\Memes\\Work",
    name: "Work Memes",
    display_name: "Work Memes",
    enabled: true,
    exists: true,
    image_count: 4,
    is_default_import: false,
    overlap_warning: null,
  },
];
let mockReactions: Reaction[] = [
  {
    name: "cat-jam",
    file_name: "cat-jam.gif",
    root_path: mockFolders[0].path,
    root_name: "Reactions",
    rel_dir: "cats",
    path: makeMockSvg("#2b5876", "#4e4376", 400, 400, "CAT JAM"),
    thumb_path: null,
    width: 400,
    height: 400,
    bytes: 420000,
    is_gif: true,
    favorite: true,
    last_used: Math.floor(Date.now() / 1000) - 120,
    use_count: 24,
    tags: ["music", "vibe", "cat"],
  },
  {
    name: "wide-panoramic-stare",
    file_name: "wide-panoramic-stare.png",
    root_path: mockFolders[0].path,
    root_name: "Reactions",
    rel_dir: "memes",
    path: makeMockSvg("#0f766e", "#14b8a6", 640, 260, "WIDE STARE"),
    thumb_path: null,
    width: 640,
    height: 260,
    bytes: 185000,
    is_gif: false,
    favorite: true,
    last_used: Math.floor(Date.now() / 1000) - 500,
    use_count: 15,
    tags: ["stare", "sus"],
  },
  {
    name: "tall-receipt-scroll",
    file_name: "tall-receipt-scroll.png",
    root_path: mockFolders[0].path,
    root_name: "Reactions",
    rel_dir: "memes",
    path: makeMockSvg("#7c2d12", "#ea580c", 260, 560, "TALL"),
    thumb_path: null,
    width: 260,
    height: 560,
    bytes: 142000,
    is_gif: false,
    favorite: false,
    last_used: Math.floor(Date.now() / 1000) - 1200,
    use_count: 6,
    tags: ["long"],
  },
  {
    name: "approved-stamp",
    file_name: "approved-stamp.webp",
    root_path: mockFolders[1].path,
    root_name: "Work Memes",
    rel_dir: "reviews",
    path: makeMockSvg("#1d4ed8", "#3b82f6", 320, 320, "APPROVED"),
    thumb_path: null,
    width: 320,
    height: 320,
    bytes: 64000,
    is_gif: false,
    favorite: false,
    last_used: Math.floor(Date.now() / 1000) - 3600,
    use_count: 11,
    tags: ["lgtm", "work"],
  },
  {
    name: "mind-blown",
    file_name: "mind-blown.gif",
    root_path: mockFolders[1].path,
    root_name: "Work Memes",
    rel_dir: "",
    path: makeMockSvg("#9333ea", "#ec4899", 480, 270, "MIND BLOWN"),
    thumb_path: null,
    width: 480,
    height: 270,
    bytes: 920000,
    is_gif: true,
    favorite: false,
    last_used: null,
    use_count: 3,
    tags: ["wow"],
  },
  {
    name: "thumbs-up-frog",
    file_name: "thumbs-up-frog.png",
    root_path: mockFolders[0].path,
    root_name: "Reactions",
    rel_dir: "",
    path: makeMockSvg("#15803d", "#22c55e", 300, 300, "NICE"),
    thumb_path: null,
    width: 300,
    height: 300,
    bytes: 95000,
    is_gif: false,
    favorite: false,
    last_used: null,
    use_count: 0,
    tags: ["ok", "happy"],
  },
];
let mockHotkey = "ctrl+shift+space";
let mockAutostart = false;

// ---------- Typed API ----------
export const api = {
  async getAppMeta(): Promise<{ name: string; version: string }> {
    if (!isTauriRuntime()) return { name: "Reaction Picker", version: "1.0.0" };
    const [name, version] = await Promise.all([getName(), getVersion()]);
    return { name, version };
  },

  async getSystemAppearance(): Promise<SystemAppearance> {
    if (!isTauriRuntime()) {
      const dark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
      return { theme: dark ? "dark" : "light", accent: "#0078d4", high_contrast: false };
    }
    return invoke<SystemAppearance>("get_system_appearance_cmd");
  },

  async getPreferences(): Promise<Preferences> {
    if (!isTauriRuntime()) return mockPrefs;
    return invoke<Preferences>("get_preferences");
  },

  async setPreferences(prefs: Preferences): Promise<Preferences> {
    if (!isTauriRuntime()) {
      mockPrefs = prefs;
      return mockPrefs;
    }
    return invoke<Preferences>("set_preferences", { prefs });
  },

  async resetAllSettings(): Promise<Preferences> {
    if (!isTauriRuntime()) {
      mockPrefs = {
        ...DEFAULT_PREFERENCES,
        formats: { ...DEFAULT_PREFERENCES.formats },
      };
      return mockPrefs;
    }
    return invoke<Preferences>("reset_all_settings");
  },

  async exportSettings(): Promise<string> {
    if (!isTauriRuntime()) {
      return JSON.stringify({ schema_version: 2, folders: mockFolders, preferences: mockPrefs }, null, 2);
    }
    return invoke<string>("export_settings");
  },

  async importSettings(json: string): Promise<Preferences> {
    if (!isTauriRuntime()) {
      const parsed = JSON.parse(json);
      mockPrefs = { ...DEFAULT_PREFERENCES, ...(parsed.preferences ?? {}) };
      return mockPrefs;
    }
    return invoke<Preferences>("import_settings", { json });
  },

  async setTheme(theme: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("set_theme", { theme });
  },

  async setSortMode(sortMode: Preferences["sort_mode"]): Promise<string> {
    if (!isTauriRuntime()) {
      mockPrefs.sort_mode = sortMode;
      return sortMode;
    }
    return invoke<string>("set_sort_mode", { sortMode });
  },

  async listReactions(
    forceRescan = false,
    sortMode?: Preferences["sort_mode"]
  ): Promise<Reaction[]> {
    if (!isTauriRuntime()) return [...mockReactions];
    return invoke<Reaction[]>("list_reactions", { forceRescan, sortMode });
  },

  async getLibraryFolders(): Promise<LibraryFolderInfo[]> {
    if (!isTauriRuntime()) return [...mockFolders];
    return invoke<LibraryFolderInfo[]>("get_library_folders");
  },

  async addLibraryFolder(path: string, name?: string): Promise<LibraryFolderInfo[]> {
    if (!isTauriRuntime()) {
      mockFolders.push({
        path,
        name: name ?? null,
        display_name: name || path.split("\\").pop() || path,
        enabled: true,
        exists: true,
        image_count: 0,
        is_default_import: false,
        overlap_warning: null,
      });
      return [...mockFolders];
    }
    return invoke<LibraryFolderInfo[]>("add_library_folder", { path, name: name ?? null });
  },

  async removeLibraryFolder(path: string): Promise<LibraryFolderInfo[]> {
    if (!isTauriRuntime()) {
      mockFolders = mockFolders.filter((f) => f.path !== path);
      return [...mockFolders];
    }
    return invoke<LibraryFolderInfo[]>("remove_library_folder", { path });
  },

  async updateLibraryFolder(
    path: string,
    name: string | null,
    enabled: boolean
  ): Promise<LibraryFolderInfo[]> {
    if (!isTauriRuntime()) {
      mockFolders = mockFolders.map((f) =>
        f.path === path
          ? { ...f, name, display_name: name || f.path.split("\\").pop() || f.path, enabled }
          : f
      );
      return [...mockFolders];
    }
    return invoke<LibraryFolderInfo[]>("update_library_folder", { path, name, enabled });
  },

  async reorderLibraryFolders(paths: string[]): Promise<LibraryFolderInfo[]> {
    if (!isTauriRuntime()) {
      const map = new Map(mockFolders.map((f) => [f.path, f]));
      mockFolders = paths.map((p) => map.get(p)!).filter(Boolean);
      return [...mockFolders];
    }
    return invoke<LibraryFolderInfo[]>("reorder_library_folders", { paths });
  },

  async setDefaultImportFolder(path: string): Promise<LibraryFolderInfo[]> {
    if (!isTauriRuntime()) {
      mockFolders = mockFolders.map((f) => ({
        ...f,
        is_default_import: f.path === path,
      }));
      return [...mockFolders];
    }
    return invoke<LibraryFolderInfo[]>("set_default_import_folder", { path });
  },

  async revealFolderInExplorer(path: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("reveal_folder_in_explorer", { path });
  },

  async toggleFavorite(path: string): Promise<boolean> {
    if (!isTauriRuntime()) {
      const item = mockReactions.find((r) => r.path === path);
      if (item) item.favorite = !item.favorite;
      return item?.favorite ?? false;
    }
    return invoke<boolean>("toggle_favorite", { path });
  },

  async setReactionTags(path: string, tags: string[]): Promise<string[]> {
    if (!isTauriRuntime()) {
      const item = mockReactions.find((r) => r.path === path);
      if (item) item.tags = tags;
      return tags;
    }
    return invoke<string[]>("set_reaction_tags", { path, tags });
  },

  // ---------- Auto-tagging ----------
  async autoTagReaction(path: string): Promise<string[]> {
    if (!isTauriRuntime()) return [];
    return invoke<string[]>("auto_tag_reaction", { path });
  },

  async autoTagAll(): Promise<number> {
    if (!isTauriRuntime()) return 0;
    return invoke<number>("auto_tag_all");
  },

  async copyImage(path: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("copy_image", { path });
  },

  async copyImageAsFile(path: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("copy_image_as_file", { path });
  },

  async copyImagesAsFiles(paths: string[]): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("copy_images_as_files", { paths });
  },

  async pasteLastReaction(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("paste_last_reaction");
  },

  async revealInFolder(path: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("reveal_in_folder", { path });
  },

  async importReactions(paths: string[], targetRoot?: string | null): Promise<string[]> {
    if (!isTauriRuntime()) return [];
    return invoke<string[]>("import_reactions", {
      paths,
      targetRoot: targetRoot ?? null,
    });
  },

  async pasteReactionFromClipboard(targetRoot?: string | null): Promise<string> {
    if (!isTauriRuntime()) throw new Error("Clipboard unavailable in browser preview");
    return invoke<string>("paste_reaction_from_clipboard", {
      targetRoot: targetRoot ?? null,
    });
  },

  async importPastedBytes(
    bytes: number[],
    ext: string,
    targetRoot?: string | null
  ): Promise<string> {
    if (!isTauriRuntime()) throw new Error("Paste import unavailable in browser preview");
    return invoke<string>("import_pasted_bytes", {
      bytes,
      ext,
      targetRoot: targetRoot ?? null,
    });
  },

  async renameReaction(path: string, newName: string): Promise<string> {
    if (!isTauriRuntime()) {
      const item = mockReactions.find((r) => r.path === path);
      if (item) item.name = newName;
      return path;
    }
    return invoke<string>("rename_reaction", { path, newName });
  },

  async deleteReaction(path: string): Promise<void> {
    if (!isTauriRuntime()) {
      mockReactions = mockReactions.filter((r) => r.path !== path);
      return;
    }
    await invoke("delete_reaction", { path });
  },

  async hidePicker(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("hide_picker");
  },

  async setSuppressHide(value: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("set_suppress_hide", { value });
  },

  async getHotkey(): Promise<string> {
    if (!isTauriRuntime()) return mockHotkey;
    return invoke<string>("get_hotkey");
  },

  async setHotkey(combo: string): Promise<void> {
    if (!isTauriRuntime()) {
      mockHotkey = combo;
      return;
    }
    await invoke("set_hotkey", { combo });
  },

  async setHotkeyRecording(recording: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("set_hotkey_recording", { recording });
  },

  async getAutostart(): Promise<boolean> {
    if (!isTauriRuntime()) return mockAutostart;
    return invoke<boolean>("get_autostart");
  },

  async setAutostart(enabled: boolean): Promise<void> {
    if (!isTauriRuntime()) {
      mockAutostart = enabled;
      return;
    }
    await invoke("set_autostart", { enabled });
  },

  async resetWindowSize(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("reset_window_size");
  },

  async getCacheStats(): Promise<CacheStats> {
    if (!isTauriRuntime()) {
      return {
        thumb_count: 14,
        thumb_bytes: 284 * 1024,
        usage_count: 42,
        image_count: mockReactions.length,
        folder_count: mockFolders.filter((f) => f.enabled).length,
        last_scan_ms: 8,
        version: "1.0.0",
      };
    }
    return invoke<CacheStats>("get_cache_stats");
  },

  async clearThumbnails(): Promise<number> {
    if (!isTauriRuntime()) return 14;
    return invoke<number>("clear_thumbnails");
  },

  async rebuildThumbnails(): Promise<number> {
    if (!isTauriRuntime()) return 14;
    return invoke<number>("rebuild_thumbnails");
  },

  async clearUsageHistory(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("clear_usage_history");
  },

  async openConfigDir(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("open_config_dir");
  },

  async openCacheDir(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("open_cache_dir");
  },

  async quitApp(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("quit_app");
  },

  // ---------- Floating widget ----------
  async widgetCreate(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("widget_create");
  },

  async widgetShow(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("widget_show");
  },

  async widgetHide(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("widget_hide");
  },

  async widgetToggle(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("widget_toggle");
  },

  async widgetSetPosition(position: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("widget_set_position", { position });
  },

  async openFolderDialog(defaultPath?: string): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    await api.setSuppressHide(true);
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        defaultPath,
      });
      return typeof selected === "string" ? selected : null;
    } finally {
      await api.setSuppressHide(false);
    }
  },

  async confirmDialog(message: string, title: string): Promise<boolean> {
    if (!isTauriRuntime()) return window.confirm(message);
    await api.setSuppressHide(true);
    try {
      return await confirm(message, { title, kind: "warning" });
    } finally {
      await api.setSuppressHide(false);
    }
  },

  async saveJsonDialog(defaultName: string): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    await api.setSuppressHide(true);
    try {
      return await save({
        defaultPath: defaultName,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
    } finally {
      await api.setSuppressHide(false);
    }
  },

  async listenEvent<T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> {
    if (!isTauriRuntime()) return () => {};
    return listen<T>(event, (ev) => cb(ev.payload));
  },

  onDragDrop(
    cb: (payload: { type: "enter" | "over" | "leave" | "drop"; paths: string[] }) => void
  ) {
    if (!isTauriRuntime()) return Promise.resolve(() => {});
    return getCurrentWebview().onDragDropEvent((event) => {
      const p = event.payload;
      if (p.type === "enter" || p.type === "over") {
        cb({ type: p.type, paths: [] });
      } else if (p.type === "leave") {
        cb({ type: "leave", paths: [] });
      } else if (p.type === "drop") {
        cb({ type: "drop", paths: p.paths });
      }
    });
  },

  onWindowFocusChanged(cb: (focused: boolean) => void) {
    if (!isTauriRuntime()) return Promise.resolve(() => {});
    return getCurrentWindow().onFocusChanged(({ payload }) => cb(payload));
  },
};
