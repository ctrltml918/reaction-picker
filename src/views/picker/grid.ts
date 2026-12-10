export function getCardElement(path: string): HTMLElement | undefined {
  const grid = document.getElementById("grid");
  if (!grid) return undefined;
  return Array.from(grid.children).find(
    (child) => (child as HTMLElement).dataset.path === path,
  ) as HTMLElement | undefined;
}

export function announceLive(text: string) {
  const live = document.getElementById("grid-live");
  if (live) live.textContent = text;
}

export function getRenderedCardRects(): Array<{
  left: number;
  top: number;
  width: number;
  height: number;
}> {
  const grid = document.getElementById("grid");
  if (!grid) return [];
  return Array.from(grid.querySelectorAll<HTMLElement>(".tile")).map((tile) => {
    const rect = tile.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  });
}
