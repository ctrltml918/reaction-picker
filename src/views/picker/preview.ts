import type { Reaction } from "../../core/types";

export type PreviewState = {
  reaction: Reaction;
  left: number;
  top: number;
};

type PreviewListener = (preview: PreviewState | null) => void;

let hoverTimer: number | undefined;
let previewKeyActive = false;
let preview: PreviewState | null = null;
const listeners = new Set<PreviewListener>();

function publish() {
  for (const listener of listeners) listener(preview);
}

export function getPreview(): PreviewState | null {
  return preview;
}

export function subscribeToPreview(listener: PreviewListener): () => void {
  listeners.add(listener);
  listener(preview);
  return () => listeners.delete(listener);
}

export function isPreviewKeyActive(): boolean {
  return previewKeyActive;
}

export function setPreviewHoverTimer(fn: () => void, delayMs: number) {
  if (hoverTimer !== undefined) window.clearTimeout(hoverTimer);
  hoverTimer = window.setTimeout(fn, delayMs);
}

export function clearPreviewHoverTimer() {
  if (hoverTimer !== undefined) {
    window.clearTimeout(hoverTimer);
    hoverTimer = undefined;
  }
}

export function showPreview(reaction: Reaction, anchorEl?: Element, fromKey = false) {
  if (fromKey) previewKeyActive = true;

  const width = 256;
  const height = 264;
  let left: number;
  let top: number;
  if (anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    const placeRight = rect.right + 12 + width <= window.innerWidth - 8;
    left = placeRight ? rect.right + 10 : Math.max(8, rect.left - width - 10);
    top = Math.max(8, Math.min(rect.top, window.innerHeight - height - 12));
  } else {
    left = Math.max(8, Math.round((window.innerWidth - width) / 2));
    top = Math.max(8, Math.round((window.innerHeight - height) / 2));
  }

  preview = { reaction, left: Math.round(left), top: Math.round(top) };
  publish();
}

export function hidePreview() {
  clearPreviewHoverTimer();
  previewKeyActive = false;
  if (preview === null) return;
  preview = null;
  publish();
}
