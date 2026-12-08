export type TileSpan = { c: number; r: number };

export type MosaicInput = {
  width: number;
  height: number;
  favorite?: boolean;
};

export type MosaicPlacement = {
  index: number;
  col: number; // 1-based CSS grid column start
  row: number; // 1-based CSS grid row start
  colSpan: number;
  rowSpan: number;
};

const BASE_SPANS: Array<{ c: number; r: number; ratio: number }> = [
  { c: 1, r: 1, ratio: 1.0 },
  { c: 2, r: 1, ratio: 2.25 },
  { c: 1, r: 2, ratio: 0.5 },
];

export function nearestSpan(aspect: number): TileSpan {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? Math.max(0.2, Math.min(5.0, aspect)) : 1.0;
  let best = BASE_SPANS[0];
  let bestDist = Infinity;
  for (const span of BASE_SPANS) {
    const dist = Math.abs(Math.log(safeAspect / span.ratio));
    if (dist < bestDist) {
      bestDist = dist;
      best = span;
    }
  }
  return { c: best.c, r: best.r };
}

export function tileSpan(
  width: number,
  height: number,
  featured: boolean,
  maxCols = 6
): TileSpan {
  if (maxCols <= 1) return { c: 1, r: 1 };
  if (featured) {
    return { c: Math.min(2, maxCols), r: 2 };
  }
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const raw = nearestSpan(w / h);
  return {
    c: Math.min(raw.c, maxCols),
    r: raw.r,
  };
}

/**
 * Computes dense grid placements (1-based col/row) while keeping DOM order stable.
 * Because every tile scans from row 0 for the earliest fitting slot, 1x1 tiles
 * naturally backfill earlier holes left by 2x1, 1x2, or 2x2 tiles.
 */
export function computeMosaicLayout(
  items: MosaicInput[],
  cols: number,
  featuredFavorites: boolean
): { placements: MosaicPlacement[]; totalRows: number } {
  const safeCols = Math.max(1, Math.floor(cols));
  const occupied: boolean[][] = [];

  const ensureRow = (r: number) => {
    while (occupied.length <= r) {
      occupied.push(new Array<boolean>(safeCols).fill(false));
    }
  };

  const canFit = (row: number, col: number, cSpan: number, rSpan: number): boolean => {
    if (col + cSpan > safeCols) return false;
    for (let dr = 0; dr < rSpan; dr++) {
      ensureRow(row + dr);
      for (let dc = 0; dc < cSpan; dc++) {
        if (occupied[row + dr][col + dc]) return false;
      }
    }
    return true;
  };

  const mark = (row: number, col: number, cSpan: number, rSpan: number) => {
    for (let dr = 0; dr < rSpan; dr++) {
      ensureRow(row + dr);
      for (let dc = 0; dc < cSpan; dc++) {
        occupied[row + dr][col + dc] = true;
      }
    }
  };

  const placements: MosaicPlacement[] = new Array(items.length);
  let maxRow = 0;
  let searchStartRow = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const span = tileSpan(
      item.width,
      item.height,
      featuredFavorites && Boolean(item.favorite),
      safeCols
    );

    let placed = false;
    let r = searchStartRow;
    while (!placed) {
      for (let c = 0; c <= safeCols - span.c; c++) {
        if (canFit(r, c, span.c, span.r)) {
          mark(r, c, span.c, span.r);
          placements[i] = {
            index: i,
            col: c + 1,
            row: r + 1,
            colSpan: span.c,
            rowSpan: span.r,
          };
          maxRow = Math.max(maxRow, r + span.r);
          placed = true;
          break;
        }
      }
      r++;
    }

    // Advance searchStartRow past completely full rows so O(N) stays tight on large grids
    while (
      searchStartRow < occupied.length &&
      occupied[searchStartRow].every(Boolean)
    ) {
      searchStartRow++;
    }
  }

  return { placements, totalRows: maxRow };
}
