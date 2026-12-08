use image::ImageFormat;
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex, MutexGuard,
    },
    time::{SystemTime, UNIX_EPOCH},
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
use walkdir::WalkDir;

const DEFAULT_HOTKEY: &str = "ctrl+shift+space";
// default window size; keep initial values in sync with tauri.conf.json
const WIN_W: f64 = 640.0;
const WIN_H: f64 = 460.0;
const MIN_WIN_W: f64 = 480.0;
const MIN_WIN_H: f64 = 360.0;
const EXTS: [&str; 5] = ["png", "jpg", "jpeg", "webp", "gif"];
const RECENCY_WINDOW_SECS: u64 = 30 * 24 * 60 * 60;
const MAX_USAGE_ENTRIES: usize = 500;
const THUMB_MAX_DIM: u32 = 240;
const COMPACT_COPY_MAX_DIM: u32 = 720;

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
struct Settings {
    folder: Option<String>,
    hotkey: Option<String>,
    favorites: Vec<String>,
    usage: Vec<(String, u64)>,
    usage_counts: HashMap<String, u32>,
    tags: HashMap<String, Vec<String>>,
    theme: Option<String>,
    copy_quality: Option<String>,
    density: Option<String>,
    sort_mode: Option<String>,
    window_size: Option<(f64, f64)>,
}

#[derive(Clone)]
struct ScannedEntry {
    name: String,
    file_name: String,
    rel_dir: String,
    path: String,
    is_gif: bool,
    thumb_key: Option<String>,
}

#[derive(Default)]
struct ScanCache {
    folder: PathBuf,
    entries: Vec<ScannedEntry>,
    dir_mtimes: Vec<(PathBuf, Option<SystemTime>)>,
    dirty: bool,
}

struct AppState {
    settings: Mutex<Settings>,
    scan_cache: Mutex<ScanCache>,
    suppress_hide: AtomicBool,
    recording: AtomicBool,
    thumb_worker_active: AtomicBool,
    thumbs_swept: AtomicBool,
}

#[derive(Serialize, Clone)]
struct Reaction {
    name: String,      // file name without extension (search + label)
    file_name: String, // full file name (tooltip)
    rel_dir: String,   // subfolder path relative to reactions root ("" if root)
    path: String,
    thumb_path: Option<String>,
    is_gif: bool,
    favorite: bool,
    last_used: Option<u64>,
    use_count: u32,
    tags: Vec<String>,
}

#[derive(Serialize)]
struct CacheStats {
    thumb_count: usize,
    thumb_bytes: u64,
    usage_count: usize,
}

#[derive(Serialize)]
struct UiPreferences {
    copy_quality: String,
    density: String,
    sort_mode: String,
}

// ---------- lock & time helpers ----------

fn lock_settings(state: &AppState) -> MutexGuard<'_, Settings> {
    state.settings.lock().unwrap_or_else(|e| e.into_inner())
}

fn lock_scan_cache(state: &AppState) -> MutexGuard<'_, ScanCache> {
    state.scan_cache.lock().unwrap_or_else(|e| e.into_inner())
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn is_supported_image(path: &Path) -> bool {
    path.extension()
        .and_then(|x| x.to_str())
        .map(|x| EXTS.contains(&x.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn is_gif_path(path: &Path) -> bool {
    path.extension()
        .and_then(|x| x.to_str())
        .map(|x| x.eq_ignore_ascii_case("gif"))
        .unwrap_or(false)
}

fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn strip_unc_prefix(path: &Path) -> String {
    path.to_string_lossy()
        .trim_start_matches(r"\\?\")
        .to_string()
}

// ---------- settings & paths ----------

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

fn load_settings(app: &AppHandle) -> Settings {
    fs::read_to_string(settings_path(app))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_settings(app: &AppHandle, s: &Settings) {
    let p = settings_path(app);
    if let Some(dir) = p.parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Ok(json) = serde_json::to_string_pretty(s) {
        let _ = fs::write(p, json);
    }
}

fn current_folder(app: &AppHandle) -> PathBuf {
    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    s.folder
        .clone()
        .map(PathBuf::from)
        .unwrap_or_else(|| default_reactions_folder(app))
}

fn current_hotkey(app: &AppHandle) -> String {
    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    s.hotkey
        .clone()
        .unwrap_or_else(|| DEFAULT_HOTKEY.to_string())
}

fn allow_folder(app: &AppHandle, folder: &Path) {
    let _ = app.asset_protocol_scope().allow_directory(folder, true);
}

fn normalize_copy_quality(value: Option<&str>) -> String {
    if value == Some("compact") {
        "compact".to_string()
    } else {
        "original".to_string()
    }
}

fn normalize_density(value: Option<&str>) -> String {
    if value == Some("compact") {
        "compact".to_string()
    } else {
        "comfortable".to_string()
    }
}

fn normalize_sort_mode(value: Option<&str>) -> String {
    match value {
        Some("most_used") => "most_used".to_string(),
        Some("alpha") => "alpha".to_string(),
        _ => "recent".to_string(),
    }
}

fn normalize_tags(tags: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for raw in tags {
        let cleaned = raw.trim().trim_start_matches('#').to_lowercase();
        if cleaned.is_empty() || cleaned.len() > 32 {
            continue;
        }
        if seen.insert(cleaned.clone()) {
            out.push(cleaned);
        }
    }
    out
}

fn record_usage(settings: &mut Settings, path: &str, now_secs: u64) {
    if let Some(pos) = settings.usage.iter().position(|(p, _)| p == path) {
        settings.usage.remove(pos);
    }
    settings.usage.push((path.to_string(), now_secs));
    if settings.usage.len() > MAX_USAGE_ENTRIES {
        let overflow = settings.usage.len() - MAX_USAGE_ENTRIES;
        settings.usage.drain(0..overflow);
    }

    let count = settings.usage_counts.entry(path.to_string()).or_insert(0);
    *count = count.saturating_add(1);
}

fn migrate_reaction_key(settings: &mut Settings, old_path: &str, new_path: &str) {
    for fav in &mut settings.favorites {
        if fav == old_path {
            *fav = new_path.to_string();
        }
    }
    for (p, _) in &mut settings.usage {
        if p == old_path {
            *p = new_path.to_string();
        }
    }
    if let Some(count) = settings.usage_counts.remove(old_path) {
        let target = settings
            .usage_counts
            .entry(new_path.to_string())
            .or_insert(0);
        *target = target.saturating_add(count);
    }
    if let Some(tags) = settings.tags.remove(old_path) {
        settings.tags.insert(new_path.to_string(), tags);
    }
}

fn effective_recency(last_used: Option<u64>, now_secs: u64) -> u64 {
    match last_used {
        Some(ts) if now_secs.saturating_sub(ts) <= RECENCY_WINDOW_SECS => ts,
        _ => 0,
    }
}

fn sort_reactions_by_mode(items: &mut [Reaction], now_secs: u64, sort_mode: &str) {
    items.sort_by(|a, b| match sort_mode {
        "most_used" => b
            .favorite
            .cmp(&a.favorite)
            .then_with(|| b.use_count.cmp(&a.use_count))
            .then_with(|| {
                effective_recency(b.last_used, now_secs)
                    .cmp(&effective_recency(a.last_used, now_secs))
            })
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.path.cmp(&b.path)),
        "alpha" => b
            .favorite
            .cmp(&a.favorite)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.path.cmp(&b.path)),
        _ => b
            .favorite
            .cmp(&a.favorite)
            .then_with(|| {
                effective_recency(b.last_used, now_secs)
                    .cmp(&effective_recency(a.last_used, now_secs))
            })
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.path.cmp(&b.path)),
    });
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

#[tauri::command]
fn get_hotkey(app: AppHandle) -> String {
    current_hotkey(&app)
}

#[tauri::command]
fn set_hotkey(app: AppHandle, combo: String) -> Result<(), String> {
    let old = current_hotkey(&app);
    let _ = app.global_shortcut().unregister_all();

    if let Err(e) = register_hotkey(&app, &combo) {
        let _ = register_hotkey(&app, &old); // roll back
        app.state::<AppState>()
            .recording
            .store(false, Ordering::SeqCst);
        return Err(e);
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
        let _ = register_hotkey(&app, &current_hotkey(&app));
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

// ---------- window helpers, theme & preferences ----------

#[cfg(target_os = "windows")]
fn round_window_corners(win: &tauri::WebviewWindow) {
    use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;
    if let Ok(hwnd) = win.hwnd() {
        let preference: i32 = 2; // DWMWCP_ROUND
        unsafe {
            DwmSetWindowAttribute(
                hwnd.0 as _,
                33, // DWMWA_WINDOW_CORNER_PREFERENCE
                &preference as *const i32 as *const core::ffi::c_void,
                std::mem::size_of::<i32>() as u32,
            );
        }
    }
}

#[cfg(target_os = "windows")]
fn apply_acrylic_theme(win: &tauri::WebviewWindow, theme: &str) {
    let tint = if theme == "light" {
        Some((240, 240, 245, 165))
    } else {
        Some((18, 18, 22, 100))
    };
    let _ = window_vibrancy::apply_acrylic(win, tint);
}

#[cfg(not(target_os = "windows"))]
fn apply_acrylic_theme(_win: &tauri::WebviewWindow, _theme: &str) {}

#[tauri::command]
fn set_theme(app: AppHandle, theme: String) {
    let normalized = if theme == "light" { "light" } else { "dark" };
    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        if s.theme.as_deref() != Some(normalized) {
            s.theme = Some(normalized.to_string());
            save_settings(&app, &s);
        }
    }
    if let Some(win) = app.get_webview_window("main") {
        apply_acrylic_theme(&win, normalized);
    }
}

#[tauri::command]
fn get_ui_preferences(app: AppHandle) -> UiPreferences {
    let state = app.state::<AppState>();
    let s = lock_settings(&state);
    UiPreferences {
        copy_quality: normalize_copy_quality(s.copy_quality.as_deref()),
        density: normalize_density(s.density.as_deref()),
        sort_mode: normalize_sort_mode(s.sort_mode.as_deref()),
    }
}

#[tauri::command]
fn set_copy_quality(app: AppHandle, quality: String) -> String {
    let normalized = normalize_copy_quality(Some(quality.as_str()));
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    s.copy_quality = Some(normalized.clone());
    save_settings(&app, &s);
    normalized
}

#[tauri::command]
fn set_density(app: AppHandle, density: String) -> String {
    let normalized = normalize_density(Some(density.as_str()));
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    s.density = Some(normalized.clone());
    save_settings(&app, &s);
    normalized
}

#[tauri::command]
fn set_sort_mode(app: AppHandle, sort_mode: String) -> String {
    let normalized = normalize_sort_mode(Some(sort_mode.as_str()));
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    s.sort_mode = Some(normalized.clone());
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
        position_near_cursor(&app, &win);
    }
}

fn clamp_near_cursor(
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

    // Spotlight-style: center horizontally on cursor, slightly offset below cursor
    let desired_x = cursor_x - win_w / 2.0;
    let desired_y = cursor_y - win_h * 0.18;

    let x = desired_x.clamp(min_x, max_x);
    let y = desired_y.clamp(min_y, max_y);
    (x.round() as i32, y.round() as i32)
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
        position_near_cursor(app, &win);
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

// ---------- scanning & thumbnails ----------

fn compute_rel_dir(root: &Path, file: &Path) -> String {
    file.parent()
        .and_then(|p| p.strip_prefix(root).ok())
        .map(|rel| {
            rel.components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/")
        })
        .unwrap_or_default()
}

fn thumb_cache_key(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let len = meta.len();
    // Skip thumbnailing tiny static images that already decode instantly
    if len < 48 * 1024 {
        return None;
    }
    let raw = format!("{}|{}|{}", path.to_string_lossy(), modified, len);
    Some(format!("{:016x}.webp", fnv1a64(raw.as_bytes())))
}

fn scan_directory(root: &Path) -> (Vec<ScannedEntry>, Vec<(PathBuf, Option<SystemTime>)>) {
    let mut entries = Vec::new();
    let mut dir_mtimes = Vec::new();

    if !root.is_dir() {
        return (entries, dir_mtimes);
    }

    for entry in WalkDir::new(root).into_iter().filter_map(Result::ok) {
        let ft = entry.file_type();
        if ft.is_dir() {
            let mtime = entry.metadata().ok().and_then(|m| m.modified().ok());
            dir_mtimes.push((entry.path().to_path_buf(), mtime));
            continue;
        }
        if !ft.is_file() || !is_supported_image(entry.path()) {
            continue;
        }
        let path_buf = entry.path().to_path_buf();
        let name = path_buf
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_default();
        let file_name = entry.file_name().to_string_lossy().into_owned();
        let rel_dir = compute_rel_dir(root, &path_buf);
        let is_gif = is_gif_path(&path_buf);
        let thumb_key = if is_gif {
            None
        } else {
            thumb_cache_key(&path_buf)
        };

        entries.push(ScannedEntry {
            name,
            file_name,
            rel_dir,
            path: path_buf.to_string_lossy().into_owned(),
            is_gif,
            thumb_key,
        });
    }

    (entries, dir_mtimes)
}

fn cache_is_valid(cache: &ScanCache, folder: &Path) -> bool {
    if cache.dirty || cache.folder != folder || cache.dir_mtimes.is_empty() {
        return false;
    }
    cache.dir_mtimes.iter().all(|(dir, expected_mtime)| {
        let current_mtime = fs::metadata(dir).ok().and_then(|m| m.modified().ok());
        &current_mtime == expected_mtime
    })
}

fn get_scanned_entries(app: &AppHandle) -> Vec<ScannedEntry> {
    let folder = current_folder(app);
    let state = app.state::<AppState>();
    {
        let cache = lock_scan_cache(&state);
        if cache_is_valid(&cache, &folder) {
            return cache.entries.clone();
        }
    }

    let (entries, dir_mtimes) = scan_directory(&folder);
    let mut cache = lock_scan_cache(&state);
    cache.folder = folder;
    cache.entries = entries.clone();
    cache.dir_mtimes = dir_mtimes;
    cache.dirty = false;
    entries
}

fn invalidate_scan_cache(app: &AppHandle) {
    let state = app.state::<AppState>();
    let mut cache = lock_scan_cache(&state);
    cache.dirty = true;
}

fn cleanup_orphaned_thumbs(tdir: &Path, valid_keys: &HashSet<String>) {
    if valid_keys.is_empty() || !tdir.is_dir() {
        return;
    }
    let Ok(read) = fs::read_dir(tdir) else {
        return;
    };
    for item in read.filter_map(Result::ok) {
        let path = item.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.ends_with(".tmp") || (name.ends_with(".webp") && !valid_keys.contains(name)) {
            let _ = fs::remove_file(&path);
        }
    }
}

fn spawn_thumbnail_worker(app: AppHandle, entries: Vec<ScannedEntry>) {
    let tdir = thumbs_dir(&app);
    let valid_keys: HashSet<String> = entries
        .iter()
        .filter_map(|e| e.thumb_key.clone())
        .collect();

    let pending: Vec<(PathBuf, PathBuf)> = entries
        .into_iter()
        .filter(|e| !e.is_gif)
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
            if dest.exists() {
                continue;
            }
            if let Ok((w, h)) = image::image_dimensions(&src) {
                if w <= THUMB_MAX_DIM && h <= THUMB_MAX_DIM {
                    continue;
                }
            }
            if let Ok(img) = image::open(&src) {
                let thumb = img.thumbnail(THUMB_MAX_DIM, THUMB_MAX_DIM);
                let tmp = dest.with_extension("webp.tmp");
                if thumb.save_with_format(&tmp, ImageFormat::WebP).is_ok() {
                    if fs::rename(&tmp, &dest).is_ok() {
                        generated_any = true;
                    } else {
                        let _ = fs::remove_file(&tmp);
                    }
                }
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

// ---------- path validation, rename & import helpers ----------

fn validate_inside_root(app: &AppHandle, path: &str) -> Result<(PathBuf, PathBuf), String> {
    let root = current_folder(app)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let file = PathBuf::from(path)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if !file.starts_with(&root) {
        return Err("outside the reactions folder".into());
    }
    Ok((root, file))
}

fn unique_dest_path(dest_dir: &Path, file_name: &str) -> PathBuf {
    let candidate = dest_dir.join(file_name);
    if !candidate.exists() {
        return candidate;
    }
    let path = Path::new(file_name);
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("reaction");
    let ext = path.extension().and_then(|e| e.to_str());

    let mut idx = 1usize;
    loop {
        let next_name = match ext {
            Some(e) if !e.is_empty() => format!("{stem} ({idx}).{e}"),
            _ => format!("{stem} ({idx})"),
        };
        let next = dest_dir.join(next_name);
        if !next.exists() {
            return next;
        }
        idx += 1;
    }
}

fn sanitize_file_stem(raw_name: &str, original_ext: Option<&str>) -> Result<String, String> {
    let mut trimmed = raw_name.trim().to_string();
    if let Some(ext) = original_ext {
        let suffix = format!(".{ext}");
        if trimmed.len() > suffix.len()
            && trimmed[trimmed.len() - suffix.len()..].eq_ignore_ascii_case(&suffix)
        {
            trimmed.truncate(trimmed.len() - suffix.len());
            trimmed = trimmed.trim().to_string();
        }
    }
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err("File name cannot be empty.".into());
    }
    const FORBIDDEN: [char; 9] = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
    if trimmed.chars().any(|c| c.is_control() || FORBIDDEN.contains(&c)) {
        return Err("File name contains invalid characters.".into());
    }
    Ok(trimmed)
}

// ---------- commands ----------

#[tauri::command]
fn get_folder(app: AppHandle) -> String {
    current_folder(&app).to_string_lossy().into_owned()
}

#[tauri::command]
fn set_folder(app: AppHandle, path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Err("not a folder".into());
    }
    {
        let state = app.state::<AppState>();
        let mut s = lock_settings(&state);
        s.folder = Some(path);
        save_settings(&app, &s);
    }
    invalidate_scan_cache(&app);
    allow_folder(&app, &p);
    Ok(())
}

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
fn set_reaction_tags(app: AppHandle, path: String, tags: Vec<String>) -> Result<Vec<String>, String> {
    let _ = validate_inside_root(&app, &path)?;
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
            .or(s.sort_mode.as_deref())
            .map(|m| normalize_sort_mode(Some(m)))
            .unwrap_or_else(|| "recent".to_string());
        (
            s.favorites.iter().cloned().collect::<HashSet<String>>(),
            s.usage.iter().cloned().collect::<HashMap<String, u64>>(),
            s.usage_counts.clone(),
            s.tags.clone(),
            mode,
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
                rel_dir: e.rel_dir.clone(),
                is_gif: e.is_gif,
                favorite: favorites.contains(&e.path),
                last_used,
                use_count,
                tags: tags_map.get(&e.path).cloned().unwrap_or_default(),
                path: e.path.clone(),
                thumb_path,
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

// Copies only; the frontend hides the window after its feedback animation.
#[tauri::command]
fn copy_image(app: AppHandle, path: String) -> Result<(), String> {
    let (_root, file) = validate_inside_root(&app, &path)?;

    if is_gif_path(&file) {
        #[cfg(target_os = "windows")]
        {
            let clean = strip_unc_prefix(&file);
            copy_files_list_to_clipboard(&[clean])?;
            mark_reaction_used(&app, &path);
            return Ok(());
        }
    }

    let compact = {
        let state = app.state::<AppState>();
        let s = lock_settings(&state);
        s.copy_quality.as_deref() == Some("compact")
    };

    let mut decoded = image::open(&file).map_err(|e| e.to_string())?;
    if compact {
        decoded = decoded.thumbnail(COMPACT_COPY_MAX_DIM, COMPACT_COPY_MAX_DIM);
    }
    let rgba = decoded.to_rgba8();
    let (w, h) = rgba.dimensions();
    app.clipboard()
        .write_image(&Image::new_owned(rgba.into_raw(), w, h))
        .map_err(|e| e.to_string())?;
    mark_reaction_used(&app, &path);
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

    let mut clean_files = Vec::with_capacity(paths.len());
    for p in &paths {
        let (_root, file) = validate_inside_root(&app, p)?;
        clean_files.push(strip_unc_prefix(&file));
    }

    #[cfg(target_os = "windows")]
    {
        copy_files_list_to_clipboard(&clean_files)?;
        mark_reactions_used(&app, &paths);
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let first = paths.into_iter().next().ok_or_else(|| "no images selected".to_string())?;
        copy_image(app, first)
    }
}

#[tauri::command]
fn reveal_in_folder(app: AppHandle, path: String) -> Result<(), String> {
    let (_root, file) = validate_inside_root(&app, &path)?;
    let clean = strip_unc_prefix(&file);
    app.opener()
        .reveal_item_in_dir(&clean)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn import_reactions(app: AppHandle, paths: Vec<String>) -> Result<Vec<String>, String> {
    let dest_dir = current_folder(&app);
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
fn paste_reaction_from_clipboard(app: AppHandle) -> Result<String, String> {
    let dest_dir = current_folder(&app);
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
fn import_pasted_bytes(app: AppHandle, bytes: Vec<u8>, ext: String) -> Result<String, String> {
    let normalized_ext = ext.trim().trim_start_matches('.').to_ascii_lowercase();
    if !EXTS.contains(&normalized_ext.as_str()) {
        return Err("Unsupported image format.".into());
    }
    let dest_dir = current_folder(&app);
    fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
    allow_folder(&app, &dest_dir);

    let dest = unique_dest_path(&dest_dir, &format!("pasted.{normalized_ext}"));
    fs::write(&dest, &bytes).map_err(|e| e.to_string())?;
    invalidate_scan_cache(&app);
    Ok(dest.to_string_lossy().into_owned())
}

#[tauri::command]
fn rename_reaction(app: AppHandle, path: String, new_name: String) -> Result<String, String> {
    let (_root, file) = validate_inside_root(&app, &path)?;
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

    if let Some(key) = thumb_cache_key(Path::new(&path)) {
        let _ = fs::remove_file(thumbs_dir(&app).join(key));
    }

    fs::rename(&file, &new_file_canon).map_err(|e| e.to_string())?;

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
    let (_root, file) = validate_inside_root(&app, &path)?;
    if let Some(key) = thumb_cache_key(Path::new(&path)) {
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
    CacheStats {
        thumb_count,
        thumb_bytes,
        usage_count: s.usage.len().max(s.usage_counts.len()),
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
fn clear_usage_history(app: AppHandle) {
    let state = app.state::<AppState>();
    let mut s = lock_settings(&state);
    s.usage.clear();
    s.usage_counts.clear();
    save_settings(&app, &s);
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
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle(app);
                    }
                })
                .build(),
        )
        .on_window_event(|window, event| match event {
            WindowEvent::Focused(false) => {
                if let Some(state) = window.app_handle().try_state::<AppState>() {
                    if state.recording.swap(false, Ordering::SeqCst) {
                        let app = window.app_handle();
                        let _ = register_hotkey(app, &current_hotkey(app));
                    }
                    if state.suppress_hide.load(Ordering::SeqCst) {
                        return;
                    }
                }
                let _ = window.hide();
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
            _ => {}
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let initial_settings = load_settings(&handle);
            let initial_theme = initial_settings
                .theme
                .clone()
                .unwrap_or_else(|| "dark".to_string());
            let initial_win_size = initial_settings.window_size;

            app.manage(AppState {
                settings: Mutex::new(initial_settings),
                scan_cache: Mutex::new(ScanCache::default()),
                suppress_hide: AtomicBool::new(false),
                recording: AtomicBool::new(false),
                thumb_worker_active: AtomicBool::new(false),
                thumbs_swept: AtomicBool::new(false),
            });

            allow_folder(&handle, &current_folder(&handle));
            let tdir = thumbs_dir(&handle);
            let _ = fs::create_dir_all(&tdir);
            allow_folder(&handle, &tdir);

            if register_hotkey(&handle, &current_hotkey(&handle)).is_err() {
                let _ = register_hotkey(&handle, DEFAULT_HOTKEY);
            }

            if let Some(win) = app.get_webview_window("main") {
                if let Some((w, h)) = initial_win_size {
                    if w >= MIN_WIN_W && h >= MIN_WIN_H {
                        let _ = win.set_size(LogicalSize::new(w, h));
                    }
                }
                #[cfg(target_os = "windows")]
                {
                    apply_acrylic_theme(&win, &initial_theme);
                    round_window_corners(&win);
                }
                #[cfg(not(target_os = "windows"))]
                let _ = initial_theme;
            }

            build_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_reactions,
            copy_image,
            copy_image_as_file,
            copy_images_as_files,
            reveal_in_folder,
            import_reactions,
            paste_reaction_from_clipboard,
            import_pasted_bytes,
            rename_reaction,
            delete_reaction,
            get_folder,
            set_folder,
            set_suppress_hide,
            hide_picker,
            get_hotkey,
            set_hotkey,
            set_hotkey_recording,
            get_autostart,
            set_autostart,
            toggle_favorite,
            set_reaction_tags,
            set_theme,
            get_ui_preferences,
            set_copy_quality,
            set_density,
            set_sort_mode,
            reset_window_size,
            get_cache_stats,
            clear_thumbnails,
            clear_usage_history
        ])
        .run(tauri::generate_context!())
        .expect("error running app");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_reaction(name: &str, favorite: bool, last_used: Option<u64>, use_count: u32) -> Reaction {
        Reaction {
            name: name.to_string(),
            file_name: format!("{name}.png"),
            rel_dir: String::new(),
            path: format!("C:/Reactions/{name}.png"),
            thumb_path: None,
            is_gif: false,
            favorite,
            last_used,
            use_count,
            tags: Vec::new(),
        }
    }

    #[test]
    fn sort_orders_favorites_then_recent_then_alpha() {
        let now = 10_000_000;
        let stale = now - RECENCY_WINDOW_SECS - 100;
        let mut items = vec![
            mk_reaction("zebra", false, None, 0),
            mk_reaction("apple", false, None, 0),
            mk_reaction("stale_pick", false, Some(stale), 1),
            mk_reaction("recent_old", false, Some(now - 500), 1),
            mk_reaction("recent_new", false, Some(now - 10), 1),
            mk_reaction("fav_alpha", true, None, 0),
            mk_reaction("fav_recent", true, Some(now - 20), 2),
        ];

        sort_reactions_by_mode(&mut items, now, "recent");
        let names: Vec<&str> = items.iter().map(|r| r.name.as_str()).collect();
        assert_eq!(
            names,
            vec![
                "fav_recent",
                "fav_alpha",
                "recent_new",
                "recent_old",
                "apple",
                "stale_pick",
                "zebra",
            ]
        );
    }

    #[test]
    fn sort_most_used_and_alpha_modes() {
        let now = 10_000_000;
        let mut items = vec![
            mk_reaction("bravo", false, Some(now - 5), 2),
            mk_reaction("alpha", false, Some(now - 50), 15),
            mk_reaction("fav", true, None, 0),
        ];

        sort_reactions_by_mode(&mut items, now, "most_used");
        assert_eq!(
            items.iter().map(|r| r.name.as_str()).collect::<Vec<_>>(),
            vec!["fav", "alpha", "bravo"]
        );

        sort_reactions_by_mode(&mut items, now, "alpha");
        assert_eq!(
            items.iter().map(|r| r.name.as_str()).collect::<Vec<_>>(),
            vec!["fav", "alpha", "bravo"]
        );
    }

    #[test]
    fn record_usage_upserts_counts_and_caps() {
        let mut s = Settings::default();
        for i in 0..(MAX_USAGE_ENTRIES + 25) {
            record_usage(&mut s, &format!("img_{i}.png"), i as u64);
        }
        assert_eq!(s.usage.len(), MAX_USAGE_ENTRIES);
        record_usage(&mut s, "img_520.png", 9999);
        assert_eq!(s.usage.len(), MAX_USAGE_ENTRIES);
        assert_eq!(s.usage.last().unwrap(), &("img_520.png".to_string(), 9999));
        assert_eq!(s.usage_counts.get("img_520.png"), Some(&2));
    }

    #[test]
    fn normalize_tags_and_migrate_keys() {
        let tags = normalize_tags(vec![
            " #Angry ".into(),
            "angry".into(),
            "".into(),
            "Blush".into(),
        ]);
        assert_eq!(tags, vec!["angry", "blush"]);

        let mut s = Settings::default();
        s.favorites.push("C:/Reactions/old.png".into());
        s.usage.push(("C:/Reactions/old.png".into(), 123));
        s.usage_counts.insert("C:/Reactions/old.png".into(), 4);
        s.tags.insert("C:/Reactions/old.png".into(), vec!["cat".into()]);

        migrate_reaction_key(&mut s, "C:/Reactions/old.png", "C:/Reactions/new.png");
        assert_eq!(s.favorites, vec!["C:/Reactions/new.png"]);
        assert_eq!(s.usage, vec![("C:/Reactions/new.png".into(), 123)]);
        assert_eq!(s.usage_counts.get("C:/Reactions/new.png"), Some(&4));
        assert_eq!(
            s.tags.get("C:/Reactions/new.png"),
            Some(&vec!["cat".to_string()])
        );
    }

    #[test]
    fn sanitize_file_stem_validates_and_strips_ext() {
        assert_eq!(sanitize_file_stem("happy_cat", Some("png")).unwrap(), "happy_cat");
        assert_eq!(sanitize_file_stem("happy_cat.PNG", Some("png")).unwrap(), "happy_cat");
        assert!(sanitize_file_stem("   ", Some("png")).is_err());
        assert!(sanitize_file_stem("bad/name", Some("png")).is_err());
        assert!(sanitize_file_stem("bad*name", Some("png")).is_err());
    }

    #[test]
    fn supported_image_checks_extensions_case_insensitively() {
        assert!(is_supported_image(Path::new("cat.PNG")));
        assert!(is_supported_image(Path::new("dog.gif")));
        assert!(is_supported_image(Path::new("pic.webp")));
        assert!(!is_supported_image(Path::new("notes.txt")));
        assert!(!is_supported_image(Path::new("no_ext")));
    }

    #[test]
    fn compute_rel_dir_handles_root_and_nested() {
        let root = Path::new("C:/Reactions");
        assert_eq!(compute_rel_dir(root, Path::new("C:/Reactions/cat.png")), "");
        assert_eq!(
            compute_rel_dir(root, Path::new("C:/Reactions/cats/funny/cat.png")),
            "cats/funny"
        );
    }

    #[test]
    fn clamp_near_cursor_stays_within_work_area() {
        let (x, y) = clamp_near_cursor(1910.0, 1070.0, 0, 0, 1920, 1040, 640.0, 460.0, 12.0);
        assert_eq!(x, 1268);
        assert_eq!(y, 568);

        let (x2, y2) = clamp_near_cursor(5.0, 5.0, 0, 0, 1920, 1040, 640.0, 460.0, 12.0);
        assert_eq!(x2, 12);
        assert_eq!(y2, 12);
    }

    #[test]
    fn unique_dest_path_avoids_collisions() {
        let dir = std::env::temp_dir().join(format!("rp_test_{}", now_unix_secs()));
        let _ = fs::create_dir_all(&dir);
        let first = unique_dest_path(&dir, "cat.png");
        assert_eq!(first, dir.join("cat.png"));
        let _ = fs::write(&first, b"x");
        let second = unique_dest_path(&dir, "cat.png");
        assert_eq!(second, dir.join("cat (1).png"));
        let _ = fs::remove_dir_all(&dir);
    }
}
