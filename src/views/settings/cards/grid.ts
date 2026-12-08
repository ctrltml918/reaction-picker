import { createSegmented } from "../../../components/segmented";
import { createSettingsCard } from "../../../components/settings-card";
import { createSlider } from "../../../components/slider";
import { createToggle } from "../../../components/toggle";
import { Preferences } from "../../../core/types";

function createLayoutRadioCards(
  active: Preferences["grid_layout"],
  onSelect: (val: Preferences["grid_layout"]) => void
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "layout-radio-group";
  wrap.setAttribute("role", "radiogroup");
  wrap.setAttribute("aria-label", "Grid layout");

  const modes: Array<{
    value: Preferences["grid_layout"];
    label: string;
    desc: string;
    previewClass: string;
  }> = [
    {
      value: "mosaic",
      label: "Mosaic",
      desc: "Aspect-aware spans",
      previewClass: "preview-mosaic",
    },
    {
      value: "justified",
      label: "Justified",
      desc: "Equal-height rows",
      previewClass: "preview-justified",
    },
    {
      value: "uniform",
      label: "Uniform",
      desc: "Fixed square grid",
      previewClass: "preview-uniform",
    },
  ];

  const buttons = modes.map((m) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "layout-radio-card" + (m.value === active ? " active" : "");
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(m.value === active));

    const preview = document.createElement("div");
    preview.className = `layout-mini ${m.previewClass}`;
    for (let i = 0; i < 6; i++) {
      const box = document.createElement("span");
      preview.appendChild(box);
    }

    const title = document.createElement("strong");
    title.textContent = m.label;
    const sub = document.createElement("small");
    sub.textContent = m.desc;

    btn.append(preview, title, sub);
    btn.onclick = () => {
      buttons.forEach((b) => {
        const isSel = b === btn;
        b.classList.toggle("active", isSel);
        b.setAttribute("aria-checked", String(isSel));
      });
      onSelect(m.value);
    };
    return btn;
  });

  wrap.replaceChildren(...buttons);
  return wrap;
}

export function renderGridCards(
  prefs: Preferences,
  updatePrefs: (patch: Partial<Preferences>) => Promise<void>
): HTMLElement[] {
  return [
    createSettingsCard({
      icon: "mosaic",
      title: "Grid layout",
      description: "Choose how reaction tiles are arranged in the picker.",
      footer: createLayoutRadioCards(prefs.grid_layout, (v) =>
        updatePrefs({ grid_layout: v })
      ),
      stacked: true,
      searchKeywords: "mosaic justified uniform masonry rows",
    }),
    createSettingsCard({
      icon: "grid",
      title: "Tile size",
      description: "Controls base row height in Mosaic/Justified modes and minimum column width in Uniform mode.",
      control: createSlider({
        min: 72,
        max: 168,
        step: 4,
        value: prefs.tile_size,
        ariaLabel: "Tile size",
        formatValue: (v) => `${v}px`,
        onChange: (v) => updatePrefs({ tile_size: v }),
      }),
      searchKeywords: "size density compact comfortable scale",
    }),
    createSettingsCard({
      icon: "options",
      title: "Grid spacing",
      description: "Gap between reaction tiles.",
      control: createSlider({
        min: 4,
        max: 20,
        step: 2,
        value: prefs.grid_gap,
        ariaLabel: "Grid spacing",
        formatValue: (v) => `${v}px`,
        onChange: (v) => updatePrefs({ grid_gap: v }),
      }),
      searchKeywords: "gap gutter padding margin",
    }),
    createSettingsCard({
      icon: "image",
      title: "Image fit",
      description: "Contain shows the full image without cropping; Crop fills the tile edge-to-edge.",
      control: createSegmented(
        [
          { value: "contain", label: "Contain" },
          { value: "crop", label: "Crop" },
        ],
        prefs.image_fit,
        "Image fit",
        (v) => updatePrefs({ image_fit: v })
      ),
      searchKeywords: "contain cover crop letterbox aspect",
    }),
    createSettingsCard({
      icon: "color",
      title: "Contain letterbox",
      description: "Background fill behind contained images.",
      control: createSegmented(
        [
          { value: "ambient", label: "Ambient blur" },
          { value: "neutral", label: "Neutral" },
          { value: "solid", label: "Solid" },
        ],
        prefs.letterbox_mode,
        "Contain letterbox",
        (v) => updatePrefs({ letterbox_mode: v })
      ),
      searchKeywords: "ambient blur backdrop scrim transparent",
    }),
    createSettingsCard({
      icon: "star",
      title: "Featured favorite tiles",
      description: "Give favorited reactions larger 2×2 tiles in Mosaic mode.",
      control: createToggle(prefs.featured_favorites, "Featured favorite tiles", (v) =>
        updatePrefs({ featured_favorites: v })
      ),
      searchKeywords: "featured 2x2 favorites highlight",
    }),
    createSettingsCard({
      icon: "gif",
      title: "Animated GIF playback",
      description: "Keep GIFs as static first frames in the grid until hovered or selected for smoother scrolling.",
      control: createSegmented(
        [
          { value: "always", label: "Always" },
          { value: "hover", label: "On hover" },
          { value: "never", label: "Never" },
        ],
        prefs.gif_playback,
        "Animated GIF playback",
        (v) => updatePrefs({ gif_playback: v })
      ),
      searchKeywords: "gif animation performance",
    }),
    createSettingsCard({
      icon: "play",
      title: "Hover preview",
      description: "Show an enlarged preview card after resting the pointer on a tile.",
      control: createToggle(prefs.hover_preview, "Hover preview", (v) =>
        updatePrefs({ hover_preview: v })
      ),
      footer: prefs.hover_preview
        ? createSlider({
            min: 200,
            max: 1400,
            step: 50,
            value: prefs.hover_preview_delay_ms,
            ariaLabel: "Hover preview delay",
            formatValue: (v) => `${v}ms`,
            onChange: (v) => updatePrefs({ hover_preview_delay_ms: v }),
          })
        : undefined,
      searchKeywords: "preview popup hover delay",
    }),
  ];
}
