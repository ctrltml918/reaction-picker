import { createSelect, createSettingsCard } from "../../../components/settings-card";
import { createToggle } from "../../../components/toggle";
import { createSlider } from "../../../components/slider";
import { api } from "../../../core/tauri";
import { showToast } from "../../../core/toast";
import { Preferences } from "../../../core/types";

export async function renderWidgetCards(
  prefs: Preferences,
  updatePrefs: (patch: Partial<Preferences>) => Promise<void>
): Promise<HTMLElement[]> {
  const enabledToggle = createToggle(prefs.widget_enabled, "Enable floating widget", async (v) => {
    await updatePrefs({ widget_enabled: v });
    if (v) {
      await api.widgetCreate().catch((e) => showToast(`Widget failed to start: ${e}`, true));
    }
  });

  const positionSelect = createSelect(
    [
      { value: "bottom-right", label: "Bottom-right" },
      { value: "bottom-left", label: "Bottom-left" },
      { value: "top-right", label: "Top-right" },
      { value: "top-left", label: "Top-left" },
    ],
    prefs.widget_position,
    "Widget position",
    (v) => updatePrefs({ widget_position: v as any })
  );

  const opacitySlider = createSlider({
    min: 20,
    max: 100,
    value: prefs.widget_opacity,
    ariaLabel: "Widget opacity",
    formatValue: (v) => `${v}%`,
    onChange: (v) => updatePrefs({ widget_opacity: v }),
  });

  const scaleSlider = createSlider({
    min: 50,
    max: 200,
    value: prefs.widget_scale,
    ariaLabel: "Widget scale",
    formatValue: (v) => `${v}%`,
    onChange: (v) => updatePrefs({ widget_scale: v }),
  });

  const showBtn = document.createElement("button");
  showBtn.type = "button";
  showBtn.textContent = "Show widget now";
  showBtn.className = "primary-btn";
  showBtn.onclick = async () => {
    await api.widgetCreate().catch((e) => showToast(String(e), true));
    await api.widgetShow().catch((e) => showToast(String(e), true));
  };

  const hideBtn = document.createElement("button");
  hideBtn.type = "button";
  hideBtn.textContent = "Hide widget";
  hideBtn.className = "btn";
  hideBtn.onclick = async () => {
    await api.widgetHide().catch((e) => showToast(String(e), true));
  };

  const footerText = document.createElement("div");
  footerText.textContent =
    "When enabled, the widget appears on screen and stays available even when the main window is hidden.";

  const footerWrap = document.createElement("div");
  footerWrap.className = "btn-row";
  footerWrap.append(showBtn, hideBtn);

  return [
    createSettingsCard({
      icon: "desktop",
      title: "Floating widget",
      description:
        "A small always-on-top button pinned to a screen edge. Click it to open a compact picker with your recent and favorite reactions.",
      control: enabledToggle,
      footer: footerText,
      searchKeywords: "widget floating button mini picker overlay",
    }),
    createSettingsCard({
      icon: "options",
      title: "Widget position",
      description: "Choose which screen corner the widget is pinned to.",
      control: positionSelect,
      searchKeywords: "widget position corner screen edge",
    }),
    createSettingsCard({
      icon: "sun",
      title: "Widget opacity",
      description: "How translucent the widget button is.",
      control: opacitySlider,
      searchKeywords: "widget opacity transparency",
    }),
    createSettingsCard({
      icon: "image",
      title: "Widget scale",
      description: "Size of the widget button (50% to 200%).",
      control: scaleSlider,
      searchKeywords: "widget scale size",
    }),
    createSettingsCard({
      icon: "play",
      title: "Widget controls",
      description: "Show or hide the floating widget button immediately.",
      footer: footerWrap,
      searchKeywords: "widget show hide toggle",
    }),
  ];
}
