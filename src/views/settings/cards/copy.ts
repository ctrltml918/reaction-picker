import { createSegmented } from "../../../components/segmented";
import { createSettingsCard } from "../../../components/settings-card";
import { createToggle } from "../../../components/toggle";
import { Preferences } from "../../../core/types";

export function renderCopyCards(
  prefs: Preferences,
  updatePrefs: (patch: Partial<Preferences>) => Promise<void>
): HTMLElement[] {
  return [
    createSettingsCard({
      icon: "copy",
      title: "Default click action",
      description: "Choose what clicking or pressing Enter on a single reaction copies to the clipboard.",
      control: createSegmented(
        [
          { value: "copy_image", label: "Copy image" },
          { value: "copy_file", label: "Copy as file" },
        ],
        prefs.default_click_action,
        "Default click action",
        (v) => updatePrefs({ default_click_action: v })
      ),
      searchKeywords: "clipboard image file click enter",
    }),
    createSettingsCard({
      icon: "image",
      title: "Copy quality",
      description: "Compact resizes static images for faster pasting in Discord or Slack. GIFs always stay untouched.",
      control: createSegmented(
        [
          { value: "original", label: "Original" },
          { value: "compact", label: "Compact" },
        ],
        prefs.copy_quality,
        "Copy quality",
        (v) => updatePrefs({ copy_quality: v })
      ),
      searchKeywords: "resize discord slack quality compact original",
    }),
    createSettingsCard({
      icon: "options",
      title: "Compact max edge",
      description: "Maximum pixel dimension when Compact copy quality is active.",
      control: createSegmented(
        [
          { value: "480", label: "480px" },
          { value: "720", label: "720px" },
          { value: "1080", label: "1080px" },
        ],
        String(prefs.compact_max_edge) as "480" | "720" | "1080",
        "Compact max edge",
        (v) => updatePrefs({ compact_max_edge: Number(v) as 480 | 720 | 1080 })
      ),
      searchKeywords: "480 720 1080 resolution resize",
    }),
    createSettingsCard({
      icon: "dismiss",
      title: "Copy and close",
      description: "Automatically hide the picker immediately after copying a reaction.",
      control: createToggle(prefs.copy_and_close, "Copy and close", (v) =>
        updatePrefs({ copy_and_close: v })
      ),
      searchKeywords: "auto close hide after copy",
    }),
    createSettingsCard({
      icon: "paste",
      title: "Paste-to-add from clipboard",
      description: "Allow pressing Ctrl+V in the picker to save clipboard images directly into your library.",
      control: createToggle(prefs.paste_to_add, "Paste-to-add from clipboard", (v) =>
        updatePrefs({ paste_to_add: v })
      ),
      searchKeywords: "paste ctrl+v import screenshot",
    }),
    createSettingsCard({
      icon: "file",
      title: "Multi-select copy behavior",
      description: "Ctrl+Click or Shift+Click multiple reactions, then press Enter to copy them as Windows file drop entries.",
      searchKeywords: "multi select bulk files",
    }),
  ];
}
