import { DEFAULT_PREFERENCES, Preferences } from "./types";

export function normalizeHexColor(raw: string): string {
  const trimmed = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toLowerCase()}`;
  }
  return DEFAULT_PREFERENCES.custom_accent;
}

export function normalizeClientPreferences(
  input: Partial<Preferences> & { density?: string; theme?: string }
): Preferences {
  const merged: Preferences = {
    ...DEFAULT_PREFERENCES,
    ...input,
    formats: {
      ...DEFAULT_PREFERENCES.formats,
      ...(input.formats ?? {}),
    },
  };

  if (!input.theme_mode && (input.theme === "light" || input.theme === "dark")) {
    merged.theme_mode = input.theme;
  }
  if (input.tile_size === undefined && input.density === "compact") {
    merged.tile_size = 80;
    merged.grid_gap = 8;
  }

  merged.tile_size = Math.max(72, Math.min(168, Math.round(merged.tile_size)));
  merged.grid_gap = Math.max(4, Math.min(20, Math.round(merged.grid_gap)));
  merged.backdrop_opacity = Math.max(20, Math.min(100, Math.round(merged.backdrop_opacity)));
  merged.hover_preview_delay_ms = Math.max(
    150,
    Math.min(2000, Math.round(merged.hover_preview_delay_ms))
  );
  merged.hold_preview_delay_ms = Math.max(
    0,
    Math.min(1000, Math.round(merged.hold_preview_delay_ms))
  );
  merged.custom_accent = normalizeHexColor(merged.custom_accent);

  merged.widget_opacity = Math.max(20, Math.min(100, Math.round(merged.widget_opacity)));
  merged.widget_scale = Math.max(50, Math.min(200, Math.round(merged.widget_scale)));

  merged.auto_tag_confidence = Math.max(0, Math.min(100, Math.round(merged.auto_tag_confidence)));

  if (
    merged.compact_max_edge !== 480 &&
    merged.compact_max_edge !== 720 &&
    merged.compact_max_edge !== 1080
  ) {
    merged.compact_max_edge = 720;
  }

  if (
    !merged.formats.png &&
    !merged.formats.jpg &&
    !merged.formats.webp &&
    !merged.formats.gif
  ) {
    merged.formats.png = true;
  }

  return merged;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
