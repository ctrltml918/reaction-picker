export type SupportedFormats = {
  png: boolean;
  jpg: boolean;
  webp: boolean;
  gif: boolean;
};

export type Preferences = {
  // General
  start_hidden: boolean;
  hide_on_blur: boolean;
  always_on_top: boolean;
  show_in_taskbar: boolean;
  monitor_mode: "cursor" | "primary" | "last_used";

  // Appearance
  theme_mode: "system" | "light" | "dark";
  accent_mode: "windows" | "custom";
  custom_accent: string;
  backdrop_material: "acrylic" | "mica" | "solid";
  backdrop_opacity: number;
  reduce_motion: boolean;
  card_labels: "always" | "hover" | "never";
  show_badge_gif: boolean;
  show_badge_use_count: boolean;
  show_badge_folder: boolean;
  show_badge_tags: boolean;

  // Library
  watch_folders: boolean;
  formats: SupportedFormats;

  // Grid
  grid_layout: "mosaic" | "justified" | "uniform";
  tile_size: number;
  grid_gap: number;
  image_fit: "contain" | "crop";
  letterbox_mode: "ambient" | "neutral" | "solid";
  featured_favorites: boolean;
  gif_playback: "always" | "hover" | "never";
  hover_preview: boolean;
  hover_preview_delay_ms: number;

  // Copy & Clipboard
  default_click_action: "copy_image" | "copy_file";
  copy_quality: "original" | "compact";
  compact_max_edge: 480 | 720 | 1080;
  copy_and_close: boolean;
  paste_to_add: boolean;

  // Shortcuts & Sorting
  sort_mode: "recent" | "most_used" | "alpha";
  hold_preview_delay_ms: number;

  // Sidebar
  sidebar_collapsed: boolean;

    // Auto-pin window - keeps window open after copy for batch pasting
    auto_pin_window: boolean;

  // Auto-paste
  last_copied_reaction_path: string | null;

  // Floating widget
  widget_enabled: boolean;
  widget_position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  widget_opacity: number;
  widget_scale: number;

  // Auto-tagging
  auto_tag_enabled: boolean;
  auto_tag_confidence: number;
  auto_tag_on_import: boolean;

  // Advanced / Updates
  auto_check_updates: boolean;
  update_channel: "stable" | "beta";
};

export const DEFAULT_PREFERENCES: Preferences = {
  start_hidden: true,
  hide_on_blur: true,
  always_on_top: true,
  show_in_taskbar: false,
  monitor_mode: "cursor",

  theme_mode: "system",
  accent_mode: "windows",
  custom_accent: "#0078d4",
  backdrop_material: "acrylic",
  backdrop_opacity: 75,
  reduce_motion: false,
  card_labels: "hover",
  show_badge_gif: true,
  show_badge_use_count: true,
  auto_pin_window: false,
  show_badge_folder: false,
  show_badge_tags: false,

  watch_folders: true,
  formats: { png: true, jpg: true, webp: true, gif: true },

  grid_layout: "mosaic",
  tile_size: 104,
  grid_gap: 12,
  image_fit: "contain",
  letterbox_mode: "ambient",
  featured_favorites: false,
  gif_playback: "hover",
  hover_preview: true,
  hover_preview_delay_ms: 600,

  default_click_action: "copy_image",
  copy_quality: "original",
  compact_max_edge: 720,
  copy_and_close: true,
  paste_to_add: true,

  sort_mode: "recent",
  hold_preview_delay_ms: 0,

  sidebar_collapsed: false,

  last_copied_reaction_path: null,

  widget_enabled: false,
  widget_position: "bottom-right",
  widget_opacity: 90,
  widget_scale: 100,

  auto_tag_enabled: false,
  auto_tag_confidence: 65,
  auto_tag_on_import: true,

  auto_check_updates: true,
  update_channel: "stable",
};

export type Reaction = {
  name: string;
  file_name: string;
  root_path: string;
  root_name: string;
  rel_dir: string;
  path: string;
  thumb_path: string | null;
  width: number;
  height: number;
  bytes: number;
  is_gif: boolean;
  favorite: boolean;
  last_used: number | null;
  use_count: number;
  tags: string[];
};

export type LibraryFolderInfo = {
  path: string;
  name: string | null;
  display_name: string;
  enabled: boolean;
  exists: boolean;
  image_count: number;
  is_default_import: boolean;
  overlap_warning: string | null;
};

export type SystemAppearance = {
  theme: "dark" | "light";
  accent: string;
  high_contrast: boolean;
};

export type CacheStats = {
  thumb_count: number;
  thumb_bytes: number;
  usage_count: number;
  image_count: number;
  folder_count: number;
  last_scan_ms: number;
  version: string;
};

export type ScopeFilter = "all" | "favorites" | "recent";

export type FolderFilter = {
  rootPath: string | null;
  relDir: string | null; // null = whole root (or all roots if rootPath is null)
};

export type SettingsCategory =
  | "general"
  | "appearance"
  | "library"
  | "grid"
  | "copy"
  | "shortcuts"
  | "widget"
  | "autotag"
  | "advanced"
  | "about";

export type UpdateStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "up-to-date"; checkedAt: number }
  | { state: "available"; version: string; body?: string }
  | { state: "downloading"; version: string; progress: number }
  | { state: "ready"; version: string }
  | { state: "error"; message: string };
