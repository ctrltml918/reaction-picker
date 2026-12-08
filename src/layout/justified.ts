export type JustifiedInput = {
  width: number;
  height: number;
};

export type JustifiedTileBox = {
  index: number;
  width: number;
  height: number;
};

export type JustifiedRow = {
  height: number;
  items: JustifiedTileBox[];
};

/**
 * Greedy row packer for Justified Rows mode.
 * Each full row matches `containerWidth` exactly; the trailing incomplete row
 * keeps `targetHeight` so items don't blow up to giant widths.
 */
export function computeJustifiedRows(
  items: JustifiedInput[],
  containerWidth: number,
  targetHeight: number,
  gap: number
): JustifiedRow[] {
  if (items.length === 0 || containerWidth <= 0) return [];
  const safeTarget = Math.max(48, targetHeight);
  const safeGap = Math.max(0, gap);
  const rows: JustifiedRow[] = [];

  let rowItems: Array<{ index: number; aspect: number }> = [];
  let aspectSum = 0;

  const flushRow = (justify: boolean) => {
    if (rowItems.length === 0) return;
    const totalGap = safeGap * (rowItems.length - 1);
    const available = Math.max(40, containerWidth - totalGap);
    const rowHeight = justify
      ? Math.max(48, Math.min(safeTarget * 1.65, available / Math.max(0.25, aspectSum)))
      : safeTarget;

    const boxes: JustifiedTileBox[] = rowItems.map((it) => ({
      index: it.index,
      width: Math.max(36, Math.round(it.aspect * rowHeight)),
      height: Math.round(rowHeight),
    }));

    // Absorb 1-2px rounding drift on justified rows so the right edge aligns cleanly
    if (justify && boxes.length > 0) {
      const used = boxes.reduce((acc, b) => acc + b.width, 0) + totalGap;
      const diff = Math.round(containerWidth - used);
      if (Math.abs(diff) <= boxes.length * 2) {
        boxes[boxes.length - 1].width = Math.max(36, boxes[boxes.length - 1].width + diff);
      }
    }

    rows.push({
      height: Math.round(rowHeight),
      items: boxes,
    });
    rowItems = [];
    aspectSum = 0;
  };

  for (let i = 0; i < items.length; i++) {
    const rawW = Math.max(1, items[i].width);
    const rawH = Math.max(1, items[i].height);
    const aspect = Math.max(0.45, Math.min(2.8, rawW / rawH));
    rowItems.push({ index: i, aspect });
    aspectSum += aspect;

    const projectedWidth =
      aspectSum * safeTarget + safeGap * Math.max(0, rowItems.length - 1);
    if (projectedWidth >= containerWidth) {
      flushRow(true);
    }
  }

  flushRow(false);
  return rows;
}
