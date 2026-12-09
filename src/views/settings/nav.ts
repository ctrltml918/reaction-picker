import { SettingsCategory } from "../../core/types";
import { IconName, renderIcon } from "../../icons";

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

export function renderSettingsNav(
  active: SettingsCategory,
  disabled: boolean,
  onSelect: (cat: SettingsCategory) => void
) {
  const nav = document.getElementById("settings-nav")!;
  const nodes = SETTINGS_CATEGORIES.map((cat) => {
    const isSelected = !disabled && cat.id === active;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "settings-nav-item" + (isSelected ? " active" : "");
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(isSelected));
    btn.innerHTML = `<span class="nav-ic">${renderIcon(cat.icon, isSelected)}</span><span>${cat.label}</span>`;
    btn.onclick = () => onSelect(cat.id);
    return btn;
  });
  nav.replaceChildren(...nodes);
}
