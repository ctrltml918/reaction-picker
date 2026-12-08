import { IconName, renderIcon } from "../icons";

export type ContextAction = {
  id: string;
  label: string;
  icon: IconName;
  danger?: boolean;
  hidden?: boolean;
};

let ctxMenuEl: HTMLElement | null = null;
let ctxHandler: ((actionId: string) => void) | null = null;

function ensureCtxMenu(): HTMLElement {
  if (!ctxMenuEl) {
    ctxMenuEl = document.getElementById("ctx-menu");
  }
  if (!ctxMenuEl) {
    ctxMenuEl = document.createElement("div");
    ctxMenuEl.id = "ctx-menu";
    ctxMenuEl.className = "ctx-menu fluent-flyout";
    ctxMenuEl.setAttribute("role", "menu");
    ctxMenuEl.hidden = true;
    document.body.appendChild(ctxMenuEl);
  }
  return ctxMenuEl;
}

export function isContextMenuOpen(): boolean {
  return Boolean(ctxMenuEl && !ctxMenuEl.hidden);
}

export function closeContextMenu() {
  if (ctxMenuEl && !ctxMenuEl.hidden) {
    ctxMenuEl.hidden = true;
  }
  ctxHandler = null;
}

export function openContextMenuAt(
  x: number,
  y: number,
  actions: Array<ContextAction | "separator">,
  onAction: (id: string) => void
) {
  const menu = ensureCtxMenu();
  ctxHandler = onAction;
  const nodes: HTMLElement[] = [];

  for (const item of actions) {
    if (item === "separator") {
      const sep = document.createElement("div");
      sep.className = "flyout-sep";
      nodes.push(sep);
      continue;
    }
    if (item.hidden) continue;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "flyout-item" + (item.danger ? " danger" : "");
    btn.setAttribute("role", "menuitem");

    const iconSpan = document.createElement("span");
    iconSpan.className = "flyout-icon";
    iconSpan.innerHTML = renderIcon(item.icon, false);

    const textSpan = document.createElement("span");
    textSpan.className = "flyout-label";
    textSpan.textContent = item.label;

    btn.append(iconSpan, textSpan);
    btn.onclick = (ev) => {
      ev.stopPropagation();
      const cb = ctxHandler;
      closeContextMenu();
      cb?.(item.id);
    };
    nodes.push(btn);
  }

  menu.replaceChildren(...nodes);
  menu.hidden = false;

  const rect = menu.getBoundingClientRect();
  const clampedX = Math.min(x, Math.max(8, window.innerWidth - rect.width - 8));
  const clampedY = Math.min(y, Math.max(8, window.innerHeight - rect.height - 8));
  menu.style.left = `${Math.round(clampedX)}px`;
  menu.style.top = `${Math.round(clampedY)}px`;
}

window.addEventListener("click", (ev) => {
  if (ctxMenuEl && !ctxMenuEl.hidden && !ctxMenuEl.contains(ev.target as Node)) {
    closeContextMenu();
  }
});
