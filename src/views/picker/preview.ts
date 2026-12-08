import { resolveAssetUrl } from "../../core/tauri";
import { Reaction } from "../../core/types";

let hoverTimer: number | undefined;
let previewKeyActive = false;

function getEls() {
  return {
    overlay: document.getElementById("preview-overlay")!,
    img: document.getElementById("preview-img") as HTMLImageElement,
    title: document.getElementById("preview-title")!,
    sub: document.getElementById("preview-sub")!,
  };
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

export function showPreview(r: Reaction, anchorEl?: Element, fromKey = false) {
  const { overlay, img, title, sub } = getEls();
  if (fromKey) previewKeyActive = true;

  const src = resolveAssetUrl(r.path);
  if (img.dataset.srcPath !== r.path) {
    img.dataset.srcPath = r.path;
    img.src = src;
  }
  title.textContent = r.name;

  const metaParts: string[] = [];
  const dirLabel = [r.root_name, r.rel_dir].filter(Boolean).join(" / ");
  if (dirLabel) metaParts.push(dirLabel);
  if (r.width > 1 && r.height > 1) metaParts.push(`${r.width}×${r.height}`);
  if (r.is_gif) metaParts.push("GIF");
  if (r.use_count > 0) metaParts.push(`${r.use_count}× used`);
  if (r.tags.length > 0) metaParts.push(r.tags.map((t) => `#${t}`).join(" "));
  sub.textContent = metaParts.join(" · ");
  overlay.hidden = false;

  const pw = 256;
  const ph = 264;
  if (anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    const placeRight = rect.right + 12 + pw <= window.innerWidth - 8;
    const x = placeRight ? rect.right + 10 : Math.max(8, rect.left - pw - 10);
    const y = Math.max(8, Math.min(rect.top, window.innerHeight - ph - 12));
    overlay.style.left = `${Math.round(x)}px`;
    overlay.style.top = `${Math.round(y)}px`;
  } else {
    overlay.style.left = `${Math.max(8, Math.round((window.innerWidth - pw) / 2))}px`;
    overlay.style.top = `${Math.max(8, Math.round((window.innerHeight - ph) / 2))}px`;
  }
}

export function hidePreview() {
  clearPreviewHoverTimer();
  previewKeyActive = false;
  const { overlay } = getEls();
  overlay.hidden = true;
}
