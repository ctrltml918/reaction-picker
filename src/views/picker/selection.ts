import { store } from "../../core/store";

export function clearMultiSelection() {
  if (store.get().multiSel.length === 0) return;
  store.set({ multiSel: [] });
}

export function toggleMultiSelect(path: string) {
  const curr = store.get().multiSel;
  const idx = curr.indexOf(path);
  const next = idx >= 0 ? curr.filter((p) => p !== path) : [...curr, path];
  store.set({ multiSel: next });
}

export function rangeMultiSelect(fromIdx: number, toIdx: number) {
  const { shown, multiSel } = store.get();
  const start = Math.min(fromIdx, toIdx);
  const end = Math.max(fromIdx, toIdx);
  const set = new Set(multiSel);
  for (let i = start; i <= end; i++) {
    if (shown[i]) set.add(shown[i].path);
  }
  store.set({ multiSel: Array.from(set) });
}

export function getActiveImportRoot(): string | null {
  return store.get().folderFilter.rootPath;
}
