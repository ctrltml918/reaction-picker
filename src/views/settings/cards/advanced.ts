import { createSettingsCard } from "../../../components/settings-card";
import { createToggle } from "../../../components/toggle";
import { formatBytes } from "../../../core/preferences";
import { api } from "../../../core/tauri";
import { showToast } from "../../../core/toast";
import { Preferences } from "../../../core/types";
import { renderIcon } from "../../../icons";

export async function renderAdvancedCards(
  prefs: Preferences,
  updatePrefs: (patch: Partial<Preferences>) => Promise<void>,
  onLibraryChanged: () => Promise<void>
): Promise<HTMLElement[]> {
  const stats = await api.getCacheStats();

  const statsSummary = document.createElement("span");
  statsSummary.className = "count-pill";
  statsSummary.textContent = `${stats.thumb_count} thumbs · ${formatBytes(stats.thumb_bytes)}`;

  const refreshStats = async () => {
    const next = await api.getCacheStats();
    statsSummary.textContent = `${next.thumb_count} thumbs · ${formatBytes(next.thumb_bytes)}`;
  };

  const cacheBtns = document.createElement("div");
  cacheBtns.className = "btn-row";

  const rebuildBtn = document.createElement("button");
  rebuildBtn.type = "button";
  rebuildBtn.innerHTML = `${renderIcon("refresh", false)}<span>Rebuild thumbnails</span>`;
  rebuildBtn.onclick = async () => {
    const removed = await api.rebuildThumbnails();
    await refreshStats();
    await onLibraryChanged();
    showToast(`Rebuilding thumbnails (cleared ${removed})`);
  };

  const clearThumbsBtn = document.createElement("button");
  clearThumbsBtn.type = "button";
  clearThumbsBtn.innerHTML = `${renderIcon("broom", false)}<span>Clear cache</span>`;
  clearThumbsBtn.onclick = async () => {
    const removed = await api.clearThumbnails();
    await refreshStats();
    await onLibraryChanged();
    showToast(`Cleared ${removed} cached thumbnails`);
  };

  const openCacheBtn = document.createElement("button");
  openCacheBtn.type = "button";
  openCacheBtn.innerHTML = `${renderIcon("folderOpen", false)}<span>Open cache folder</span>`;
  openCacheBtn.onclick = () =>
    api.openCacheDir().catch((e) => showToast(String(e), true));

  cacheBtns.append(rebuildBtn, clearThumbsBtn, openCacheBtn);

  const dataBtns = document.createElement("div");
  dataBtns.className = "btn-row";

  const clearUsageBtn = document.createElement("button");
  clearUsageBtn.type = "button";
  clearUsageBtn.textContent = "Clear usage history";
  clearUsageBtn.onclick = async () => {
    await api.clearUsageHistory();
    await onLibraryChanged();
    showToast("Usage history cleared");
  };

  const resetSizeBtn = document.createElement("button");
  resetSizeBtn.type = "button";
  resetSizeBtn.textContent = "Reset window size";
  resetSizeBtn.onclick = async () => {
    await api.resetWindowSize();
    showToast("Window size reset to 720×560");
  };

  const openConfigBtn = document.createElement("button");
  openConfigBtn.type = "button";
  openConfigBtn.innerHTML = `${renderIcon("folderOpen", false)}<span>Open config folder</span>`;
  openConfigBtn.onclick = () =>
    api.openConfigDir().catch((e) => showToast(String(e), true));

  dataBtns.append(clearUsageBtn, resetSizeBtn, openConfigBtn);

  const diagGrid = document.createElement("div");
  diagGrid.className = "diag-grid";
  const diagRows: Array<[string, string]> = [
    ["App version", `v${stats.version}`],
    ["Indexed images", String(stats.image_count)],
    ["Enabled folders", String(stats.folder_count)],
    ["Last scan duration", `${stats.last_scan_ms} ms`],
    ["Thumbnail cache", `${stats.thumb_count} files (${formatBytes(stats.thumb_bytes)})`],
    ["Usage entries", String(stats.usage_count)],
  ];
  for (const [k, v] of diagRows) {
    const row = document.createElement("div");
    row.className = "diag-row";
    const keyEl = document.createElement("span");
    keyEl.textContent = k;
    const valEl = document.createElement("strong");
    valEl.textContent = v;
    row.append(keyEl, valEl);
    diagGrid.appendChild(row);
  }

  return [
    createSettingsCard({
      icon: "image",
      title: "Thumbnail cache",
      description: "First-frame and downscaled WebP thumbnails keep large libraries scrolling smoothly.",
      control: statsSummary,
      footer: cacheBtns,
      stacked: true,
      searchKeywords: "thumbnails cache rebuild clear webp",
    }),
    createSettingsCard({
      icon: "wrench",
      title: "Maintenance & folders",
      description: "Reset window dimensions, clear recency counters, or open configuration files.",
      footer: dataBtns,
      stacked: true,
      searchKeywords: "usage history reset window size config dir",
    }),
    createSettingsCard({
      icon: "update",
      title: "Automatic update checks",
      description: "Check GitHub Releases silently in the background without interrupting active picker sessions.",
      control: createToggle(prefs.auto_check_updates, "Automatic update checks", (v) =>
        updatePrefs({ auto_check_updates: v })
      ),
      searchKeywords: "updates auto check release",
    }),
    createSettingsCard({
      icon: "info",
      title: "Diagnostics",
      description: "Current runtime metrics and scan timings.",
      footer: diagGrid,
      stacked: true,
      searchKeywords: "diagnostics scan time stats version",
    }),
  ];
}
