import { IconName, renderIcon } from "../icons";

export type DropdownItem =
  | { type: "header"; label: string }
  | { type: "separator" }
  | {
      type: "item";
      id: string;
      label: string;
      icon?: IconName;
      checked?: boolean;
      indent?: boolean;
      count?: number;
      danger?: boolean;
      shortcut?: string;
    };

let activeFlyout: HTMLElement | null = null;
let activeAnchor: HTMLElement | null = null;

export function closeDropdown() {
  if (activeFlyout) {
    activeFlyout.remove();
    activeFlyout = null;
  }
  if (activeAnchor) {
    activeAnchor.setAttribute("aria-expanded", "false");
    activeAnchor = null;
  }
}

export function isDropdownOpen(): boolean {
  return activeFlyout !== null;
}

export function openDropdown(
  anchor: HTMLElement,
  items: DropdownItem[],
  onSelect: (id: string) => void,
  options: { align?: "left" | "right"; minWidth?: number; maxHeight?: number } = {}
) {
  if (activeAnchor === anchor) {
    closeDropdown();
    return;
  }
  closeDropdown();

  const flyout = document.createElement("div");
  flyout.className = "fluent-flyout";
  flyout.setAttribute("role", "menu");
  if (options.minWidth) flyout.style.minWidth = `${options.minWidth}px`;
  if (options.maxHeight) flyout.style.maxHeight = `${options.maxHeight}px`;

  for (const entry of items) {
    if (entry.type === "separator") {
      const sep = document.createElement("div");
      sep.className = "flyout-sep";
      flyout.appendChild(sep);
      continue;
    }
    if (entry.type === "header") {
      const hdr = document.createElement("div");
      hdr.className = "flyout-header";
      hdr.textContent = entry.label;
      flyout.appendChild(hdr);
      continue;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "flyout-item";
    if (entry.checked) btn.classList.add("active");
    if (entry.indent) btn.classList.add("indented");
    if (entry.danger) btn.classList.add("danger");
    btn.setAttribute("role", "menuitemradio");
    btn.setAttribute("aria-checked", String(Boolean(entry.checked)));

    const checkSlot = document.createElement("span");
    checkSlot.className = "flyout-check";
    if (entry.checked) {
      checkSlot.innerHTML = renderIcon("checkmark", false);
    }

    const iconSlot = entry.icon
      ? (() => {
          const s = document.createElement("span");
          s.className = "flyout-icon";
          s.innerHTML = renderIcon(entry.icon, Boolean(entry.checked));
          return s;
        })()
      : null;

    const label = document.createElement("span");
    label.className = "flyout-label";
    label.textContent = entry.label;

    btn.append(checkSlot);
    if (iconSlot) btn.append(iconSlot);
    btn.append(label);

    if (entry.count !== undefined) {
      const badge = document.createElement("span");
      badge.className = "flyout-meta";
      badge.textContent = String(entry.count);
      btn.append(badge);
    } else if (entry.shortcut) {
      const kbd = document.createElement("span");
      kbd.className = "flyout-meta";
      kbd.textContent = entry.shortcut;
      btn.append(kbd);
    }

    btn.onclick = (ev) => {
      ev.stopPropagation();
      closeDropdown();
      onSelect(entry.id);
    };

    flyout.appendChild(btn);
  }

  document.body.appendChild(flyout);
  activeFlyout = flyout;
  activeAnchor = anchor;
  anchor.setAttribute("aria-expanded", "true");

  const rect = anchor.getBoundingClientRect();
  const popRect = flyout.getBoundingClientRect();
  const margin = 8;

  const desiredLeft =
    options.align === "right" ? rect.right - popRect.width : rect.left;
  const left = Math.max(
    margin,
    Math.min(desiredLeft, window.innerWidth - popRect.width - margin)
  );
  let top = rect.bottom + 4;
  if (top + popRect.height > window.innerHeight - margin) {
    top = Math.max(margin, rect.top - popRect.height - 4);
  }

  flyout.style.left = `${Math.round(left)}px`;
  flyout.style.top = `${Math.round(top)}px`;
}

window.addEventListener("click", (ev) => {
  if (!activeFlyout) return;
  const target = ev.target as Node;
  if (!activeFlyout.contains(target) && !activeAnchor?.contains(target)) {
    closeDropdown();
  }
});
