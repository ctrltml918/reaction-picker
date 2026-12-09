import { createSettingsCard } from "../../../components/settings-card";
import { createToggle } from "../../../components/toggle";
import { createSlider } from "../../../components/slider";
import { api } from "../../../core/tauri";
import { showToast } from "../../../core/toast";
import { Preferences } from "../../../core/types";

export async function renderAutoTagCards(
  prefs: Preferences,
  updatePrefs: (patch: Partial<Preferences>) => Promise<void>
): Promise<HTMLElement[]> {
  const enabledToggle = createToggle(prefs.auto_tag_enabled, "Enable auto-tagging", (v) =>
    updatePrefs({ auto_tag_enabled: v })
  );

  const onImportToggle = createToggle(prefs.auto_tag_on_import, "Tag on import", (v) =>
    updatePrefs({ auto_tag_on_import: v })
  );

  const confidenceSlider = createSlider({
    min: 0,
    max: 100,
    value: prefs.auto_tag_confidence,
    ariaLabel: "Auto-tag confidence threshold",
    formatValue: (v) => `${v}%`,
    onChange: (v) => updatePrefs({ auto_tag_confidence: v }),
  });

  const tagAllBtn = document.createElement("button");
  tagAllBtn.type = "button";
  tagAllBtn.textContent = "Tag all untagged reactions";
  tagAllBtn.className = "primary-btn";
  tagAllBtn.onclick = async () => {
    try {
      const count = await api.autoTagAll();
      showToast(`Auto-tagged ${count} reactions`);
    } catch (e) {
      showToast(`Auto-tag all failed: ${e}`, true);
    }
  };

  return [
    createSettingsCard({
      icon: "image",
      title: "Auto-tagging",
      description:
        "Automatically suggest tags for reactions based on image content (colors, aspect ratio, size). Runs locally on-device.",
      control: enabledToggle,
      searchKeywords: "auto tag ml image classification",
    }),
    createSettingsCard({
      icon: "folderAdd",
      title: "Tag on import",
      description: "Automatically suggest tags when new reactions are imported into the library.",
      control: onImportToggle,
      searchKeywords: "auto tag import",
    }),
    createSettingsCard({
      icon: "sun",
      title: "Confidence threshold",
      description: "Minimum confidence (0-100%) required to suggest a tag.",
      control: confidenceSlider,
      searchKeywords: "confidence threshold auto tag",
    }),
    createSettingsCard({
      icon: "play",
      title: "Auto-tag actions",
      description: "Run auto-tagging across your entire library for untagged reactions.",
      footer: tagAllBtn,
      searchKeywords: "auto tag all reactions",
    }),
  ];
}
