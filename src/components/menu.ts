import type { IconName } from "../icons";

export type ContextAction = {
  id: string;
  label: string;
  icon: IconName;
  danger?: boolean;
  hidden?: boolean;
};

export type ContextMenuState = {
  x: number;
  y: number;
  actions: Array<ContextAction | "separator">;
};

type MenuListener = (menu: ContextMenuState | null) => void;

let menu: ContextMenuState | null = null;
let ctxHandler: ((actionId: string) => void) | null = null;
const listeners = new Set<MenuListener>();

function publish() {
  for (const listener of listeners) listener(menu);
}

export function getContextMenu(): ContextMenuState | null {
  return menu;
}

export function subscribeToContextMenu(listener: MenuListener): () => void {
  listeners.add(listener);
  listener(menu);
  return () => listeners.delete(listener);
}

export function isContextMenuOpen(): boolean {
  return menu !== null;
}

export function closeContextMenu() {
  menu = null;
  ctxHandler = null;
  publish();
}

export function selectContextAction(actionId: string) {
  const callback = ctxHandler;
  closeContextMenu();
  callback?.(actionId);
}

export function openContextMenuAt(
  x: number,
  y: number,
  actions: Array<ContextAction | "separator">,
  onAction: (id: string) => void,
) {
  ctxHandler = onAction;
  menu = { x, y, actions: actions.filter((action) => action === "separator" || !action.hidden) };
  publish();
}
