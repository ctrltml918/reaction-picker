<script lang="ts">
  import { onMount } from "svelte";
  import { openDropdown, type DropdownItem } from "../../components/dropdown";
  import { store } from "../../core/store";
  import { api } from "../../core/tauri";
  import type { Preferences, Reaction, ScopeFilter } from "../../core/types";
  import { renderIcon } from "../../icons";
  import { showToast } from "../../core/toast";
  import { applyFilters, changeSortMode } from "./picker";
  import ReactionGrid from "./ReactionGrid.svelte";

  const SORT_LABELS: Record<Preferences["sort_mode"], string> = {
    recent: "Recent",
    most_used: "Most used",
    alpha: "A–Z",
  };

  let all = $state<Reaction[]>(store.get().all);
  let folders = $state(store.get().folders);
  let scope = $state<ScopeFilter>(store.get().scope);
  let folderFilter = $state(store.get().folderFilter);
  let activeTag = $state(store.get().activeTag);
  let preferences = $state<Preferences>(store.get().preferences);
  let shownCount = $state(store.get().shown.length);
  let libraryLoading = $state(store.get().libraryLoading);
  let libraryRefreshing = $state(store.get().libraryRefreshing);

  const enabledRoots = $derived(folders.filter((folder) => folder.enabled));
  const viewItems = $derived([
    { id: "all" as const, label: "All reactions", icon: "grid" as const, count: all.length },
    {
      id: "favorites" as const,
      label: "Favorites",
      icon: "star" as const,
      count: all.filter((reaction) => reaction.favorite).length,
    },
    {
      id: "recent" as const,
      label: "Recent",
      icon: "clock" as const,
      count: all.filter((reaction) => reaction.last_used !== null).length,
    },
  ]);
  const topTags = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const reaction of all) {
      for (const tag of reaction.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8);
  });
  const folderLabel = $derived.by(() => {
    if (!folderFilter.rootPath) return "All folders";
    const root = folders.find((item) => item.path === folderFilter.rootPath);
    const rootName = root?.display_name ?? "Folder";
    return folderFilter.relDir ? `${rootName} / ${folderFilter.relDir}` : rootName;
  });
  const sortLabel = $derived(`Sort: ${SORT_LABELS[preferences.sort_mode]}`);
  const viewTitle = $derived.by(() => {
    if (activeTag) return `#${activeTag}`;
    if (folderFilter.rootPath) return folderLabel;
    if (scope === "favorites") return "Favorites";
    if (scope === "recent") return "Recent";
    return "All reactions";
  });
  const skeletonStyle = $derived(
    `grid-template-columns:repeat(auto-fill,minmax(${preferences.tile_size}px,1fr));grid-auto-rows:${Math.round(preferences.tile_size * 0.96)}px;gap:${preferences.grid_gap}px`,
  );

  onMount(() =>
    store.subscribe((state, previous) => {
      if (state.all !== previous.all) all = state.all;
      if (state.shown !== previous.shown) shownCount = state.shown.length;
      if (state.folders !== previous.folders) folders = state.folders;
      if (state.scope !== previous.scope) scope = state.scope;
      if (state.folderFilter !== previous.folderFilter) folderFilter = state.folderFilter;
      if (state.activeTag !== previous.activeTag) activeTag = state.activeTag;
      if (state.preferences !== previous.preferences) preferences = state.preferences;
      if (state.libraryLoading !== previous.libraryLoading) libraryLoading = state.libraryLoading;
      if (state.libraryRefreshing !== previous.libraryRefreshing) {
        libraryRefreshing = state.libraryRefreshing;
      }
    }),
  );

  function chooseView(nextScope: ScopeFilter) {
    store.set({
      scope: nextScope,
      folderFilter: { rootPath: null, relDir: null },
      activeTag: null,
    });
    applyFilters();
  }

  function chooseRoot(path: string) {
    const isActive = folderFilter.rootPath === path && !folderFilter.relDir;
    store.set({ folderFilter: isActive ? { rootPath: null, relDir: null } : { rootPath: path, relDir: null } });
    applyFilters();
  }

  function chooseTag(tag: string) {
    store.set({ activeTag: activeTag === tag ? null : tag });
    applyFilters();
  }

  function openFolderMenu(event: MouseEvent) {
    event.stopPropagation();
    const { all: reactions, folders: libraryFolders, folderFilter: selectedFolder } = store.get();
    const items: DropdownItem[] = [{
      type: "item",
      id: "all::",
      label: "All folders",
      icon: "folder",
      checked: selectedFolder.rootPath === null,
      count: reactions.length,
    }];
    for (const root of libraryFolders.filter((folder) => folder.enabled)) {
      const rootReactions = reactions.filter((reaction) => reaction.root_path === root.path);
      const subdirs = Array.from(new Set(rootReactions.map((reaction) => reaction.rel_dir).filter(Boolean)))
        .sort((a, b) => a.localeCompare(b));
      items.push({ type: "separator" });
      items.push({
        type: "item",
        id: `root::${root.path}`,
        label: root.display_name,
        icon: "folderOpen",
        checked: selectedFolder.rootPath === root.path && selectedFolder.relDir === null,
        count: rootReactions.length,
      });
      for (const subdir of subdirs) {
        items.push({
          type: "item",
          id: `sub::${root.path}::${subdir}`,
          label: subdir,
          icon: "folder",
          indent: true,
          checked: selectedFolder.rootPath === root.path && selectedFolder.relDir === subdir,
          count: rootReactions.filter((reaction) => reaction.rel_dir === subdir).length,
        });
      }
    }

    openDropdown(event.currentTarget as HTMLElement, items, (id) => {
      if (id === "all::") {
        store.set({ folderFilter: { rootPath: null, relDir: null } });
      } else if (id.startsWith("root::")) {
        store.set({ folderFilter: { rootPath: id.slice("root::".length), relDir: null } });
      } else if (id.startsWith("sub::")) {
        const rest = id.slice("sub::".length);
        const separator = rest.indexOf("::");
        store.set({
          folderFilter: { rootPath: rest.slice(0, separator), relDir: rest.slice(separator + 2) },
        });
      }
      applyFilters();
      document.getElementById("q")?.focus();
    }, { align: "left", minWidth: 220, maxHeight: 300 });
  }

  function openSortMenu(event: MouseEvent) {
    event.stopPropagation();
    const current = store.get().preferences.sort_mode;
    const items: DropdownItem[] = [
      { type: "header", label: "Sort reactions by" },
      { type: "item", id: "recent", label: "Recent", icon: "clock", checked: current === "recent" },
      { type: "item", id: "most_used", label: "Most used", icon: "star", checked: current === "most_used" },
      { type: "item", id: "alpha", label: "A–Z", icon: "sort", checked: current === "alpha" },
    ];
    openDropdown(event.currentTarget as HTMLElement, items, async (id) => {
      await changeSortMode(id as Preferences["sort_mode"]);
      document.getElementById("q")?.focus();
    }, { align: "right", minWidth: 170 });
  }

  async function toggleSidebar() {
    const nextPreferences = {
      ...store.get().preferences,
      sidebar_collapsed: !store.get().preferences.sidebar_collapsed,
    };
    store.set({ preferences: nextPreferences });
    const pinButton = document.getElementById("pin-window");
    if (pinButton) pinButton.style.display = nextPreferences.sidebar_collapsed ? "none" : "flex";
    try {
      await api.setPreferences(nextPreferences);
    } catch (error) {
      showToast(`Couldn't save sidebar preference: ${error}`, true);
    }
  }
</script>

<div class="picker-body">
  <aside id="picker-sidebar" class="picker-sidebar" class:collapsed={preferences.sidebar_collapsed} aria-label="Quick filters">
    <div class="sidebar-section">
      <div class="sidebar-title">Views</div>
      {#each viewItems as item}
        {@const active = scope === item.id && !folderFilter.rootPath && !activeTag}
        <button type="button" class="sidebar-item" class:active aria-pressed={active} onclick={() => chooseView(item.id)}>
          <span class="sidebar-ic">{@html renderIcon(item.icon, active)}</span>
          <span class="sidebar-lbl">{item.label}</span>
          <span class="sidebar-cnt">{item.count}</span>
        </button>
      {/each}
    </div>
    {#if enabledRoots.length > 0}
      <div class="sidebar-section">
        <div class="sidebar-title">Library folders</div>
        {#each enabledRoots as root (root.path)}
          {@const active = folderFilter.rootPath === root.path && !folderFilter.relDir}
          <button type="button" class="sidebar-item" class:active aria-pressed={active} onclick={() => chooseRoot(root.path)}>
            <span class="sidebar-ic">{@html renderIcon("folder", active)}</span>
            <span class="sidebar-lbl">{root.display_name}</span>
            <span class="sidebar-cnt">{all.filter((reaction) => reaction.root_path === root.path).length}</span>
          </button>
        {/each}
      </div>
    {/if}
    {#if topTags.length > 0}
      <div class="sidebar-section">
        <div class="sidebar-title">Tags</div>
        {#each topTags as [tag, count] (tag)}
          {@const active = activeTag === tag}
          <button type="button" class="sidebar-item" class:active aria-pressed={active} onclick={() => chooseTag(tag)}>
            <span class="sidebar-ic">{@html renderIcon("tag", active)}</span>
            <span class="sidebar-lbl">#{tag}</span>
            <span class="sidebar-cnt">{count}</span>
          </button>
        {/each}
      </div>
    {/if}
  </aside>
  <button
    id="sidebar-toggle"
    class="sidebar-toggle"
    type="button"
    aria-label="Toggle sidebar"
    aria-expanded={!preferences.sidebar_collapsed}
    onclick={toggleSidebar}
  >
    <span class="sidebar-toggle-icon">{@html renderIcon(preferences.sidebar_collapsed ? "chevronRight" : "chevronLeft")}</span>
  </button>
  <div class="grid-stage">
    <div class="content-toolbar">
      <div class="toolbar-heading">
        <h1 id="view-title" class="toolbar-title">{viewTitle}</h1>
        <span id="view-count" class="count-pill" aria-live="polite">{shownCount}</span>
      </div>
      <div class="toolbar-actions">
        <button
          id="folder-dropdown-btn"
          class="dropdown-trigger"
          type="button"
          aria-haspopup="menu"
          aria-expanded="false"
          title="Filter by library root or subfolder"
          onclick={openFolderMenu}
        >
          <span class="trigger-ic">{@html renderIcon("folder")}</span>
          <span id="folder-dropdown-label" class="trigger-label">{folderLabel}</span>
          <span class="trigger-caret">{@html renderIcon("chevronDown")}</span>
        </button>
        <button
          id="sort-dropdown-btn"
          class="dropdown-trigger"
          type="button"
          aria-haspopup="menu"
          aria-expanded="false"
          title="Change sort order"
          onclick={openSortMenu}
        >
          <span class="trigger-ic">{@html renderIcon("sort")}</span>
          <span id="sort-dropdown-label" class="trigger-label">{sortLabel}</span>
          <span class="trigger-caret">{@html renderIcon("chevronDown")}</span>
        </button>
      </div>
    </div>
    <div id="refresh-indicator" class="refresh-indicator" hidden={!libraryRefreshing} aria-hidden="true"></div>
    <div class="grid-viewport">
      <ReactionGrid />
      <div
        id="library-skeleton"
        class="skeleton-grid"
        hidden={!libraryLoading}
        aria-hidden="true"
        style={skeletonStyle}
      >
        {#each Array(12) as _, index}
          <div class="skeleton-tile" style={`--stagger-i:${Math.min(index, 11)}`}></div>
        {/each}
      </div>
      <div id="grid-live" class="sr-only" aria-live="polite"></div>
      <div id="empty" class="empty-state" hidden>
        <div class="empty-icon">{@html renderIcon("folder")}</div>
        <h3 id="empty-title">No reactions found</h3>
        <p id="empty-desc">Drop or paste images here, or configure folders in Settings.</p>
        <div class="empty-actions">
          <button id="empty-clear" type="button" hidden>Clear filters</button>
          <button id="empty-settings" type="button" class="primary-btn">Open Settings</button>
        </div>
      </div>
    </div>
  </div>
</div>
