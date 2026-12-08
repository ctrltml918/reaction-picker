export type NavDirection = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export type RectBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * Picks the nearest neighbor tile in the pressed direction using center coordinates
 * (primary axis distance + secondary axis penalty), supporting mosaic & justified layouts.
 */
export function findSpatialNeighbor(
  rects: RectBox[],
  currentIdx: number,
  direction: NavDirection
): number {
  if (rects.length === 0) return 0;
  if (currentIdx < 0 || currentIdx >= rects.length) return 0;

  const curr = rects[currentIdx];
  const cx = curr.left + curr.width / 2;
  const cy = curr.top + curr.height / 2;

  let bestIdx = -1;
  let bestScore = Infinity;

  for (let i = 0; i < rects.length; i++) {
    if (i === currentIdx) continue;
    const r = rects[i];
    const rx = r.left + r.width / 2;
    const ry = r.top + r.height / 2;
    const dx = rx - cx;
    const dy = ry - cy;

    let primary = 0;
    let secondary = 0;

    if (direction === "ArrowRight") {
      const gap = r.left - (curr.left + curr.width);
      if (gap < -4) continue;
      primary = gap >= -4 ? gap : dx;
      secondary = Math.abs(dy);
    } else if (direction === "ArrowLeft") {
      const gap = (r.left + r.width) - curr.left;
      if (gap > 4) continue;
      primary = gap <= 4 ? Math.abs(gap) : -dx;
      secondary = Math.abs(dy);
    } else if (direction === "ArrowDown") {
      const gap = r.top - (curr.top + curr.height);
      if (gap < -4) continue;
      primary = gap >= -4 ? gap : dy;
      secondary = Math.abs(dx);
    } else if (direction === "ArrowUp") {
      const gap = (r.top + r.height) - curr.top;
      if (gap > 4) continue;
      primary = gap <= 4 ? Math.abs(gap) : -dy;
      secondary = Math.abs(dx);
    }

    // Weight secondary axis more heavily so moving down/up prefers aligned columns,
    // and moving left/right prefers the same visual row.
    let score = primary + secondary * 2.2;
    if (direction === "ArrowDown" && dx > 0) score -= 0.1;
    if (direction === "ArrowRight" && dy < 0) score -= 0.05;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx >= 0) return bestIdx;

  // Fallback linear wrap/clamp at boundaries for Left/Right
  if (direction === "ArrowRight") {
    return Math.min(rects.length - 1, currentIdx + 1);
  }
  if (direction === "ArrowLeft") {
    return Math.max(0, currentIdx - 1);
  }
  return currentIdx;
}
