import { openInputModal } from "../../../components/dialog";
import { createSettingsCard } from "../../../components/settings-card";
import { createToggle } from "../../../components/toggle";
import { setTooltip } from "../../../components/tooltip";
import { store } from "../../../core/store";
import { api } from "../../../core/tauri";
import { showToast } from "../../../core/toast";
import { LibraryFolderInfo, Preferences } from "../../../core/types";
import { renderIcon, setIcon } from "../../../icons";

export async function renderLibraryCards(
  prefs: Preferences,
  updatePrefs: (patch: Partial<Preferences>) => Promise<void>,
  onLibraryChanged: () => Promise<void>
): Promise<HTMLElement[]> {
  const folders = await api.getLibraryFolders();
  store.set({ folders });

  const listWrap = document.createElement("div");
  listWrap.className = "library-roots-list";

  const renderRows = (items: LibraryFolderInfo[]) => {
    const rows = items.map((folder, index) => {
      const item = document.createElement("div");
      item.className = "library-root-item" + (folder.enabled ? "" : " disabled");

      const top = document.createElement("div");
      top.className = "library-root-top";

      const toggle = createToggle(
        folder.enabled,
        `Enable ${folder.display_name}`,
        async (enabled) => {
          try {
            const next = await api.updateLibraryFolder(
              folder.path,
              folder.name,
              enabled
            );
            store.set({ folders: next });
            renderRows(next);
            await onLibraryChanged();
          } catch (err) {
            showToast(String(err), true);
          }
        }
      );

      const meta = document.createElement("div");
      meta.className = "library-root-meta";
      const titleRow = document.createElement("div");
      titleRow.className = "library-root-title-row";

      const title = document.createElement("strong");
      title.textContent = folder.display_name;
      titleRow.appendChild(title);

      const countPill = document.createElement("span");
      countPill.className = "count-pill" + (folder.exists ? "" : " warn");
      countPill.textContent = folder.exists
        ? `${folder.image_count} ${folder.image_count === 1 ? "image" : "images"}`
        : "Folder not found";
      titleRow.appendChild(countPill);

      if (folder.is_default_import) {
        const defBadge = document.createElement("span");
        defBadge.className = "count-pill accent";
        defBadge.textContent = "Default import";
        titleRow.appendChild(defBadge);
      }

      const pathLine = document.createElement("div");
      pathLine.className = "library-root-path";
      pathLine.textContent = folder.path;

      meta.append(titleRow, pathLine);

      const actions = document.createElement("div");
      actions.className = "library-root-actions";

      const makeIconBtn = (
        icon: "pin" | "edit" | "arrowUp" | "arrowDown" | "folderOpen" | "trash",
        tip: string,
        onClick: () => void,
        filled = false,
        disabled = false
      ) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "icon-btn dense";
        b.disabled = disabled;
        setIcon(b, icon, filled);
        b.setAttribute("aria-label", tip);
        setTooltip(b, tip);
        b.onclick = onClick;
        return b;
      };

      const defaultBtn = makeIconBtn(
        "pin",
        folder.is_default_import ? "Default import folder" : "Set as default import folder",
        async () => {
          const next = await api.setDefaultImportFolder(folder.path);
          store.set({ folders: next });
          renderRows(next);
          showToast(`Default import set to ${folder.display_name}`);
        },
        folder.is_default_import,
        !folder.enabled || folder.is_default_import
      );

      const aliasBtn = makeIconBtn("edit", "Rename alias", () => {
        openInputModal({
          title: "Folder display alias",
          desc: `Choose a display name for "${folder.path}" (leave blank to use folder name).`,
          initialValue: folder.name ?? "",
          placeholder: folder.display_name,
          onSubmit: async (val) => {
            const next = await api.updateLibraryFolder(
              folder.path,
              val.trim() || null,
              folder.enabled
            );
            store.set({ folders: next });
            renderRows(next);
            await onLibraryChanged();
          },
        });
      });

      const upBtn = makeIconBtn(
        "arrowUp",
        "Move up (higher priority)",
        async () => {
          const paths = items.map((x) => x.path);
          [paths[index - 1], paths[index]] = [paths[index], paths[index - 1]];
          const next = await api.reorderLibraryFolders(paths);
          store.set({ folders: next });
          renderRows(next);
          await onLibraryChanged();
        },
        false,
        index === 0
      );

      const downBtn = makeIconBtn(
        "arrowDown",
        "Move down",
        async () => {
          const paths = items.map((x) => x.path);
          [paths[index], paths[index + 1]] = [paths[index + 1], paths[index]];
          const next = await api.reorderLibraryFolders(paths);
          store.set({ folders: next });
          renderRows(next);
          await onLibraryChanged();
        },
        false,
        index === items.length - 1
      );

      const openBtn = makeIconBtn("folderOpen", "Reveal in Explorer", () => {
        api.revealFolderInExplorer(folder.path).catch((e) =>
          showToast(`Couldn't open folder: ${e}`, true)
        );
      });

      const removeBtn = makeIconBtn(
        "trash",
        "Remove folder from library",
        async () => {
          try {
            const next = await api.removeLibraryFolder(folder.path);
            store.set({ folders: next });
            renderRows(next);
            await onLibraryChanged();
            showToast(`Removed ${folder.display_name}`);
          } catch (err) {
            showToast(String(err), true);
          }
        },
        false,
        items.length <= 1
      );

      actions.append(defaultBtn, aliasBtn, upBtn, downBtn, openBtn, removeBtn);
      top.append(toggle, meta, actions);
      item.appendChild(top);

      if (folder.overlap_warning) {
        const warn = document.createElement("div");
        warn.className = "library-overlap-warn";
        warn.innerHTML = `${renderIcon("warning", false)}<span></span>`;
        warn.querySelector("span")!.textContent = folder.overlap_warning;
        item.appendChild(warn);
      }

      return item;
    });

    listWrap.replaceChildren(...rows);
  };

  renderRows(folders);

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "primary-btn";
  addBtn.innerHTML = `${renderIcon("folderAdd", false)}<span>Add folder…</span>`;
  addBtn.onclick = async () => {
    const picked = await api.openFolderDialog(folders[0]?.path);
    if (!picked) return;
    try {
      const next = await api.addLibraryFolder(picked);
      store.set({ folders: next });
      renderRows(next);
      await onLibraryChanged();
      showToast("Library folder added");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const footerWrap = document.createElement("div");
  footerWrap.className = "library-footer-wrap";
  const note = document.createElement("p");
  note.className = "library-note";
  note.textContent =
    "Subfolders are always scanned recursively. If folders overlap, the first folder in list order takes precedence. Dropped or pasted images go to the active filtered folder, or the default import folder.";
  footerWrap.append(listWrap, note);

  const formatsWrap = document.createElement("div");
  formatsWrap.className = "formats-row";
  const formatDefs: Array<{ key: keyof Preferences["formats"]; label: string }> = [
    { key: "png", label: "PNG" },
    { key: "jpg", label: "JPG / JPEG" },
    { key: "webp", label: "WebP" },
    { key: "gif", label: "GIF" },
  ];
  for (const fmt of formatDefs) {
    const chip = document.createElement("label");
    chip.className = "format-chip";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = prefs.formats[fmt.key];
    cb.onchange = () => {
      const nextFormats = { ...prefs.formats, [fmt.key]: cb.checked };
      if (!nextFormats.png && !nextFormats.jpg && !nextFormats.webp && !nextFormats.gif) {
        cb.checked = true;
        showToast("At least one format must stay enabled", true);
        return;
      }
      updatePrefs({ formats: nextFormats });
      onLibraryChanged();
    };
    const span = document.createElement("span");
    span.textContent = fmt.label;
    chip.append(cb, span);
    formatsWrap.appendChild(chip);
  }

  return [
    createSettingsCard({
      icon: "folder",
      title: "Reaction library folders",
      description: "Scan multiple folders and organize them with display aliases.",
      control: addBtn,
      footer: footerWrap,
      stacked: true,
      searchKeywords: "folders roots paths multi-folder import default",
    }),
    createSettingsCard({
      icon: "refresh",
      title: "Watch folders for changes",
      description: "Automatically refresh the library when files are added, renamed, or deleted on disk.",
      control: createToggle(prefs.watch_folders, "Watch folders for changes", (v) =>
        updatePrefs({ watch_folders: v })
      ),
      searchKeywords: "watcher auto refresh filesystem notify",
    }),
    createSettingsCard({
      icon: "image",
      title: "Supported image formats",
      description: "Choose which file extensions appear in your reaction grid.",
      footer: formatsWrap,
      stacked: true,
      searchKeywords: "png jpg jpeg webp gif extensions formats",
    }),
  ];
}
