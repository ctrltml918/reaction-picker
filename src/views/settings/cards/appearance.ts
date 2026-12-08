import { createSegmented } from "../../../components/segmented";
import {
  createSelect,
  createSettingsCard,
  createSettingsExpander,
} from "../../../components/settings-card";
import { createSlider } from "../../../components/slider";
import { createToggle } from "../../../components/toggle";
import { Preferences } from "../../../core/types";

export function renderAppearanceCards(
  prefs: Preferences,
  updatePrefs: (patch: Partial<Preferences>) => Promise<void>
): HTMLElement[] {
  const accentWrap = document.createElement("div");
  accentWrap.className = "accent-control-row";

  const colorInput = document.createElement("input");
  colorInput.type = "color";
  colorInput.className = "accent-color-input";
  colorInput.value = prefs.custom_accent;
  colorInput.hidden = prefs.accent_mode !== "custom";
  colorInput.setAttribute("aria-label", "Custom accent color");
  colorInput.onchange = () => updatePrefs({ custom_accent: colorInput.value });

  const accentSeg = createSegmented(
    [
      { value: "windows", label: "Windows" },
      { value: "custom", label: "Custom" },
    ],
    prefs.accent_mode,
    "Accent color source",
    (v) => {
      colorInput.hidden = v !== "custom";
      updatePrefs({ accent_mode: v });
    }
  );
  accentWrap.append(accentSeg, colorInput);

  const badgesBody = document.createElement("div");
  badgesBody.className = "expander-stack";

  const makeBadgeRow = (label: string, checked: boolean, onChange: (v: boolean) => void) => {
    const row = document.createElement("div");
    row.className = "expander-row";
    const span = document.createElement("span");
    span.textContent = label;
    row.append(span, createToggle(checked, label, onChange));
    return row;
  };

  badgesBody.append(
    makeBadgeRow("GIF indicator badge", prefs.show_badge_gif, (v) =>
      updatePrefs({ show_badge_gif: v })
    ),
    makeBadgeRow("Use count badge (10+ copies)", prefs.show_badge_use_count, (v) =>
      updatePrefs({ show_badge_use_count: v })
    ),
    makeBadgeRow("Folder badge on tiles", prefs.show_badge_folder, (v) =>
      updatePrefs({ show_badge_folder: v })
    ),
    makeBadgeRow("Tag pills on tiles", prefs.show_badge_tags, (v) =>
      updatePrefs({ show_badge_tags: v })
    )
  );

  return [
    createSettingsCard({
      icon: "systemTheme",
      title: "Theme",
      description: "Follow your Windows color mode or lock to light or dark.",
      control: createSegmented(
        [
          { value: "system", label: "System", icon: "systemTheme" },
          { value: "light", label: "Light", icon: "sun" },
          { value: "dark", label: "Dark", icon: "moon" },
        ],
        prefs.theme_mode,
        "Theme",
        (v) => updatePrefs({ theme_mode: v })
      ),
      searchKeywords: "dark light system appearance",
    }),
    createSettingsCard({
      icon: "color",
      title: "Accent color",
      description: "Use your Windows accent color (forced in High Contrast) or pick a custom tint.",
      control: accentWrap,
      searchKeywords: "accent highlight color windows",
    }),
    createSettingsCard({
      icon: "desktop",
      title: "Window backdrop",
      description: "Acrylic blurs the desktop behind the window; Mica samples wallpaper on Windows 11; Solid guarantees contrast.",
      control: createSelect(
        [
          { value: "acrylic", label: "Acrylic (default)" },
          { value: "mica", label: "Mica (Win 11)" },
          { value: "solid", label: "Solid" },
        ],
        prefs.backdrop_material,
        "Window backdrop",
        (v) => updatePrefs({ backdrop_material: v })
      ),
      searchKeywords: "material acrylic mica solid glass transparency",
    }),
    createSettingsCard({
      icon: "options",
      title: "Surface opacity",
      description: "Adjust translucency when Acrylic or Mica is active.",
      control: createSlider({
        min: 30,
        max: 100,
        step: 5,
        value: prefs.backdrop_opacity,
        ariaLabel: "Surface opacity",
        formatValue: (v) => `${v}%`,
        onChange: (v) => updatePrefs({ backdrop_opacity: v }),
      }),
      searchKeywords: "transparency alpha opacity blur",
    }),
    createSettingsCard({
      icon: "play",
      title: "Reduce motion",
      description: "Minimize hover and view transition animations.",
      control: createToggle(prefs.reduce_motion, "Reduce motion", (v) =>
        updatePrefs({ reduce_motion: v })
      ),
      searchKeywords: "animation motion accessibility",
    }),
    createSettingsCard({
      icon: "edit",
      title: "Tile labels",
      description: "Choose when image names appear over reaction tiles.",
      control: createSegmented(
        [
          { value: "always", label: "Always" },
          { value: "hover", label: "On hover" },
          { value: "never", label: "Never" },
        ],
        prefs.card_labels,
        "Tile labels",
        (v) => updatePrefs({ card_labels: v })
      ),
      searchKeywords: "filename label title overlay",
    }),
    createSettingsExpander({
      icon: "tag",
      title: "Tile badges",
      description: "Toggle which metadata badges appear on reaction tiles.",
      body: badgesBody,
      searchKeywords: "gif badge use count folder tags",
    }),
  ];
}
