import { describe, expect, it } from "vitest";
import { computeMosaicLayout, nearestSpan, tileSpan } from "../layout/mosaic";
import { computeJustifiedRows } from "../layout/justified";
import { findSpatialNeighbor } from "../layout/spatial";
import { scoreReaction } from "../fuzzy";
import { normalizeClientPreferences, formatBytes } from "../core/preferences";
import { iconBodies, renderIcon } from "../icons";

describe("Mosaic layout", () => {
  it("picks aspect-aware spans clamped to maxCols", () => {
    expect(nearestSpan(1.0)).toEqual({ c: 1, r: 1 });
    expect(nearestSpan(2.4)).toEqual({ c: 2, r: 1 });
    expect(nearestSpan(0.45)).toEqual({ c: 1, r: 2 });
    expect(tileSpan(400, 400, true, 4)).toEqual({ c: 2, r: 2 });
    expect(tileSpan(800, 200, false, 1)).toEqual({ c: 1, r: 1 });
  });

  it("backfills 1x1 holes left by 2x1 and 1x2 tiles without reordering", () => {
    const items = [
      { width: 200, height: 450 }, // 1x2 at (1,1)
      { width: 600, height: 220 }, // 2x1 at (2,1)
      { width: 300, height: 300 }, // 1x1 -> should backfill (4,1)
      { width: 300, height: 300 }, // 1x1 -> should backfill (2,2)
      { width: 300, height: 300 }, // 1x1 -> should backfill (3,2)
      { width: 300, height: 300 }, // 1x1 -> should backfill (4,2)
    ];

    const { placements, totalRows } = computeMosaicLayout(items, 4, false);
    expect(totalRows).toBe(2);
    expect(placements[2]).toMatchObject({ col: 4, row: 1, colSpan: 1, rowSpan: 1 });
    expect(placements[3]).toMatchObject({ col: 2, row: 2, colSpan: 1, rowSpan: 1 });
    expect(placements[4]).toMatchObject({ col: 3, row: 2, colSpan: 1, rowSpan: 1 });
    expect(placements[5]).toMatchObject({ col: 4, row: 2, colSpan: 1, rowSpan: 1 });
  });
});

describe("Justified layout", () => {
  it("packs full rows flush to containerWidth and keeps trailing row at targetHeight", () => {
    const items = [
      { width: 400, height: 200 }, // aspect 2.0
      { width: 300, height: 300 }, // aspect 1.0
      { width: 200, height: 400 }, // aspect 0.5
      { width: 400, height: 400 }, // trailing item
    ];
    const rows = computeJustifiedRows(items, 400, 120, 10);
    expect(rows.length).toBe(2);

    const r0 = rows[0];
    const row0Width =
      r0.items.reduce((acc, b) => acc + b.width, 0) + 10 * (r0.items.length - 1);
    expect(row0Width).toBe(400);
    expect(rows[1].height).toBe(120);
  });
});

describe("Spatial keyboard navigation", () => {
  it("selects nearest aligned neighbor in arrow direction", () => {
    const rects = [
      { left: 0, top: 0, width: 100, height: 200 },   // 0: tall left
      { left: 112, top: 0, width: 200, height: 94 },  // 1: wide top-right
      { left: 112, top: 106, width: 94, height: 94 }, // 2: bottom-mid
      { left: 218, top: 106, width: 94, height: 94 }, // 3: bottom-right
    ];

    expect(findSpatialNeighbor(rects, 0, "ArrowRight")).toBe(1);
    expect(findSpatialNeighbor(rects, 1, "ArrowDown")).toBe(3);
    expect(findSpatialNeighbor(rects, 3, "ArrowLeft")).toBe(2);
    expect(findSpatialNeighbor(rects, 2, "ArrowUp")).toBe(1);
  });
});

describe("Fuzzy search & preferences", () => {
  it("matches across root_name, rel_dir, name, and #tags", () => {
    const m = scoreReaction("work appr #lgtm", "approved-stamp", "reviews", ["lgtm"], "Work Memes");
    expect(m).not.toBeNull();
    expect(m!.nameIndices.length).toBeGreaterThan(0);

    const miss = scoreReaction("#missing", "cat", "", ["cute"], "Reactions");
    expect(miss).toBeNull();
  });

  it("migrates legacy preferences and clamps out-of-range values", () => {
    const prefs = normalizeClientPreferences({
      theme: "light",
      density: "compact",
      tile_size: undefined,
      backdrop_opacity: 5,
      custom_accent: "bad",
      formats: { png: false, jpg: false, webp: false, gif: false },
    });
    expect(prefs.theme_mode).toBe("light");
    expect(prefs.tile_size).toBe(80);
    expect(prefs.grid_gap).toBe(8);
    expect(prefs.backdrop_opacity).toBe(20);
    expect(prefs.custom_accent).toBe("#0078d4");
    expect(prefs.formats.png).toBe(true);
    expect(formatBytes(1536)).toBe("1.5 KB");
  });

  it("provides regular and filled SVG markup for all Fluent icons", () => {
    const names = Object.keys(iconBodies) as Array<keyof typeof iconBodies>;
    expect(names.length).toBeGreaterThanOrEqual(45);
    for (const name of names) {
      expect(renderIcon(name, false)).toContain("<svg");
      expect(renderIcon(name, true)).toContain("<svg");
    }
  });
});
