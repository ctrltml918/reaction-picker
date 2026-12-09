use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

pub const CURRENT_SCHEMA_VERSION: u32 = 2;
pub const MAX_USAGE_ENTRIES: usize = 500;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(default)]
pub struct LibraryFolder {
    pub path: String,
    pub name: Option<String>,
    pub enabled: bool,
}

impl Default for LibraryFolder {
    fn default() -> Self {
        Self {
            path: String::new(),
            name: None,
            enabled: true,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(default)]
pub struct SupportedFormats {
    pub png: bool,
    pub jpg: bool,
    pub webp: bool,
    pub gif: bool,
}

impl Default for SupportedFormats {
    fn default() -> Self {
        Self {
            png: true,
            jpg: true,
            webp: true,
            gif: true,
        }
    }
}

impl SupportedFormats {
    pub fn allows_ext(&self, ext: &str) -> bool {
        match ext.to_ascii_lowercase().as_str() {
            "png" => self.png,
            "jpg" | "jpeg" => self.jpg,
            "webp" => self.webp,
            "gif" => self.gif,
            _ => false,
        }
    }

    pub fn any_enabled(&self) -> bool {
        self.png || self.jpg || self.webp || self.gif
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct Preferences {
    // General
    pub start_hidden: bool,
    pub hide_on_blur: bool,
    pub always_on_top: bool,
    pub show_in_taskbar: bool,
    pub monitor_mode: String, // "cursor" | "primary" | "last_used"

    // Appearance
    pub theme_mode: String,        // "system" | "light" | "dark"
    pub accent_mode: String,       // "windows" | "custom"
    pub custom_accent: String,     // "#RRGGBB"
    pub backdrop_material: String, // "acrylic" | "mica" | "solid"
    pub backdrop_opacity: u8,      // 20..=100
    pub reduce_motion: bool,
    pub card_labels: String,       // "always" | "hover" | "never"
    pub show_badge_gif: bool,
    pub show_badge_use_count: bool,
    pub show_badge_folder: bool,
    pub show_badge_tags: bool,

    // Library
    pub watch_folders: bool,
    pub formats: SupportedFormats,

    // Grid
    pub grid_layout: String, // "mosaic" | "justified" | "uniform"
    pub tile_size: u32,      // 72..=168
    pub grid_gap: u32,       // 4..=20
    pub image_fit: String,   // "contain" | "crop"
    pub letterbox_mode: String, // "ambient" | "neutral" | "solid"
    pub featured_favorites: bool,
    pub gif_playback: String, // "always" | "hover" | "never"
    pub hover_preview: bool,
    pub hover_preview_delay_ms: u32,

    // Copy & Clipboard
    pub default_click_action: String, // "copy_image" | "copy_file"
    pub copy_quality: String,         // "original" | "compact"
    pub compact_max_edge: u32,        // 480 | 720 | 1080
    pub copy_and_close: bool,
    pub paste_to_add: bool,

    // Shortcuts & Sorting
    pub sort_mode: String, // "recent" | "most_used" | "alpha"
    pub hold_preview_delay_ms: u32,

    // Sidebar
    pub sidebar_collapsed: bool,

    // Auto-paste
    pub last_copied_reaction_path: Option<String>,

    // Floating widget
    pub widget_enabled: bool,
    pub widget_position: String, // "top-left" | "top-right" | "bottom-left" | "bottom-right"
    pub widget_opacity: u8,      // 20..=100
    pub widget_scale: u32,       // 50..=200

    // Auto-tagging
    pub auto_tag_enabled: bool,
    pub auto_tag_confidence: u8, // 0..=100
    pub auto_tag_on_import: bool,

    // Advanced / Updates
    pub auto_check_updates: bool,
    pub update_channel: String, // "stable" | "beta"
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            start_hidden: true,
            hide_on_blur: true,
            always_on_top: true,
            show_in_taskbar: false,
            monitor_mode: "cursor".to_string(),

            theme_mode: "system".to_string(),
            accent_mode: "windows".to_string(),
            custom_accent: "#0078d4".to_string(),
            backdrop_material: "acrylic".to_string(),
            backdrop_opacity: 75,
            reduce_motion: false,
            card_labels: "hover".to_string(),
            show_badge_gif: true,
            show_badge_use_count: true,
            show_badge_folder: false,
            show_badge_tags: false,

            watch_folders: true,
            formats: SupportedFormats::default(),

            grid_layout: "mosaic".to_string(),
            tile_size: 104,
            grid_gap: 12,
            image_fit: "contain".to_string(),
            letterbox_mode: "ambient".to_string(),
            featured_favorites: false,
            gif_playback: "hover".to_string(),
            hover_preview: true,
            hover_preview_delay_ms: 600,

            default_click_action: "copy_image".to_string(),
            copy_quality: "original".to_string(),
            compact_max_edge: 720,
            copy_and_close: true,
            paste_to_add: true,

            sort_mode: "recent".to_string(),
            hold_preview_delay_ms: 0,

            sidebar_collapsed: false,

            last_copied_reaction_path: None,

            widget_enabled: false,
            widget_position: "bottom-right".to_string(),
            widget_opacity: 90,
            widget_scale: 100,

            auto_tag_enabled: false,
            auto_tag_confidence: 65,
            auto_tag_on_import: true,

            auto_check_updates: true,
            update_channel: "stable".to_string(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Settings {
    #[serde(default)]
    pub schema_version: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>, // legacy single-folder field
    pub folders: Vec<LibraryFolder>,
    pub default_import_folder: Option<String>,
    pub hotkey: Option<String>,
    pub favorites: Vec<String>,
    pub usage: Vec<(String, u64)>,
    pub usage_counts: HashMap<String, u32>,
    pub tags: HashMap<String, Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub theme: Option<String>, // legacy field
    #[serde(skip_serializing_if = "Option::is_none")]
    pub density: Option<String>, // legacy field
    pub window_size: Option<(f64, f64)>,
    pub last_window_pos: Option<(i32, i32)>,
    #[serde(flatten)]
    pub preferences: Preferences,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            schema_version: 0,
            folder: None,
            folders: Vec::new(),
            default_import_folder: None,
            hotkey: None,
            favorites: Vec::new(),
            usage: Vec::new(),
            usage_counts: HashMap::new(),
            tags: HashMap::new(),
            theme: None,
            density: None,
            window_size: None,
            last_window_pos: None,
            preferences: Preferences::default(),
        }
    }
}

pub fn normalize_copy_quality(value: Option<&str>) -> String {
    if value == Some("compact") {
        "compact".to_string()
    } else {
        "original".to_string()
    }
}

pub fn normalize_sort_mode(value: Option<&str>) -> String {
    match value {
        Some("most_used") => "most_used".to_string(),
        Some("alpha") => "alpha".to_string(),
        _ => "recent".to_string(),
    }
}

pub fn normalize_hex_color(raw: &str) -> String {
    let trimmed = raw.trim();
    let hex = trimmed.strip_prefix('#').unwrap_or(trimmed);
    if hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        format!("#{}", hex.to_ascii_lowercase())
    } else {
        "#0078d4".to_string()
    }
}

pub fn normalize_preferences(prefs: &mut Preferences) {
    prefs.monitor_mode = match prefs.monitor_mode.as_str() {
        "primary" | "last_used" => prefs.monitor_mode.clone(),
        _ => "cursor".to_string(),
    };
    prefs.theme_mode = match prefs.theme_mode.as_str() {
        "light" | "dark" => prefs.theme_mode.clone(),
        _ => "system".to_string(),
    };
    prefs.accent_mode = match prefs.accent_mode.as_str() {
        "custom" => "custom".to_string(),
        _ => "windows".to_string(),
    };
    prefs.custom_accent = normalize_hex_color(&prefs.custom_accent);
    prefs.backdrop_material = match prefs.backdrop_material.as_str() {
        "mica" | "solid" => prefs.backdrop_material.clone(),
        _ => "acrylic".to_string(),
    };
    prefs.backdrop_opacity = prefs.backdrop_opacity.clamp(20, 100);
    prefs.card_labels = match prefs.card_labels.as_str() {
        "always" | "never" => prefs.card_labels.clone(),
        _ => "hover".to_string(),
    };
    prefs.grid_layout = match prefs.grid_layout.as_str() {
        "justified" | "uniform" => prefs.grid_layout.clone(),
        _ => "mosaic".to_string(),
    };
    prefs.tile_size = prefs.tile_size.clamp(72, 168);
    prefs.grid_gap = prefs.grid_gap.clamp(4, 20);
    prefs.image_fit = match prefs.image_fit.as_str() {
        "crop" => "crop".to_string(),
        _ => "contain".to_string(),
    };
    prefs.letterbox_mode = match prefs.letterbox_mode.as_str() {
        "neutral" | "solid" => prefs.letterbox_mode.clone(),
        _ => "ambient".to_string(),
    };
    prefs.gif_playback = match prefs.gif_playback.as_str() {
        "always" | "never" => prefs.gif_playback.clone(),
        _ => "hover".to_string(),
    };
    prefs.hover_preview_delay_ms = prefs.hover_preview_delay_ms.clamp(150, 2000);
    prefs.default_click_action = match prefs.default_click_action.as_str() {
        "copy_file" => "copy_file".to_string(),
        _ => "copy_image".to_string(),
    };
    prefs.copy_quality = normalize_copy_quality(Some(prefs.copy_quality.as_str()));
    prefs.compact_max_edge = match prefs.compact_max_edge {
        480 | 720 | 1080 => prefs.compact_max_edge,
        _ => 720,
    };
    prefs.sort_mode = normalize_sort_mode(Some(prefs.sort_mode.as_str()));
    prefs.hold_preview_delay_ms = prefs.hold_preview_delay_ms.clamp(0, 1000);
    prefs.update_channel = match prefs.update_channel.as_str() {
        "beta" => "beta".to_string(),
        _ => "stable".to_string(),
    };
    if !prefs.formats.any_enabled() {
        prefs.formats.png = true;
    }
}

pub fn migrate_settings(settings: &mut Settings, default_folder: &Path) {
    // Seed multi-folder list from legacy `folder` or default fallback
    if settings.folders.is_empty() {
        let seed_path = settings
            .folder
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| default_folder.to_string_lossy().into_owned());
        settings.folders.push(LibraryFolder {
            path: seed_path,
            name: None,
            enabled: true,
        });
    }

    // Deduplicate folder list by normalized lowercase path string on Windows
    let mut seen = HashSet::new();
    settings.folders.retain(|f| {
        let key = f.path.trim().to_ascii_lowercase();
        !key.is_empty() && seen.insert(key)
    });

    // Ensure default_import_folder points to an existing entry in folders
    let has_valid_default = settings.default_import_folder.as_ref().is_some_and(|def| {
        settings
            .folders
            .iter()
            .any(|f| f.enabled && f.path.eq_ignore_ascii_case(def))
    });
    if !has_valid_default {
        settings.default_import_folder = settings
            .folders
            .iter()
            .find(|f| f.enabled)
            .or_else(|| settings.folders.first())
            .map(|f| f.path.clone());
    }

    // Migrate legacy theme & density only when upgrading from schema < 2
    if settings.schema_version < CURRENT_SCHEMA_VERSION {
        if let Some(legacy_theme) = settings.theme.as_deref() {
            if settings.preferences.theme_mode == "system"
                && (legacy_theme == "light" || legacy_theme == "dark")
            {
                settings.preferences.theme_mode = legacy_theme.to_string();
            }
        }
        if settings.density.as_deref() == Some("compact") {
            settings.preferences.tile_size = 80;
            settings.preferences.grid_gap = 8;
        }
        settings.schema_version = CURRENT_SCHEMA_VERSION;
    }

    normalize_preferences(&mut settings.preferences);
}

pub fn load_settings_from_path(path: &Path, default_folder: &Path) -> Settings {
    let mut settings: Settings = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| Settings {
            schema_version: 0,
            ..Default::default()
        });
    migrate_settings(&mut settings, default_folder);
    settings
}

pub fn save_settings_atomic(path: &Path, settings: &Settings) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    if let Err(err) = fs::rename(&tmp, path) {
        // Windows fallback if destination exists and rename fails under contention
        if path.exists() {
            let _ = fs::remove_file(path);
            fs::rename(&tmp, path).map_err(|e| e.to_string())?;
        } else {
            let _ = fs::remove_file(&tmp);
            return Err(err.to_string());
        }
    }
    Ok(())
}

pub fn normalize_tags(tags: Vec<String>) -> Vec<String> {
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

pub fn record_usage(settings: &mut Settings, path: &str, now_secs: u64) {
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

pub fn migrate_reaction_key(settings: &mut Settings, old_path: &str, new_path: &str) {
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

#[derive(Serialize, Deserialize)]
#[serde(default)]
pub struct ExportedSettings {
    pub schema_version: u32,
    pub folders: Vec<LibraryFolder>,
    pub default_import_folder: Option<String>,
    pub preferences: Preferences,
}

impl Default for ExportedSettings {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_SCHEMA_VERSION,
            folders: Vec::new(),
            default_import_folder: None,
            preferences: Preferences::default(),
        }
    }
}

pub fn export_settings_json(settings: &Settings) -> Result<String, String> {
    let payload = ExportedSettings {
        schema_version: CURRENT_SCHEMA_VERSION,
        folders: settings.folders.clone(),
        default_import_folder: settings.default_import_folder.clone(),
        preferences: settings.preferences.clone(),
    };
    serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())
}

pub fn import_settings_json(
    settings: &mut Settings,
    raw_json: &str,
    default_folder: &Path,
) -> Result<(), String> {
    let parsed: ExportedSettings =
        serde_json::from_str(raw_json).map_err(|e| format!("Invalid settings JSON: {e}"))?;
    settings.preferences = parsed.preferences;
    if !parsed.folders.is_empty() {
        settings.folders = parsed.folders;
        settings.default_import_folder = parsed.default_import_folder;
    }
    settings.schema_version = CURRENT_SCHEMA_VERSION;
    migrate_settings(settings, default_folder);
    Ok(())
}

pub fn enabled_root_paths(settings: &Settings) -> Vec<PathBuf> {
    settings
        .folders
        .iter()
        .filter(|f| f.enabled && !f.path.trim().is_empty())
        .map(|f| PathBuf::from(&f.path))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_settings_migrate_to_multi_folder_and_v2() {
        let legacy_json = r#"{
            "folder": "C:\\Memes",
            "theme": "light",
            "density": "compact",
            "copy_quality": "compact",
            "sort_mode": "most_used"
        }"#;
        let mut s: Settings = serde_json::from_str(legacy_json).unwrap();
        // Legacy files have no schema_version so #[serde(default)] gives Settings::default().schema_version
        // unless we simulate deserializing via load_settings_from_path or setting schema_version=0.
        s.schema_version = 0;
        migrate_settings(&mut s, Path::new("C:\\Users\\Me\\Pictures\\Reactions"));

        assert_eq!(s.schema_version, CURRENT_SCHEMA_VERSION);
        assert_eq!(s.folders.len(), 1);
        assert_eq!(s.folders[0].path, "C:\\Memes");
        assert!(s.folders[0].enabled);
        assert_eq!(s.default_import_folder.as_deref(), Some("C:\\Memes"));
        assert_eq!(s.preferences.theme_mode, "light");
        assert_eq!(s.preferences.tile_size, 80);
        assert_eq!(s.preferences.grid_gap, 8);
        assert_eq!(s.preferences.copy_quality, "compact");
        assert_eq!(s.preferences.sort_mode, "most_used");
        assert!(s.preferences.hide_on_blur);
    }

    #[test]
    fn empty_settings_seed_default_folder() {
        let mut s = Settings {
            schema_version: 0,
            ..Default::default()
        };
        migrate_settings(&mut s, Path::new("C:\\Pictures\\Reactions"));
        assert_eq!(s.folders.len(), 1);
        assert_eq!(s.folders[0].path, "C:\\Pictures\\Reactions");
        assert_eq!(
            s.default_import_folder.as_deref(),
            Some("C:\\Pictures\\Reactions")
        );
    }

    #[test]
    fn normalize_preferences_clamps_and_fixes_invalid_values() {
        let mut p = Preferences {
            tile_size: 999,
            grid_gap: 1,
            backdrop_opacity: 5,
            custom_accent: "not-a-color".to_string(),
            grid_layout: "weird".to_string(),
            compact_max_edge: 999,
            formats: SupportedFormats {
                png: false,
                jpg: false,
                webp: false,
                gif: false,
            },
            ..Default::default()
        };
        normalize_preferences(&mut p);
        assert_eq!(p.tile_size, 168);
        assert_eq!(p.grid_gap, 4);
        assert_eq!(p.backdrop_opacity, 20);
        assert_eq!(p.custom_accent, "#0078d4");
        assert_eq!(p.grid_layout, "mosaic");
        assert_eq!(p.compact_max_edge, 720);
        assert!(p.formats.png);
    }

    #[test]
    fn export_and_import_round_trip() {
        let mut s = Settings::default();
        s.folders.push(LibraryFolder {
            path: "D:\\Reactions".to_string(),
            name: Some("Memes".to_string()),
            enabled: true,
        });
        s.preferences.grid_layout = "justified".to_string();
        s.preferences.tile_size = 128;

        let json = export_settings_json(&s).unwrap();
        let mut target = Settings::default();
        import_settings_json(&mut target, &json, Path::new("C:\\Reactions")).unwrap();
        assert_eq!(target.preferences.grid_layout, "justified");
        assert_eq!(target.preferences.tile_size, 128);
        assert_eq!(target.folders[0].name.as_deref(), Some("Memes"));
    }
}
