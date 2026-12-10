type Listener = (visible: boolean) => void;

let visible = false;
const listeners = new Set<Listener>();

export function setDropOverlayVisible(nextVisible: boolean) {
  visible = nextVisible;
  for (const listener of listeners) listener(visible);
}

export function getDropOverlayVisible(): boolean {
  return visible;
}

export function subscribeToDropOverlay(listener: Listener): () => void {
  listeners.add(listener);
  listener(visible);
  return () => listeners.delete(listener);
}
