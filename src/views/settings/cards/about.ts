import { openUrl } from "@tauri-apps/plugin-opener";
import { createSettingsCard } from "../../../components/settings-card";
import { store } from "../../../core/store";
import { api, isTauriRuntime } from "../../../core/tauri";
import {
  checkForUpdates,
  downloadAndInstallUpdate,
  restartToFinishUpdate,
} from "../../../core/updater";
import { renderIcon } from "../../../icons";

const REPO_URL = "https://github.com/ctrltml918/reaction-picker";

export async function renderAboutCards(): Promise<HTMLElement[]> {
  const meta = await api.getAppMeta();
  const { updateStatus } = store.get();

  const updateCtrl = document.createElement("div");
  updateCtrl.className = "update-action-wrap";

  const statusText = document.createElement("div");
  statusText.className = "update-status-line";

  if (updateStatus.state === "idle") {
    statusText.textContent = "Hosted on GitHub Releases (signed updater manifest).";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "primary-btn";
    btn.innerHTML = `${renderIcon("update", false)}<span>Check for updates</span>`;
    btn.onclick = () => checkForUpdates(true);
    updateCtrl.append(btn);
  } else if (updateStatus.state === "checking") {
    statusText.textContent = "Checking for updates…";
  } else if (updateStatus.state === "up-to-date") {
    statusText.textContent = `You're up to date on v${meta.version}.`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.innerHTML = `${renderIcon("refresh", false)}<span>Check again</span>`;
    btn.onclick = () => checkForUpdates(true);
    updateCtrl.append(btn);
  } else if (updateStatus.state === "available") {
    statusText.textContent = `Version ${updateStatus.version} is available!`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "primary-btn";
    btn.innerHTML = `${renderIcon("update", false)}<span>Download & install</span>`;
    btn.onclick = () => downloadAndInstallUpdate();
    updateCtrl.append(btn);
  } else if (updateStatus.state === "downloading") {
    statusText.textContent = `Downloading v${updateStatus.version}… ${updateStatus.progress}%`;
    const bar = document.createElement("div");
    bar.className = "update-progress";
    const fill = document.createElement("div");
    fill.className = "update-progress-fill";
    fill.style.width = `${updateStatus.progress}%`;
    bar.appendChild(fill);
    updateCtrl.append(bar);
  } else if (updateStatus.state === "ready") {
    statusText.textContent = `Update v${updateStatus.version} is ready to install.`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "primary-btn";
    btn.innerHTML = `${renderIcon("refresh", false)}<span>Restart to finish</span>`;
    btn.onclick = () => restartToFinishUpdate();
    updateCtrl.append(btn);
  } else if (updateStatus.state === "error") {
    statusText.textContent = `Update check failed: ${updateStatus.message}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.innerHTML = `${renderIcon("refresh", false)}<span>Retry</span>`;
    btn.onclick = () => checkForUpdates(true);
    updateCtrl.append(btn);
  }

  const repoBtn = document.createElement("button");
  repoBtn.type = "button";
  repoBtn.innerHTML = `${renderIcon("externalLink", false)}<span>GitHub</span>`;
  repoBtn.onclick = () => {
    if (isTauriRuntime()) {
      openUrl(REPO_URL).catch(() => {});
    } else {
      window.open(REPO_URL, "_blank", "noopener");
    }
  };

  return [
    createSettingsCard({
      icon: "info",
      title: `${meta.name} v${meta.version}`,
      description: "Instant Fluent reaction image launcher for Windows, built with Tauri, TypeScript, and Rust.",
      control: repoBtn,
      searchKeywords: "about version github license credits",
    }),
    createSettingsCard({
      icon: "update",
      title: "App updates",
      description: statusText.textContent ?? "",
      control: updateCtrl.childElementCount > 0 ? updateCtrl : undefined,
      searchKeywords: "update download install check version",
    }),
  ];
}
