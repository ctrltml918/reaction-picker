import { Preferences, SystemAppearance } from "./types";

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [0, 120, 212];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function resolveEffectiveTheme(
  prefs: Preferences,
  sys: SystemAppearance
): "dark" | "light" {
  if (prefs.theme_mode === "light") return "light";
  if (prefs.theme_mode === "dark") return "dark";
  return sys.theme;
}

export function applyAppearanceToDocument(
  prefs: Preferences,
  sys: SystemAppearance
): "dark" | "light" {
  const effectiveTheme = resolveEffectiveTheme(prefs, sys);
  const body = document.body;

  body.classList.toggle("dark-theme", effectiveTheme === "dark");
  body.classList.toggle("light-theme", effectiveTheme === "light");
  body.classList.toggle("high-contrast", sys.high_contrast);
  body.classList.toggle("reduce-motion", prefs.reduce_motion);
  body.dataset.material = sys.high_contrast ? "solid" : prefs.backdrop_material;

  const accentHex =
    sys.high_contrast || prefs.accent_mode === "windows"
      ? sys.accent
      : prefs.custom_accent;

  const rgb = parseHex(accentHex);
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--accent", accentHex);
  rootStyle.setProperty("--accent-rgb", `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`);
  rootStyle.setProperty(
    "--accent-hover",
    effectiveTheme === "dark"
      ? mixRgb(rgb, [255, 255, 255], 0.14)
      : mixRgb(rgb, [0, 0, 0], 0.12)
  );
  rootStyle.setProperty(
    "--accent-pressed",
    effectiveTheme === "dark"
      ? mixRgb(rgb, [0, 0, 0], 0.15)
      : mixRgb(rgb, [0, 0, 0], 0.22)
  );
  rootStyle.setProperty("--accent-soft", `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.22)`);

  // Perceived luminance determines readable text on accent surfaces
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  rootStyle.setProperty("--text-on-accent", luminance > 0.64 ? "#000000" : "#ffffff");

  // Surface opacity scaled smoothly when using acrylic/mica
  const alphaFactor = prefs.backdrop_material === "solid" || sys.high_contrast
    ? 1
    : Math.max(0.28, Math.min(0.96, prefs.backdrop_opacity / 100));
  rootStyle.setProperty("--surface-alpha", alphaFactor.toFixed(2));
  rootStyle.setProperty("--tile-size", `${prefs.tile_size}px`);
  rootStyle.setProperty("--grid-gap", `${prefs.grid_gap}px`);

  return effectiveTheme;
}
