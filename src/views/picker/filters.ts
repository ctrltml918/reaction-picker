import { DropdownItem, openDropdown } from "../../components/dropdown";
import { setTooltip } from "../../components/tooltip";
import { store } from "../../core/store";
import { Preferences, ScopeFilter } from "../../core/types";
import { renderIcon, setIcon } from "../../icons";

const SORT_LABELS: Record<Preferences["sort_mode"], string> = {
  recent: "Recent",
  most_used: "Most used",
  alpha: "A–Z",
};

export type FilterCallbacks = {
  onFilterChanged: () => void;
  onSortChanged: (mode: Preferences["sort_mode"]) => Promise<void>;
};

export function initFilters(callbacks: FilterCallbacks) {
  const scopeBtns = document.querySelectorAll<HTMLButtonElement>("[data-scope]");
  const folderBtn = document.getElementById("folder-dropdown-btn") as HTMLButtonElement;
  const sortBtn = document.getElementById("sort-dropdown-btn") as HTMLButtonElement;

  setTooltip(folderBtn, "Filter by library root or subfolder");
  setTooltip(sortBtn, "Change sort order");

  scopeBtns.forEach((btn) => {
    btn.onclick = () => {
      const nextScope = btn.dataset.scope as ScopeFilter;
      store.set({ scope: nextScope });
      syncFilterControls();
      callbacks.onFilterChanged();
    };
  });

  folderBtn.onclick = (ev) => {
    ev.stopPropagation();
    const { all, folders, folderFilter } = store.get();
    const items: DropdownItem[] = [
      {
        type: "item",
        id: "all::",
        label: "All folders",
        icon: "folder",
        checked: folderFilter.rootPath === null,
        count: all.length,
      },
    ];

    const enabledRoots = folders.filter((f) => f.enabled);
    for (const root of enabledRoots) {
      const rootItems = all.filter((r) => r.root_path === root.path);
      const subdirs = Array.from(
        new Set(rootItems.map((r) => r.rel_dir).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b));

      items.push({ type: "separator" });
      items.push({
        type: "item",
        id: `root::${root.path}`,
        label: root.display_name,
        icon: "folderOpen",
        checked:
          folderFilter.rootPath === root.path && folderFilter.relDir === null,
        count: rootItems.length,
      });

      for (const sub of subdirs) {
        const subCount = rootItems.filter((r) => r.rel_dir === sub).length;
        items.push({
          type: "item",
          id: `sub::${root.path}::${sub}`,
          label: sub,
          icon: "folder",
          indent: true,
          checked:
            folderFilter.rootPath === root.path && folderFilter.relDir === sub,
          count: subCount,
        });
      }
    }

    openDropdown(
      folderBtn,
      items,
      (id) => {
        if (id === "all::") {
          store.set({ folderFilter: { rootPath: null, relDir: null } });
        } else if (id.startsWith("root::")) {
          const rootPath = id.slice("root::".length);
          store.set({ folderFilter: { rootPath, relDir: null } });
        } else if (id.startsWith("sub::")) {
          const rest = id.slice("sub::".length);
          const sep = rest.indexOf("::");
          const rootPath = rest.slice(0, sep);
          const relDir = rest.slice(sep + 2);
          store.set({ folderFilter: { rootPath, relDir } });
        }
        syncFilterControls();
        callbacks.onFilterChanged();
        document.getElementById("q")?.focus();
      },
      { align: "left", minWidth: 220, maxHeight: 300 }
    );
  };

  sortBtn.onclick = (ev) => {
    ev.stopPropagation();
    const current = store.get().preferences.sort_mode;
    const items: DropdownItem[] = [
      { type: "header", label: "Sort reactions by" },
      {
        type: "item",
        id: "recent",
        label: "Recent",
        icon: "clock",
        checked: current === "recent",
      },
      {
        type: "item",
        id: "most_used",
        label: "Most used",
        icon: "star",
        checked: current === "most_used",
      },
      {
        type: "item",
        id: "alpha",
        label: "A–Z",
        icon: "sort",
        checked: current === "alpha",
      },
    ];
    openDropdown(
      sortBtn,
      items,
      async (id) => {
        const next = id as Preferences["sort_mode"];
        await callbacks.onSortChanged(next);
        syncFilterControls();
        document.getElementById("q")?.focus();
      },
      { align: "right", minWidth: 170 }
    );
  };
}

export function syncFilterControls() {
  const { scope, folderFilter, folders, preferences } = store.get();

  document.querySelectorAll<HTMLButtonElement>("[data-scope]").forEach((btn) => {
    const active = btn.dataset.scope === scope;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
    const iconName = btn.dataset.scopeIcon as "star" | "clock" | "grid" | undefined;
    if (iconName) {
      setIcon(btn, iconName, active);
    }
  });

  const folderLabel = document.getElementById("folder-dropdown-label");
  if (folderLabel) {
    if (!folderFilter.rootPath) {
      folderLabel.textContent = "All folders";
    } else {
      const root = folders.find((f) => f.path === folderFilter.rootPath);
      const rootName = root?.display_name ?? "Folder";
      folderLabel.textContent = folderFilter.relDir
        ? `${rootName} / ${folderFilter.relDir}`
        : rootName;
    }
  }

  const sortLabel = document.getElementById("sort-dropdown-label");
  if (sortLabel) {
    sortLabel.textContent = `Sort: ${SORT_LABELS[preferences.sort_mode]}`;
  }
}

export function renderSidebar(callbacks: FilterCallbacks) {
  const sidebar = document.getElementById("picker-sidebar");
  if (!sidebar) return;

  const { all, folders, scope, folderFilter, activeTag } = store.get();
  const frag = document.createDocumentFragment();

  // Views section
  const viewsSec = document.createElement("div");
  viewsSec.className = "sidebar-section";
  const viewsHdr = document.createElement("div");
  viewsHdr.className = "sidebar-title";
  viewsHdr.textContent = "Views";
  viewsSec.appendChild(viewsHdr);

  const viewItems: Array<{ id: ScopeFilter; label: string; icon: "grid" | "star" | "clock"; count: number }> = [
    { id: "all", label: "All reactions", icon: "grid", count: all.length },
    {
      id: "favorites",
      label: "Favorites",
      icon: "star",
      count: all.filter((r) => r.favorite).length,
    },
    {
      id: "recent",
      label: "Recent",
      icon: "clock",
      count: all.filter((r) => r.last_used !== null).length,
    },
  ];

  for (const v of viewItems) {
    const active = scope === v.id && !folderFilter.rootPath && !activeTag;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sidebar-item" + (active ? " active" : "");
    btn.innerHTML = `<span class="sidebar-ic">${renderIcon(v.icon, active)}</span><span class="sidebar-lbl">${v.label}</span><span class="sidebar-cnt">${v.count}</span>`;
    btn.onclick = () => {
      store.set({
        scope: v.id,
        folderFilter: { rootPath: null, relDir: null },
        activeTag: null,
      });
      syncFilterControls();
      callbacks.onFilterChanged();
    };
    viewsSec.appendChild(btn);
  }
  frag.appendChild(viewsSec);

  // Library roots section
  const enabledRoots = folders.filter((f) => f.enabled);
  if (enabledRoots.length > 0) {
    const rootsSec = document.createElement("div");
    rootsSec.className = "sidebar-section";
    const rootsHdr = document.createElement("div");
    rootsHdr.className = "sidebar-title";
    rootsHdr.textContent = "Library folders";
    rootsSec.appendChild(rootsHdr);

    for (const root of enabledRoots) {
      const active = folderFilter.rootPath === root.path && !folderFilter.relDir;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sidebar-item" + (active ? " active" : "");
      const count = all.filter((r) => r.root_path === root.path).length;
      btn.innerHTML = `<span class="sidebar-ic">${renderIcon("folder", active)}</span><span class="sidebar-lbl"></span><span class="sidebar-cnt">${count}</span>`;
      btn.querySelector(".sidebar-lbl")!.textContent = root.display_name;
      btn.onclick = () => {
        const toggleOff = active;
        store.set({
          folderFilter: toggleOff
            ? { rootPath: null, relDir: null }
            : { rootPath: root.path, relDir: null },
        });
        syncFilterControls();
        callbacks.onFilterChanged();
      };
      rootsSec.appendChild(btn);
    }
    frag.appendChild(rootsSec);
  }

  // Top tags section
  const tagCounts = new Map<string, number>();
  for (const r of all) {
    for (const t of r.tags) {
      tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    }
  }
  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8);

  if (topTags.length > 0) {
    const tagsSec = document.createElement("div");
    tagsSec.className = "sidebar-section";
    const tagsHdr = document.createElement("div");
    tagsHdr.className = "sidebar-title";
    tagsHdr.textContent = "Tags";
    tagsSec.appendChild(tagsHdr);

    for (const [tag, cnt] of topTags) {
      const active = activeTag === tag;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sidebar-item" + (active ? " active" : "");
      btn.innerHTML = `<span class="sidebar-ic">${renderIcon("tag", active)}</span><span class="sidebar-lbl"></span><span class="sidebar-cnt">${cnt}</span>`;
      btn.querySelector(".sidebar-lbl")!.textContent = `#${tag}`;
      btn.onclick = () => {
        store.set({ activeTag: active ? null : tag });
        callbacks.onFilterChanged();
      };
      tagsSec.appendChild(btn);
    }
    frag.appendChild(tagsSec);
  }

  sidebar.replaceChildren(frag);
}
