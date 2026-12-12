mod appearance;
mod library;
mod settings;
mod watcher;

use appearance::{apply_window_material, get_system_appearance, SystemAppearance};
use image::{GenericImageView, ImageFormat};
use library::{
    cache_is_valid, cleanup_orphaned_thumbs, detect_overlapping_roots,
    folder_display_name, generate_thumbnail, is_gif_path, is_supported_image, now_unix_secs,
    resolve_import_dest, root_signature, sanitize_file_stem, scan_roots, sort_reactions_by_mode,
    strip_unc_prefix, unique_dest_path, validate_inside_roots, LibraryFolderInfo, Reaction,
    ScanCache, ScannedEntry,
};
use serde::Serialize;
use settings::{
    enabled_root_paths, export_settings_json, import_settings_json, load_settings_from_path,
    migrate_reaction_key, migrate_settings, normalize_copy_quality, normalize_preferences,
    normalize_sort_mode, normalize_tags, record_usage, save_settings_atomic, LibraryFolder,
    Preferences, Settings,
};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex, MutexGuard,
    },
};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;
use watcher::FolderWatcher;

const DEFAULT_HOTKEY: &str = "ctrl+shift+space";
/// Global shortcut that re-pastes the last copied reaction.
const PASTE_LAST_HOTKEY: &str = "ctrl+shift+v";

/// Returns the parsed `Shortcut` for the paste-last (Ctrl+Shift+V) hotkey.
fn paste_last_shortcut() -> Shortcut {
    // Parse the same string form used by `register_hotkey`, so the constant above
    // stays the single source of truth for this shortcut. global-hotkey's
    // `to_string()` returns e.g. "shift+control+KeyV", so never compare by string.
    // If parsing ever fails, fall back to the structural equivalent.
    PASTE_LAST_HOTKEY.parse().unwrap_or_else(|_| {
        use tauri_plugin_global_shortcut::{Code, Modifiers};
        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyV)
    })
}
// Default window size; keep in sync with tauri.conf.json
const WIN_W: f64 = 720.0;
const WIN_H: f64 = 560.0;
const MIN_WIN_W: f64 = 560.0;
const MIN_WIN_H: f64 = 420.0;

struct AppState {
    settings: Mutex<Settings>,
    scan_cache: Mutex<ScanCache>,
    watcher: Mutex<FolderWatcher>,
    suppress_hide: AtomicBool,
    recording: AtomicBool,
    thumb_worker_active: AtomicBool,
    thumbs_swept: AtomicBool,
}

#[derive(Serialize)]
struct CacheStats {
    thumb_count: usize,
    thumb_bytes: u64,
    usage_count: usize,
    image_count: usize,
    folder_count: usize,
    last_scan_ms: u64,
    version: String,
}

// ---------- lock & path helpers ----------

fn lock_settings(state: &AppState) -> MutexGuard<'_, Settings> {
    state.settings.lock().unwrap_or_else(|e| e.into_inner())
}

fn lock_scan_cache(state: &AppState) -> MutexGuard<'_, ScanCache> {
    state.scan_cache.lock().unwrap_or_else(|e| e.into_inner())
}

fn lock_watcher(state: &AppState) -> MutexGuard<'_, FolderWatcher> {
    state.watcher.lock().unwrap_or_else(|e| e.into_inner())
}

fn settings_path(app: &AppHandle) -> PathBuf {
    app.path()
        .app_config_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("reaction-picker-config"))
        .join("settings.json")
}

fn thumbs_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_cache_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("reaction-picker-cache"))
        .join("thumbs")
}

fn default_reactions_folder(app: &AppHandle) -> PathBuf {
    app.path()
        .picture_dir()
        .or_else(|_| app.path().home_dir())
        .unwrap_or_else(|_| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
        .join("Reactions")
}

fn save_settings(app: &AppHandle, s: &Settings) {
    let _ = save_settings_atomic(&settings_path(app), s);
}

fn current_hotkey(app: &AppHandle) -> String {
    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    s.hotkey
        .clone()
        .unwrap_or_else(|| DEFAULT_HOTKEY.to_string())
}

fn allow_folder(app: &AppHandle, folder: &Path) {
    if !folder.as_os_str().is_empty() {
        let _ = app.asset_protocol_scope().allow_directory(folder, true);
    }
}

fn allow_all_roots(app: &AppHandle, folders: &[LibraryFolder]) {
    for f in folders.iter().filter(|f| f.enabled) {
        allow_folder(app, Path::new(&f.path));
    }
    allow_folder(app, &thumbs_dir(app));
}

fn effective_theme_for_prefs(prefs: &Preferences, sys: &SystemAppearance) -> String {
    match prefs.theme_mode.as_str() {
        "light" => "light".to_string(),
        "dark" => "dark".to_string(),
        _ => sys.theme.clone(),
    }
}

fn apply_window_preferences(app: &AppHandle) {
    let (prefs, effective_theme, sys) = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        let sys = get_system_appearance();
        let eff = effective_theme_for_prefs(&s.preferences, &sys);
        (s.preferences.clone(), eff, sys)
    };

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(prefs.always_on_top);
        let _ = win.set_skip_taskbar(!prefs.show_in_taskbar);
        apply_window_material(
            &win,
            &prefs.backdrop_material,
            &effective_theme,
            prefs.backdrop_opacity,
            sys.high_contrast,
        );
    }
}

fn sync_folder_watchers(app: &AppHandle) {
    let (enabled, roots) = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        (s.preferences.watch_folders, enabled_root_paths(&s))
    };

    let state = app.state::<AppState>();
    let mut watcher = lock_watcher(&state);
    let handle = app.clone();
    watcher.sync(enabled, roots, move || {
        invalidate_scan_cache(&handle);
        let _ = handle.emit("reactions-updated", ());
    });
}

// ---------- scan & thumbnails ----------

fn invalidate_scan_cache(app: &AppHandle) {
    let state = app.state::<AppState>();
    let mut cache = lock_scan_cache(&state);
    cache.dirty = true;
}

fn get_scanned_entries(app: &AppHandle) -> Vec<ScannedEntry> {
    let (folders, formats) = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        (s.folders.clone(), s.preferences.formats.clone())
    };

    let state = app.state::<AppState>();
    let mut dims_memo = {
        let cache = lock_scan_cache(&state);
        if cache_is_valid(&cache, &folders, &formats) {
            return cache.entries.clone();
        }
        cache.dims_memo.clone()
    };

    let (entries, dir_mtimes, elapsed_ms) = scan_roots(&folders, &formats, &mut dims_memo);

    let mut cache = lock_scan_cache(&state);
    cache.root_signature = root_signature(&folders);
    cache.formats = formats;
    cache.entries = entries.clone();
    cache.dir_mtimes = dir_mtimes;
    cache.dims_memo = dims_memo;
    cache.last_scan_ms = elapsed_ms;
    cache.dirty = false;
    entries
}

fn spawn_thumbnail_worker(app: AppHandle, entries: Vec<ScannedEntry>) {
    let tdir = thumbs_dir(&app);
    let valid_keys: HashSet<String> = entries
        .iter()
        .filter_map(|e| e.thumb_key.clone())
        .collect();

    let pending: Vec<(PathBuf, PathBuf)> = entries
        .into_iter()
        .filter_map(|e| {
            let key = e.thumb_key?;
            let dest = tdir.join(key);
            if dest.exists() {
                None
            } else {
                Some((PathBuf::from(e.path), dest))
            }
        })
        .collect();

    let state = app.state::<AppState>();
    if !state.thumbs_swept.swap(true, Ordering::SeqCst) {
        cleanup_orphaned_thumbs(&tdir, &valid_keys);
    }

    if pending.is_empty() {
        return;
    }

    if state
        .thumb_worker_active
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return;
    }

    std::thread::spawn(move || {
        let _ = fs::create_dir_all(&tdir);
        let mut generated_any = false;

        for (src, dest) in pending {
            if generate_thumbnail(&src, &dest) {
                generated_any = true;
            }
        }

        app.state::<AppState>()
            .thumb_worker_active
            .store(false, Ordering::SeqCst);

        if generated_any {
            let _ = app.emit("reactions-updated", ());
        }
    });
}

fn build_folder_info_list(app: &AppHandle, entries: &[ScannedEntry]) -> Vec<LibraryFolderInfo> {
    let state = app.state::<AppState>();
    let s = lock_settings(&state);

    let mut counts: HashMap<String, usize> = HashMap::new();
    for entry in entries {
        *counts.entry(entry.root_path.clone()).or_insert(0) += 1;
    }

    let warnings = detect_overlapping_roots(&s.folders);
    let default_import = s.default_import_folder.as_deref();

    s.folders
        .iter()
        .enumerate()
        .map(|(i, f)| LibraryFolderInfo {
            path: f.path.clone(),
            name: f.name.clone(),
            display_name: folder_display_name(f),
            enabled: f.enabled,
            exists: Path::new(&f.path).is_dir(),
            image_count: counts.get(&f.path).copied().unwrap_or(0),
            is_default_import: default_import
                .is_some_and(|d| d.eq_ignore_ascii_case(&f.path)),
            overlap_warning: warnings.get(&i).cloned(),
        })
        .collect()
}

// ---------- hotkey ----------

fn register_hotkey(app: &AppHandle, combo: &str) -> Result<(), String> {
    let sc: Shortcut = combo
        .parse()
        .map_err(|e| format!("invalid shortcut: {e}"))?;
    app.global_shortcut()
        .register(sc)
        .map_err(|e| e.to_string())
}

/// Registers both the main hotkey and the paste-last hotkey.
/// Returns a tuple of (main_result, paste_last_result) so callers can handle partial failures.
fn register_all_hotkeys(app: &AppHandle, main_combo: &str) -> (Result<(), String>, Result<(), String>) {
    let main_result = register_hotkey(app, main_combo);
    let paste_last_result = app.global_shortcut().register(paste_last_shortcut()).map_err(|e| e.to_string());
    (main_result, paste_last_result)
}

#[tauri::command]
fn get_hotkey(app: AppHandle) -> String {
    current_hotkey(&app)
}

#[tauri::command]
fn set_hotkey(app: AppHandle, combo: String) -> Result<(), String> {
    let old = current_hotkey(&app);
    let _ = app.global_shortcut().unregister_all();

    // Register both hotkeys using the shared helper
    let (main_result, paste_result) = register_all_hotkeys(&app, &combo);
    if let Err(e) = main_result {
        // Roll back both hotkeys
        let _ = register_all_hotkeys(&app, &old);
        app.state::<AppState>()
            .recording
            .store(false, Ordering::SeqCst);
        return Err(e);
    }
    if let Err(e) = paste_result {
        // Main succeeded but paste-last failed; roll back both
        let _ = register_all_hotkeys(&app, &old);
        app.state::<AppState>()
            .recording
            .store(false, Ordering::SeqCst);
        return Err(format!("paste-last hotkey registration failed: {e}"));
    }

    let state = app.state::<AppState>();
    state.recording.store(false, Ordering::SeqCst);
    let mut s = lock_settings(&state);
    s.hotkey = Some(combo);
    save_settings(&app, &s);
    Ok(())
}

#[tauri::command]
fn set_hotkey_recording(app: AppHandle, recording: bool) {
    let state = app.state::<AppState>();
    state.recording.store(recording, Ordering::SeqCst);
    let _ = app.global_shortcut().unregister_all();
    if !recording {
        let _ = register_all_hotkeys(&app, &current_hotkey(&app));
    }
}

// ---------- autostart ----------

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|e| e.to_string())
}

// ---------- window positioning & show/hide ----------

pub fn clamp_near_cursor(
    cursor_x: f64,
    cursor_y: f64,
    area_x: i32,
    area_y: i32,
    area_w: u32,
    area_h: u32,
    win_w: f64,
    win_h: f64,
    margin: f64,
) -> (i32, i32) {
    let min_x = area_x as f64 + margin;
    let min_y = area_y as f64 + margin;
    let max_x = (area_x as f64 + area_w as f64 - win_w - margin).max(min_x);
    let max_y = (area_y as f64 + area_h as f64 - win_h - margin).max(min_y);

    let desired_x = cursor_x - win_w / 2.0;
    let desired_y = cursor_y - win_h * 0.18;

    let x = desired_x.clamp(min_x, max_x);
    let y = desired_y.clamp(min_y, max_y);
    (x.round() as i32, y.round() as i32)
}

fn position_window(app: &AppHandle, win: &tauri::WebviewWindow) {
    let (monitor_mode, last_pos) = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        (s.preferences.monitor_mode.clone(), s.last_window_pos)
    };

    if monitor_mode == "last_used" {
        if let Some((lx, ly)) = last_pos {
            if let Ok(Some(_)) = app.monitor_from_point(lx as f64 + 32.0, ly as f64 + 32.0) {
                let _ = win.set_position(PhysicalPosition::new(lx, ly));
                return;
            }
        }
    }

    if monitor_mode == "primary" {
        if let Ok(Some(mon)) = app.primary_monitor() {
            let area = mon.work_area();
            let (win_w, win_h) = win
                .outer_size()
                .map(|sz| (sz.width as i32, sz.height as i32))
                .unwrap_or((WIN_W as i32, WIN_H as i32));
            let x = area.position.x + ((area.size.width as i32 - win_w) / 2).max(0);
            let y = area.position.y + ((area.size.height as i32 - win_h) / 2).max(0);
            let _ = win.set_position(PhysicalPosition::new(x, y));
            return;
        }
    }

    position_near_cursor(app, win);
}

fn position_near_cursor(app: &AppHandle, win: &tauri::WebviewWindow) {
    let placed = (|| -> Option<()> {
        let cursor = app.cursor_position().ok()?;
        let mon = app.monitor_from_point(cursor.x, cursor.y).ok()??;
        let scale = mon.scale_factor();
        let area = mon.work_area();
        let (win_w, win_h) = win
            .outer_size()
            .map(|sz| (sz.width as f64, sz.height as f64))
            .unwrap_or((WIN_W * scale, WIN_H * scale));
        let (x, y) = clamp_near_cursor(
            cursor.x,
            cursor.y,
            area.position.x,
            area.position.y,
            area.size.width,
            area.size.height,
            win_w,
            win_h,
            12.0 * scale,
        );
        win.set_position(PhysicalPosition::new(x, y)).ok()
    })();
    if placed.is_none() {
        let _ = win.center();
    }
}

fn show_picker(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        position_window(app, &win);
        apply_window_preferences(app);
        let _ = win.show();
        let _ = win.set_focus();
        let _ = app.emit("picker-shown", ());
    }
}

fn toggle(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    if win.is_visible().unwrap_or(false) {
        let _ = win.hide();
    } else {
        show_picker(app);
    }
}

// ---------- appearance & preferences commands ----------

#[tauri::command]
fn get_system_appearance_cmd() -> SystemAppearance {
    get_system_appearance()
}

#[tauri::command]
fn get_preferences(app: AppHandle) -> Preferences {
    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    s.preferences.clone()
}

#[tauri::command]
fn set_preferences(app: AppHandle, mut prefs: Preferences) -> Preferences {
    normalize_preferences(&mut prefs);
    let watch_changed = {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        let changed = s.preferences.watch_folders != prefs.watch_folders
            || s.preferences.formats != prefs.formats;
        s.preferences = prefs.clone();
        save_settings(&app, &s);
        changed
    };

    if watch_changed {
        invalidate_scan_cache(&app);
        sync_folder_watchers(&app);
    }
    apply_window_preferences(&app);
    prefs
}

#[tauri::command]
fn reset_all_settings(app: AppHandle) -> Preferences {
    let defaults = Preferences::default();
    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        s.preferences = defaults.clone();
        s.window_size = None;
        save_settings(&app, &s);
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_size(LogicalSize::new(WIN_W, WIN_H));
    }
    invalidate_scan_cache(&app);
    sync_folder_watchers(&app);
    apply_window_preferences(&app);
    defaults
}

#[tauri::command]
fn export_settings(app: AppHandle) -> Result<String, String> {
    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    export_settings_json(&s)
}

#[tauri::command]
fn import_settings(app: AppHandle, json: String) -> Result<Preferences, String> {
    let fallback = default_reactions_folder(&app);
    let (prefs, folders) = {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        import_settings_json(&mut s, &json, &fallback)?;
        save_settings(&app, &s);
        (s.preferences.clone(), s.folders.clone())
    };
    allow_all_roots(&app, &folders);
    invalidate_scan_cache(&app);
    sync_folder_watchers(&app);
    apply_window_preferences(&app);
    Ok(prefs)
}

#[tauri::command]
fn set_theme(app: AppHandle, theme: String) {
    let normalized = match theme.as_str() {
        "light" | "dark" => theme,
        _ => "system".to_string(),
    };
    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        if s.preferences.theme_mode != normalized {
            s.preferences.theme_mode = normalized;
            save_settings(&app, &s);
        }
    }
    apply_window_preferences(&app);
}

#[tauri::command]
fn set_sort_mode(app: AppHandle, sort_mode: String) -> String {
    let normalized = normalize_sort_mode(Some(sort_mode.as_str()));
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    s.preferences.sort_mode = normalized.clone();
    save_settings(&app, &s);
    normalized
}

#[tauri::command]
fn reset_window_size(app: AppHandle) {
    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        s.window_size = None;
        save_settings(&app, &s);
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_size(LogicalSize::new(WIN_W, WIN_H));
        position_window(&app, &win);
    }
}

// ---------- library folder management commands ----------

#[tauri::command]
fn get_library_folders(app: AppHandle) -> Vec<LibraryFolderInfo> {
    let entries = get_scanned_entries(&app);
    build_folder_info_list(&app, &entries)
}

#[tauri::command]
fn add_library_folder(
    app: AppHandle,
    path: String,
    name: Option<String>,
) -> Result<Vec<LibraryFolderInfo>, String> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Err("Selected path is not a folder.".into());
    }
    let canon = fs::canonicalize(&p).unwrap_or_else(|_| p.clone());
    let fallback = default_reactions_folder(&app);

    let folders = {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        let duplicate = s.folders.iter().any(|existing| {
            let ex_canon = fs::canonicalize(&existing.path)
                .unwrap_or_else(|_| PathBuf::from(&existing.path));
            ex_canon == canon || existing.path.eq_ignore_ascii_case(&path)
        });
        if duplicate {
            return Err("That folder is already in your library.".into());
        }
        let clean_name = name
            .map(|n| n.trim().to_string())
            .filter(|n| !n.is_empty());
        s.folders.push(LibraryFolder {
            path: path.clone(),
            name: clean_name,
            enabled: true,
        });
        migrate_settings(&mut s, &fallback);
        save_settings(&app, &s);
        s.folders.clone()
    };

    allow_all_roots(&app, &folders);
    invalidate_scan_cache(&app);
    sync_folder_watchers(&app);
    let entries = get_scanned_entries(&app);
    Ok(build_folder_info_list(&app, &entries))
}

#[tauri::command]
fn remove_library_folder(app: AppHandle, path: String) -> Result<Vec<LibraryFolderInfo>, String> {
    let fallback = default_reactions_folder(&app);
    let folders = {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        if s.folders.len() <= 1 {
            return Err("Keep at least one library folder.".into());
        }
        s.folders.retain(|f| !f.path.eq_ignore_ascii_case(&path));
        if s.default_import_folder
            .as_deref()
            .is_some_and(|d| d.eq_ignore_ascii_case(&path))
        {
            s.default_import_folder = None;
        }
        migrate_settings(&mut s, &fallback);
        save_settings(&app, &s);
        s.folders.clone()
    };

    allow_all_roots(&app, &folders);
    invalidate_scan_cache(&app);
    sync_folder_watchers(&app);
    let entries = get_scanned_entries(&app);
    Ok(build_folder_info_list(&app, &entries))
}

#[tauri::command]
fn update_library_folder(
    app: AppHandle,
    path: String,
    name: Option<String>,
    enabled: bool,
) -> Result<Vec<LibraryFolderInfo>, String> {
    let fallback = default_reactions_folder(&app);
    let folders = {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        let Some(target) = s.folders.iter_mut().find(|f| f.path.eq_ignore_ascii_case(&path)) else {
            return Err("Folder not found in library.".into());
        };
        target.name = name
            .map(|n| n.trim().to_string())
            .filter(|n| !n.is_empty());
        target.enabled = enabled;
        migrate_settings(&mut s, &fallback);
        save_settings(&app, &s);
        s.folders.clone()
    };

    allow_all_roots(&app, &folders);
    invalidate_scan_cache(&app);
    sync_folder_watchers(&app);
    let entries = get_scanned_entries(&app);
    Ok(build_folder_info_list(&app, &entries))
}

#[tauri::command]
fn reorder_library_folders(
    app: AppHandle,
    paths: Vec<String>,
) -> Result<Vec<LibraryFolderInfo>, String> {
    let fallback = default_reactions_folder(&app);
    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        let mut reordered = Vec::with_capacity(s.folders.len());
        for p in paths {
            if let Some(idx) = s.folders.iter().position(|f| f.path.eq_ignore_ascii_case(&p)) {
                reordered.push(s.folders.remove(idx));
            }
        }
        reordered.append(&mut s.folders);
        s.folders = reordered;
        migrate_settings(&mut s, &fallback);
        save_settings(&app, &s);
    }

    invalidate_scan_cache(&app);
    let entries = get_scanned_entries(&app);
    Ok(build_folder_info_list(&app, &entries))
}

#[tauri::command]
fn set_default_import_folder(
    app: AppHandle,
    path: String,
) -> Result<Vec<LibraryFolderInfo>, String> {
    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        let found = s
            .folders
            .iter()
            .find(|f| f.path.eq_ignore_ascii_case(&path))
            .map(|f| f.path.clone());
        let Some(canon_str) = found else {
            return Err("Folder not found in library.".into());
        };
        s.default_import_folder = Some(canon_str);
        save_settings(&app, &s);
    }
    let entries = get_scanned_entries(&app);
    Ok(build_folder_info_list(&app, &entries))
}

#[tauri::command]
fn reveal_folder_in_explorer(app: AppHandle, path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    }
    app.opener()
        .open_path(strip_unc_prefix(&p), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_folder(app: AppHandle) -> String {
    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    s.default_import_folder
        .clone()
        .or_else(|| s.folders.first().map(|f| f.path.clone()))
        .unwrap_or_else(|| default_reactions_folder(&app).to_string_lossy().into_owned())
}

#[tauri::command]
fn set_folder(app: AppHandle, path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Err("not a folder".into());
    }
    let folders = {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        if s.folders.is_empty() {
            s.folders.push(LibraryFolder {
                path: path.clone(),
                name: None,
                enabled: true,
            });
        } else {
            s.folders[0].path = path.clone();
            s.folders[0].enabled = true;
        }
        s.default_import_folder = Some(path);
        save_settings(&app, &s);
        s.folders.clone()
    };
    allow_all_roots(&app, &folders);
    invalidate_scan_cache(&app);
    sync_folder_watchers(&app);
    Ok(())
}

// ---------- reaction commands ----------

#[tauri::command]
fn set_suppress_hide(app: AppHandle, value: bool) {
    app.state::<AppState>()
        .suppress_hide
        .store(value, Ordering::SeqCst);
    if !value {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.set_focus();
        }
    }
}

#[tauri::command]
fn hide_picker(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
}

#[tauri::command]
fn toggle_favorite(app: AppHandle, path: String) -> bool {
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    let now_favorite = match s.favorites.iter().position(|p| p == &path) {
        Some(i) => {
            s.favorites.remove(i);
            false
        }
        None => {
            s.favorites.push(path);
            true
        }
    };
    save_settings(&app, &s);
    now_favorite
}

#[tauri::command]
fn set_reaction_tags(
    app: AppHandle,
    path: String,
    tags: Vec<String>,
) -> Result<Vec<String>, String> {
    let roots = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        enabled_root_paths(&s)
    };
    let _ = validate_inside_roots(&roots, &path)?;
    let normalized = normalize_tags(tags);
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    if normalized.is_empty() {
        s.tags.remove(&path);
    } else {
        s.tags.insert(path, normalized.clone());
    }
    save_settings(&app, &s);
    Ok(normalized)
}

// ---------- auto-tagging commands ----------

#[tauri::command]
fn auto_tag_reaction(app: AppHandle, path: String) -> Result<Vec<String>, String> {
    let roots = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        enabled_root_paths(&s)
    };
    let (_root, file) = validate_inside_roots(&roots, &path)?;
    let confidence = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        s.preferences.auto_tag_confidence
    };

    let suggestions = suggest_tags_for_image(&file, confidence as u32);

    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    if !suggestions.is_empty() {
        let existing = s.tags.get(&path).cloned().unwrap_or_default();
        let merged: Vec<String> = existing
            .iter()
            .chain(suggestions.iter())
            .cloned()
            .collect::<HashSet<String>>()
            .into_iter()
            .collect();
        s.tags.insert(path, merged.clone());
        save_settings(&app, &s);
    }
    Ok(suggestions)
}

#[tauri::command]
fn auto_tag_all(app: AppHandle) -> Result<usize, String> {
    let confidence = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        s.preferences.auto_tag_confidence
    };

    let entries = get_scanned_entries(&app);
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);

    let mut tagged_count = 0usize;
    for entry in entries.iter() {
        if s.tags.contains_key(&entry.path) {
            continue;
        }
        let suggestions = suggest_tags_for_image(Path::new(&entry.path), confidence as u32);
        if !suggestions.is_empty() {
            s.tags.insert(entry.path.clone(), suggestions);
            tagged_count += 1;
        }
    }

    if tagged_count > 0 {
        save_settings(&app, &s);
        invalidate_scan_cache(&app);
        let _ = app.emit("reactions-updated", ());
    }
    Ok(tagged_count)
}

fn suggest_tags_for_image(path: &Path, _confidence: u32) -> Vec<String> {
    let mut tags: Vec<String> = Vec::new();

    let img = match image::open(path) {
        Ok(img) => img,
        Err(_) => return tags,
    };

    let (w, h) = img.dimensions();
    let rgba = img.to_rgba8();

    // Simple heuristic tagging based on image properties
    // Aspect ratio tags
    if w > h * 2 {
        tags.push("wide".to_string());
    } else if h > w * 2 {
        tags.push("tall".to_string());
    } else if (w as f64 / h as f64).abs() < 0.15 {
        tags.push("square".to_string());
    }

    // Dominant color analysis (sample center region)
    let cx = w / 2;
    let cy = h / 2;
    let sample_size = ((w.min(h) / 4).max(1)) as u32;
    let mut r_sum: u32 = 0;
    let mut g_sum: u32 = 0;
    let mut b_sum: u32 = 0;
    let mut count: u32 = 0;

    for y in cy.saturating_sub(sample_size / 2)..(cy + sample_size / 2).min(h) {
        for x in cx.saturating_sub(sample_size / 2)..(cx + sample_size / 2).min(w) {
            let pixel = rgba.get_pixel(x, y);
            r_sum += pixel[0] as u32;
            g_sum += pixel[1] as u32;
            b_sum += pixel[2] as u32;
            count += 1;
        }
    }

    if count > 0 {
        let r_avg = r_sum / count;
        let g_avg = g_sum / count;
        let b_avg = b_sum / count;

        // Color-based tags
        if r_avg > 200 && g_avg < 100 && b_avg < 100 {
            tags.push("red".to_string());
        } else if r_avg < 100 && g_avg > 200 && b_avg < 100 {
            tags.push("green".to_string());
        } else if r_avg < 100 && g_avg < 100 && b_avg > 200 {
            tags.push("blue".to_string());
        } else if r_avg > 200 && g_avg > 200 && b_avg < 100 {
            tags.push("yellow".to_string());
        } else if r_avg > 200 && g_avg < 150 && b_avg > 200 {
            tags.push("purple".to_string());
        } else if r_avg < 80 && g_avg < 80 && b_avg < 80 {
            tags.push("dark".to_string());
        } else if r_avg > 200 && g_avg > 200 && b_avg > 200 {
            tags.push("bright".to_string());
        }
    }

    // Size-based tags
    if w > 1920 || h > 1920 {
        tags.push("high-res".to_string());
    } else if w < 400 && h < 400 {
        tags.push("small".to_string());
    }

    tags
}

#[tauri::command]
fn list_reactions(
    app: AppHandle,
    force_rescan: Option<bool>,
    sort_mode: Option<String>,
) -> Vec<Reaction> {
    if force_rescan.unwrap_or(false) {
        invalidate_scan_cache(&app);
    }

    let entries = get_scanned_entries(&app);
    let tdir = thumbs_dir(&app);

    let (favorites, usage_map, usage_counts, tags_map, active_sort_mode) = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        let mode = sort_mode
            .as_deref()
            .unwrap_or(s.preferences.sort_mode.as_str());
        let norm_mode = normalize_sort_mode(Some(mode));
        (
            s.favorites.iter().cloned().collect::<HashSet<String>>(),
            s.usage.iter().cloned().collect::<HashMap<String, u64>>(),
            s.usage_counts.clone(),
            s.tags.clone(),
            norm_mode,
        )
    };

    let mut items: Vec<Reaction> = entries
        .iter()
        .map(|e| {
            let thumb_path = e
                .thumb_key
                .as_ref()
                .map(|k| tdir.join(k))
                .filter(|p| p.exists())
                .map(|p| p.to_string_lossy().into_owned());
            let last_used = usage_map.get(&e.path).copied();
            let use_count = usage_counts
                .get(&e.path)
                .copied()
                .unwrap_or(if last_used.is_some() { 1 } else { 0 });

            Reaction {
                name: e.name.clone(),
                file_name: e.file_name.clone(),
                root_path: e.root_path.clone(),
                root_name: e.root_name.clone(),
                rel_dir: e.rel_dir.clone(),
                path: e.path.clone(),
                thumb_path,
                width: e.width,
                height: e.height,
                bytes: e.bytes,
                is_gif: e.is_gif,
                favorite: favorites.contains(&e.path),
                last_used,
                use_count,
                tags: tags_map.get(&e.path).cloned().unwrap_or_default(),
            }
        })
        .collect();

    sort_reactions_by_mode(&mut items, now_unix_secs(), &active_sort_mode);
    spawn_thumbnail_worker(app, entries);
    items
}

#[cfg(target_os = "windows")]
fn copy_files_list_to_clipboard(paths: &[String]) -> Result<(), String> {
    use clipboard_win::{raw, Clipboard};
    let refs: Vec<&str> = paths.iter().map(|s| s.as_str()).collect();
    let _clip = Clipboard::new_attempts(10).map_err(|e| e.to_string())?;
    raw::empty().map_err(|e| e.to_string())?;
    raw::set_file_list(&refs).map_err(|e| e.to_string())
}

fn mark_reaction_used(app: &AppHandle, path: &str) {
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    record_usage(&mut s, path, now_unix_secs());
    save_settings(app, &s);
}

fn mark_reactions_used(app: &AppHandle, paths: &[String]) {
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    let now = now_unix_secs();
    for path in paths {
        record_usage(&mut s, path, now);
    }
    save_settings(app, &s);
}

#[tauri::command]
fn copy_image(app: AppHandle, path: String) -> Result<(), String> {
    let (roots, compact, max_edge) = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        (
            enabled_root_paths(&s),
            normalize_copy_quality(Some(s.preferences.copy_quality.as_str())) == "compact",
            s.preferences.compact_max_edge,
        )
    };
    let (_root, file) = validate_inside_roots(&roots, &path)?;

    if is_gif_path(&file) {
        #[cfg(target_os = "windows")]
        {
            let clean = strip_unc_prefix(&file);
            copy_files_list_to_clipboard(&[clean])?;
            mark_reaction_used(&app, &path);
            return Ok(());
        }
    }

    let mut decoded = image::open(&file).map_err(|e| e.to_string())?;
    if compact {
        decoded = decoded.thumbnail(max_edge, max_edge);
    }
    let rgba = decoded.to_rgba8();
    let (w, h) = rgba.dimensions();
    app.clipboard()
        .write_image(&Image::new_owned(rgba.into_raw(), w, h))
        .map_err(|e| e.to_string())?;
    mark_reaction_used(&app, &path);
    
    // Save the last copied reaction path for auto-paste feature
    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        s.preferences.last_copied_reaction_path = Some(path.clone());
        save_settings(&app, &s);
    }
    
    Ok(())
}

#[tauri::command]
fn copy_image_as_file(app: AppHandle, path: String) -> Result<(), String> {
    copy_images_as_files(app, vec![path])
}

#[tauri::command]
fn copy_images_as_files(app: AppHandle, paths: Vec<String>) -> Result<(), String> {
    if paths.is_empty() {
        return Err("no images selected".into());
    }

    let roots = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        enabled_root_paths(&s)
    };

    let mut clean_files = Vec::with_capacity(paths.len());
    for p in &paths {
        let (_root, file) = validate_inside_roots(&roots, p)?;
        clean_files.push(strip_unc_prefix(&file));
    }

    #[cfg(target_os = "windows")]
    {
        copy_files_list_to_clipboard(&clean_files)?;
        mark_reactions_used(&app, &paths);
        
        // Save the last copied reaction path for auto-paste feature
        if let Some(first_path) = paths.first() {
            let state = app.state::<AppState>();
            let mut s = lock_settings(&state);
            s.preferences.last_copied_reaction_path = Some(first_path.clone());
            save_settings(&app, &s);
        }
        
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let first = paths
            .into_iter()
            .next()
            .ok_or_else(|| "no images selected".to_string())?;
        
        // Save the last copied reaction path for auto-paste feature
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        s.preferences.last_copied_reaction_path = Some(first.clone());
        save_settings(&app, &s);
        
        copy_image(app, first)
    }
}

#[tauri::command]
fn paste_last_reaction(app: AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    
    let Some(last_path) = &s.preferences.last_copied_reaction_path else {
        return Err("No reaction has been copied yet".into());
    };
    
    // Validate the path is still accessible
    let roots = enabled_root_paths(&s);
    let (_root, file) = validate_inside_roots(&roots, last_path)?;
    let clean = strip_unc_prefix(&file);
    
    #[cfg(target_os = "windows")]
    {
        copy_files_list_to_clipboard(&[clean])?;
        return Ok(());
    }
    
    #[cfg(not(target_os = "windows"))]
    {
        copy_image(app, last_path.clone())
    }
}

#[tauri::command]
fn reveal_in_folder(app: AppHandle, path: String) -> Result<(), String> {
    let roots = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        enabled_root_paths(&s)
    };
    let (_root, file) = validate_inside_roots(&roots, &path)?;
    let clean = strip_unc_prefix(&file);
    app.opener()
        .reveal_item_in_dir(&clean)
        .map_err(|e| e.to_string())
}

fn import_dest_for_app(app: &AppHandle, target_root: Option<&str>) -> Result<PathBuf, String> {
    let fallback = default_reactions_folder(app);
    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    resolve_import_dest(
        &s.folders,
        s.default_import_folder.as_deref(),
        target_root,
        &fallback,
    )
}

#[tauri::command]
fn import_reactions(
    app: AppHandle,
    paths: Vec<String>,
    target_root: Option<String>,
) -> Result<Vec<String>, String> {
    let dest_dir = import_dest_for_app(&app, target_root.as_deref())?;
    fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
    allow_folder(&app, &dest_dir);

    let mut imported = Vec::new();
    for raw in paths {
        let src = PathBuf::from(&raw);
        if !src.is_file() || !is_supported_image(&src) {
            continue;
        }
        let Some(file_name) = src.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let dest = unique_dest_path(&dest_dir, file_name);
        if fs::copy(&src, &dest).is_ok() {
            imported.push(dest.to_string_lossy().into_owned());
        }
    }

    if !imported.is_empty() {
        invalidate_scan_cache(&app);
    }
    Ok(imported)
}

#[tauri::command]
fn paste_reaction_from_clipboard(
    app: AppHandle,
    target_root: Option<String>,
) -> Result<String, String> {
    let dest_dir = import_dest_for_app(&app, target_root.as_deref())?;
    fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
    allow_folder(&app, &dest_dir);

    let img = app
        .clipboard()
        .read_image()
        .map_err(|_| "No image found on the clipboard.".to_string())?;
    let w = img.width();
    let h = img.height();
    let rgba = img.rgba().to_vec();
    let buf = image::RgbaImage::from_raw(w, h, rgba)
        .ok_or_else(|| "Clipboard image format is unsupported.".to_string())?;

    let dest = unique_dest_path(&dest_dir, "pasted.png");
    buf.save_with_format(&dest, ImageFormat::Png)
        .map_err(|e| e.to_string())?;
    invalidate_scan_cache(&app);
    Ok(dest.to_string_lossy().into_owned())
}

#[tauri::command]
fn import_pasted_bytes(
    app: AppHandle,
    bytes: Vec<u8>,
    ext: String,
    target_root: Option<String>,
) -> Result<String, String> {
    let normalized_ext = ext.trim().trim_start_matches('.').to_ascii_lowercase();
    if !["png", "jpg", "jpeg", "webp", "gif"].contains(&normalized_ext.as_str()) {
        return Err("Unsupported image format.".into());
    }
    let dest_dir = import_dest_for_app(&app, target_root.as_deref())?;
    fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
    allow_folder(&app, &dest_dir);

    let dest = unique_dest_path(&dest_dir, &format!("pasted.{normalized_ext}"));
    fs::write(&dest, &bytes).map_err(|e| e.to_string())?;
    invalidate_scan_cache(&app);
    Ok(dest.to_string_lossy().into_owned())
}

#[tauri::command]
fn rename_reaction(app: AppHandle, path: String, new_name: String) -> Result<String, String> {
    let roots = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        enabled_root_paths(&s)
    };
    let (_root, file) = validate_inside_roots(&roots, &path)?;
    let ext = file.extension().and_then(|e| e.to_str());
    let stem = sanitize_file_stem(&new_name, ext)?;

    let new_file_name = match ext {
        Some(e) if !e.is_empty() => format!("{stem}.{e}"),
        _ => stem,
    };

    let parent_canon = file.parent().ok_or_else(|| "invalid file path".to_string())?;
    let new_file_canon = parent_canon.join(&new_file_name);

    if new_file_canon == file {
        return Ok(path);
    }

    let case_only = file
        .file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.eq_ignore_ascii_case(&new_file_name))
        .unwrap_or(false);
    if !case_only && new_file_canon.exists() {
        return Err("A reaction with that name already exists.".into());
    }

    if let Some(key) = library::thumb_cache_key(Path::new(&path)) {
        let _ = fs::remove_file(thumbs_dir(&app).join(key));
    }

    // On Windows NTFS, case-only renames fail because source and destination
    // resolve to the same file case-insensitively. Use a two-step rename via
    // a temporary filename in the same directory.
    let rename_result = if case_only {
        let temp_name = format!(
            ".rename_tmp_{}_{}{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos(),
            ext.map(|e| format!(".{e}")).unwrap_or_default()
        );
        let temp_path = parent_canon.join(&temp_name);

        // Step 1: rename to temp
        fs::rename(&file, &temp_path).map_err(|e| e.to_string())?;
        // Step 2: rename temp to desired name
        if let Err(e) = fs::rename(&temp_path, &new_file_canon) {
            // Rollback: try to restore original name from temp
            let _ = fs::rename(&temp_path, &file);
            return Err(e.to_string());
        }
        Ok(())
    } else {
        fs::rename(&file, &new_file_canon).map_err(|e| e.to_string())
    };
    rename_result?;

    let new_path = Path::new(&path)
        .parent()
        .map(|p| p.join(&new_file_name))
        .unwrap_or_else(|| PathBuf::from(strip_unc_prefix(&new_file_canon)));
    let new_path_str = new_path.to_string_lossy().into_owned();

    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        migrate_reaction_key(&mut s, &path, &new_path_str);
        save_settings(&app, &s);
    }

    invalidate_scan_cache(&app);
    Ok(new_path_str)
}

#[tauri::command]
fn delete_reaction(app: AppHandle, path: String) -> Result<(), String> {
    let roots = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        enabled_root_paths(&s)
    };
    let (_root, file) = validate_inside_roots(&roots, &path)?;
    if let Some(key) = library::thumb_cache_key(Path::new(&path)) {
        let _ = fs::remove_file(thumbs_dir(&app).join(key));
    }
    fs::remove_file(&file).map_err(|e| e.to_string())?;

    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        s.favorites.retain(|p| p != &path);
        s.usage.retain(|(p, _)| p != &path);
        s.usage_counts.remove(&path);
        s.tags.remove(&path);
        save_settings(&app, &s);
    }
    invalidate_scan_cache(&app);
    Ok(())
}

// ---------- cache, maintenance & diagnostics commands ----------

#[tauri::command]
fn get_cache_stats(app: AppHandle) -> CacheStats {
    let tdir = thumbs_dir(&app);
    let mut thumb_count = 0usize;
    let mut thumb_bytes = 0u64;

    if let Ok(read) = fs::read_dir(&tdir) {
        for entry in read.filter_map(Result::ok) {
            let p = entry.path();
            if p.is_file() {
                thumb_count += 1;
                thumb_bytes += entry.metadata().map(|m| m.len()).unwrap_or(0);
            }
        }
    }

    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    let cache = lock_scan_cache(&state);
    CacheStats {
        thumb_count,
        thumb_bytes,
        usage_count: s.usage.len().max(s.usage_counts.len()),
        image_count: cache.entries.len(),
        folder_count: s.folders.iter().filter(|f| f.enabled).count(),
        last_scan_ms: cache.last_scan_ms,
        version: app.package_info().version.to_string(),
    }
}

#[tauri::command]
fn clear_thumbnails(app: AppHandle) -> usize {
    let tdir = thumbs_dir(&app);
    let mut removed = 0usize;
    if let Ok(read) = fs::read_dir(&tdir) {
        for entry in read.filter_map(Result::ok) {
            let p = entry.path();
            if p.is_file() && fs::remove_file(&p).is_ok() {
                removed += 1;
            }
        }
    }
    removed
}

#[tauri::command]
fn rebuild_thumbnails(app: AppHandle) -> usize {
    let removed = clear_thumbnails(app.clone());
    invalidate_scan_cache(&app);
    let entries = get_scanned_entries(&app);
    spawn_thumbnail_worker(app, entries);
    removed
}

#[tauri::command]
fn clear_usage_history(app: AppHandle) {
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    s.usage.clear();
    s.usage_counts.clear();
    save_settings(&app, &s);
}

#[tauri::command]
fn open_config_dir(app: AppHandle) -> Result<(), String> {
    let dir = settings_path(&app)
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| std::env::temp_dir());
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    app.opener()
        .open_path(strip_unc_prefix(&dir), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn open_cache_dir(app: AppHandle) -> Result<(), String> {
    let dir = thumbs_dir(&app);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    app.opener()
        .open_path(strip_unc_prefix(&dir), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

// ---------- floating widget commands ----------

#[tauri::command]
fn widget_create(app: AppHandle) -> Result<(), String> {
    if app.get_webview_window("widget").is_some() {
        return Ok(());
    }

    let prefs = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        s.preferences.clone()
    };

    let size = 48.0 * (prefs.widget_scale as f64 / 100.0);

    let win = tauri::WebviewWindowBuilder::new(&app, "widget", tauri::WebviewUrl::App("widget/index.html".into()))
        .title("Reaction Picker Widget")
        .inner_size(size, size)
        .min_inner_size(size, size)
        .max_inner_size(size, size)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .resizable(false)
        .focused(false)
        .build()
        .map_err(|e| e.to_string())?;

    // Position the widget based on saved preference
    position_widget(&app, &win, &prefs.widget_position);

    Ok(())
}

fn position_widget(app: &AppHandle, win: &tauri::WebviewWindow, position: &str) {
    let placed = (|| -> Option<()> {
        let mon = app.primary_monitor().ok()??;
        let area = mon.work_area();
        let scale = mon.scale_factor();
        let (win_w, win_h) = win
            .outer_size()
            .map(|sz| (sz.width as f64, sz.height as f64))
            .unwrap_or((48.0 * scale, 48.0 * scale));

        let margin = 16.0 * scale;
        let area_x = area.position.x as f64;
        let area_y = area.position.y as f64;
        let area_w = area.size.width as f64;
        let area_h = area.size.height as f64;

        let x = match position {
            "top-left" => area_x + margin,
            "top-right" => area_x + area_w - win_w - margin,
            "bottom-left" => area_x + margin,
            "bottom-right" => area_x + area_w - win_w - margin,
            _ => area_x + area_w - win_w - margin,
        };
        let y = match position {
            "top-left" => area_y + margin,
            "top-right" => area_y + margin,
            "bottom-left" => area_y + area_h - win_h - margin,
            "bottom-right" => area_y + area_h - win_h - margin,
            _ => area_y + area_h - win_h - margin,
        };

        win.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32)).ok()
    })();
    if placed.is_none() {
        let _ = win.center();
    }
}

#[tauri::command]
fn widget_show(app: AppHandle) -> Result<(), String> {
    let Some(win) = app.get_webview_window("widget") else {
        return Err("Widget window not found".into());
    };
    let _ = win.show();
    let _ = win.set_focus();
    Ok(())
}

#[tauri::command]
fn widget_hide(app: AppHandle) -> Result<(), String> {
    let Some(win) = app.get_webview_window("widget") else {
        return Err("Widget window not found".into());
    };
    let _ = win.hide();
    Ok(())
}

#[tauri::command]
fn widget_toggle(app: AppHandle) -> Result<(), String> {
    let Some(win) = app.get_webview_window("widget") else {
        return Err("Widget window not found".into());
    };
    if win.is_visible().unwrap_or(false) {
        let _ = win.hide();
    } else {
        let _ = win.show();
        let _ = win.set_focus();
    }
    Ok(())
}

#[tauri::command]
fn widget_set_position(app: AppHandle, position: String) -> Result<(), String> {
    let valid = matches!(
        position.as_str(),
        "top-left" | "top-right" | "bottom-left" | "bottom-right"
    );
    if !valid {
        return Err("Invalid widget position".into());
    }

    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        s.preferences.widget_position = position.clone();
        save_settings(&app, &s);
    }

    if let Some(win) = app.get_webview_window("widget") {
        position_widget(&app, &win, &position);
    }
    Ok(())
}

// ---------- tray ----------

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let settings_item = MenuItem::with_id(app, "settings", "Open Settings", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&settings_item, &quit_item])?;

    let mut builder = TrayIconBuilder::new()
        .tooltip("Reaction Picker")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "quit" => app.exit(0),
            "settings" => {
                show_picker(app);
                let _ = app.emit("open-settings", ());
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    builder.build(app)?;
    Ok(())
}

// ---------- app ----------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        // Use structural comparison instead of string comparison
                        // because global-hotkey's to_string() returns "shift+control+KeyV"
                        // which doesn't match our "ctrl+shift+v" constant.
                        if shortcut == &paste_last_shortcut() {
                            // Trigger paste last reaction
                            let _ = app.emit("paste-last-reaction", ());
                        } else {
                            toggle(app);
                        }
                    }
                })
                .build(),
        )
        .on_window_event(|window, event| match event {
            WindowEvent::Focused(false) => {
                let hide_on_blur = if let Some(state) = window.app_handle().try_state::<AppState>() {
                    if state.recording.swap(false, Ordering::SeqCst) {
                        let app = window.app_handle();
                        // Re-register both hotkeys on blur when recording was abandoned
                        let _ = register_all_hotkeys(app, &current_hotkey(app));
                    }
                    if state.suppress_hide.load(Ordering::SeqCst) {
                        return;
                    }
                    lock_settings(&state).preferences.hide_on_blur
                } else {
                    true
                };
                if hide_on_blur {
                    let _ = window.hide();
                }
            }
            WindowEvent::Moved(pos) => {
                if !window.is_visible().unwrap_or(false) {
                    return;
                }
                if let Some(state) = window.app_handle().try_state::<AppState>() {
                    let mut s = lock_settings(&state);
                    let next = (pos.x, pos.y);
                    if s.last_window_pos != Some(next) {
                        s.last_window_pos = Some(next);
                        save_settings(window.app_handle(), &s);
                    }
                }
            }
            WindowEvent::Resized(phys_size) => {
                if !window.is_visible().unwrap_or(false) {
                    return;
                }
                let scale = window.scale_factor().unwrap_or(1.0);
                let logical = phys_size.to_logical::<f64>(scale);
                if logical.width < MIN_WIN_W || logical.height < MIN_WIN_H {
                    return;
                }
                if let Some(state) = window.app_handle().try_state::<AppState>() {
                    let mut s = lock_settings(&state);
                    let next = (logical.width.round(), logical.height.round());
                    let changed = s
                        .window_size
                        .map(|(w, h)| (w - next.0).abs() > 1.0 || (h - next.1).abs() > 1.0)
                        .unwrap_or(true);
                    if changed {
                        s.window_size = Some(next);
                        save_settings(window.app_handle(), &s);
                    }
                }
            }
            WindowEvent::ScaleFactorChanged { .. } | WindowEvent::ThemeChanged(_) => {
                apply_window_preferences(window.app_handle());
                let _ = window
                    .app_handle()
                    .emit("system-appearance-changed", get_system_appearance());
            }
            _ => {}
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let fallback = default_reactions_folder(&handle);
            let initial_settings = load_settings_from_path(&settings_path(&handle), &fallback);
            let initial_win_size = initial_settings.window_size;
            let initial_folders = initial_settings.folders.clone();
            let start_hidden = initial_settings.preferences.start_hidden;

            app.manage(AppState {
                settings: Mutex::new(initial_settings),
                scan_cache: Mutex::new(ScanCache::default()),
                watcher: Mutex::new(FolderWatcher::default()),
                suppress_hide: AtomicBool::new(false),
                recording: AtomicBool::new(false),
                thumb_worker_active: AtomicBool::new(false),
                thumbs_swept: AtomicBool::new(false),
            });

            allow_all_roots(&handle, &initial_folders);
            let tdir = thumbs_dir(&handle);
            let _ = fs::create_dir_all(&tdir);
            allow_folder(&handle, &tdir);

            // Register both hotkeys using the shared helper
            let main_hotkey = current_hotkey(&handle);
            let (main_result, paste_result) = register_all_hotkeys(&handle, &main_hotkey);
            if main_result.is_err() {
                // Fallback to default hotkey
                let (fallback_main, fallback_paste) = register_all_hotkeys(&handle, DEFAULT_HOTKEY);
                if fallback_main.is_err() || fallback_paste.is_err() {
                    // Emit event so frontend can show an error/toast
                    let _ = handle.emit("hotkey-registration-failed", ());
                    eprintln!("Failed to register global hotkeys at startup");
                }
            } else if paste_result.is_err() {
                let _ = handle.emit("hotkey-registration-failed", ());
                eprintln!("Failed to register paste-last hotkey at startup");
            }

            if let Some(win) = app.get_webview_window("main") {
                if let Some((w, h)) = initial_win_size {
                    if w >= MIN_WIN_W && h >= MIN_WIN_H {
                        let _ = win.set_size(LogicalSize::new(w, h));
                    }
                }
                apply_window_preferences(&handle);
                let is_autostart = std::env::args().any(|a| a == "--autostart");
                if !start_hidden && !is_autostart {
                    show_picker(&handle);
                }
            }

            sync_folder_watchers(&handle);
            build_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_reactions,
            copy_image,
            copy_image_as_file,
            copy_images_as_files,
            paste_last_reaction,
            reveal_in_folder,
            import_reactions,
            paste_reaction_from_clipboard,
            import_pasted_bytes,
            rename_reaction,
            delete_reaction,
            get_folder,
            set_folder,
            get_library_folders,
            add_library_folder,
            remove_library_folder,
            update_library_folder,
            reorder_library_folders,
            set_default_import_folder,
            reveal_folder_in_explorer,
            set_suppress_hide,
            hide_picker,
            get_hotkey,
            set_hotkey,
            set_hotkey_recording,
            get_autostart,
            set_autostart,
            toggle_favorite,
            set_reaction_tags,
            auto_tag_reaction,
            auto_tag_all,
            set_theme,
            get_system_appearance_cmd,
            get_preferences,
            set_preferences,
            reset_all_settings,
            export_settings,
            import_settings,
            set_sort_mode,
            reset_window_size,
            get_cache_stats,
            clear_thumbnails,
            rebuild_thumbnails,
            clear_usage_history,
            open_config_dir,
            open_cache_dir,
            quit_app,
            widget_create,
            widget_show,
            widget_hide,
            widget_toggle,
            widget_set_position
        ])
        .run(tauri::generate_context!())
        .expect("error running app");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamp_near_cursor_stays_within_work_area() {
        let (x, y) = clamp_near_cursor(1910.0, 1070.0, 0, 0, 1920, 1040, 720.0, 560.0, 12.0);
        assert_eq!(x, 1188);
        assert_eq!(y, 468);

        let (x2, y2) = clamp_near_cursor(5.0, 5.0, 0, 0, 1920, 1040, 720.0, 560.0, 12.0);
        assert_eq!(x2, 12);
        assert_eq!(y2, 12);
    }

    #[test]
    fn paste_last_shortcut_matches_ctrl_shift_v() {
        // The paste_last_shortcut() function should produce a Shortcut
        // that matches Ctrl+Shift+V (modifiers: CONTROL | SHIFT, code: KeyV)
        use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};
        let expected = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyV);
        assert_eq!(paste_last_shortcut(), expected);
    }
}
