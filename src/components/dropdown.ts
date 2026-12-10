import type { IconName } from "../icons";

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

export type DropdownOptions = {
  align?: "left" | "right";
  minWidth?: number;
  maxHeight?: number;
};

export type DropdownState = {
  id: number;
  anchor: HTMLElement;
  items: DropdownItem[];
  options: DropdownOptions;
  left: number;
  top: number;
};

type DropdownListener = (dropdown: DropdownState | null) => void;

let activeDropdown: DropdownState | null = null;
let nextDropdownId = 0;
let onSelect: ((id: string) => void) | null = null;
const listeners = new Set<DropdownListener>();

function publish() {
  for (const listener of listeners) listener(activeDropdown);
}

export function getDropdown(): DropdownState | null {
  return activeDropdown;
}

export function subscribeToDropdown(listener: DropdownListener): () => void {
  listeners.add(listener);
  listener(activeDropdown);
  return () => listeners.delete(listener);
}

export function closeDropdown() {
  if (!activeDropdown) return;
  activeDropdown.anchor.setAttribute("aria-expanded", "false");
  activeDropdown = null;
  onSelect = null;
  publish();
}

export function isDropdownOpen(): boolean {
  return activeDropdown !== null;
}

export function selectDropdownItem(id: string) {
  const callback = onSelect;
  closeDropdown();
  callback?.(id);
}

export function openDropdown(
  anchor: HTMLElement,
  items: DropdownItem[],
  callback: (id: string) => void,
  options: DropdownOptions = {},
) {
  if (activeDropdown?.anchor === anchor) {
    closeDropdown();
    return;
  }
  closeDropdown();

  const rect = anchor.getBoundingClientRect();
  const width = options.minWidth ?? 180;
  const left = options.align === "right" ? rect.right - width : rect.left;
  anchor.setAttribute("aria-expanded", "true");
  activeDropdown = {
    id: ++nextDropdownId,
    anchor,
    items,
    options,
    left: Math.max(8, Math.min(left, window.innerWidth - width - 8)),
    top: rect.bottom + 4,
  };
  onSelect = callback;
  publish();
}
