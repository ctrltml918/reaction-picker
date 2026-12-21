import {
  DEFAULT_PREFERENCES,
  FolderFilter,
  LibraryFolderInfo,
  Preferences,
  Reaction,
  ScopeFilter,
  SettingsCategory,
  SystemAppearance,
  UpdateStatus,
} from "./types";

export type AppView = "picker" | "settings";

export type AppState = {
  view: AppView;
  settingsCategory: SettingsCategory;
  settingsQuery: string;
  preferences: Preferences;
  systemAppearance: SystemAppearance;
  all: Reaction[];
  shown: Reaction[];
  folders: LibraryFolderInfo[];
  matchHighlights: Map<string, number[]>;
  query: string;
  scope: ScopeFilter;
  folderFilter: FolderFilter;
  activeTag: string | null;
  sel: number;
  multiSel: string[];
  busy: boolean;
  libraryLoaded: boolean;
  libraryLoading: boolean;
  libraryRefreshing: boolean;
  updateStatus: UpdateStatus;
};

const initialState: AppState = {
  view: "picker",
  settingsCategory: "general",
  settingsQuery: "",
  preferences: { ...DEFAULT_PREFERENCES, formats: { ...DEFAULT_PREFERENCES.formats } },
  systemAppearance: { theme: "dark", accent: "#0078d4", high_contrast: false },
  all: [],
  shown: [],
  folders: [],
  matchHighlights: new Map(),
  query: "",
  scope: "all",
  folderFilter: { rootPath: null, relDir: null },
  activeTag: null,
  sel: 0,
  multiSel: [],
  busy: false,
  libraryLoaded: false,
  libraryLoading: false,
  libraryRefreshing: false,
  updateStatus: { state: "idle" },
};

type Listener = (state: AppState, prev: AppState) => void;

class Store {
  private state: AppState = initialState;
  private listeners = new Set<Listener>();

  get(): AppState {
    return this.state;
  }

  set(patch: Partial<AppState> | ((curr: AppState) => Partial<AppState>)) {
    const prev = this.state;
    const partial = typeof patch === "function" ? patch(prev) : patch;
    this.state = { ...prev, ...partial };
    for (const fn of this.listeners) {
      fn(this.state, prev);
    }
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const store = new Store();
