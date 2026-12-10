import { SettingsCategory } from "../../core/types";
import { IconName } from "../../icons";

export const SETTINGS_CATEGORIES: Array<{
  id: SettingsCategory;
  label: string;
  icon: IconName;
}> = [
  { id: "general", label: "General", icon: "options" },
  { id: "appearance", label: "Appearance", icon: "color" },
  { id: "library", label: "Library", icon: "folder" },
  { id: "grid", label: "Grid", icon: "mosaic" },
  { id: "copy", label: "Copy & Clipboard", icon: "copy" },
  { id: "shortcuts", label: "Shortcuts", icon: "keyboard" },
  { id: "widget", label: "Widget", icon: "desktop" },
  { id: "autotag", label: "Auto-Tag", icon: "image" },
  { id: "advanced", label: "Advanced", icon: "wrench" },
  { id: "about", label: "About", icon: "info" },
];
