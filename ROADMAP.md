# Reaction Picker — Feature Pitch & Design Improvements

*Based on a full review of the current codebase (`src/main.ts`, `src/icons.ts`, `src/styles.css`, `src-tauri/src/lib.rs`).*

## What the app is today

A **Tauri 2 (Rust + TypeScript) Windows tray app** — a pop-up picker for reaction images:

- **Backend (`src-tauri/src/lib.rs`, 441 lines)**: scans a configurable folder recursively for png/jpg/jpeg/webp/gif, serves them over the asset protocol, copies to clipboard (bitmap via the `image` crate, GIFs via raw file-list so they animate in apps like Discord), custom global hotkey with in-app recording, autostart, tray icon, acrylic blur + rounded corners, hide-on-blur.
- **Frontend (`src/main.ts`)**: search box, responsive card grid, keyboard navigation (arrows/Enter/Esc), favorites with Ctrl+D, press/copy animation, light/dark theme, settings view.
- **State**: just a `settings.json` with folder, hotkey, favorites.

The codebase is clean and small — the right move is features that make it feel *professional*, not a rewrite.

---

## Feature pitches (ordered by value / effort)

### 1. Recent picks / MRU ordering ⭐ best next feature
Every good picker (Raycast, emote pickers) sorts by "recently used." Favorites already exist; add a `usage: Vec<(path, timestamp)>` to settings, bump it on copy, and sort favorites-first → recent → alphabetical, with recency decay. Makes the picker feel *smarter* after a week of use. ~30 lines of Rust + a frontend flag.

### 2. Drag-and-drop into the picker
Drop image files from Explorer into the window to add them to the reactions folder (via a `WebviewWindow` on-drag-drop handler). Right now adding an image means manually moving files. Add `delete` and a right-click "Show in folder" too — `tauri-plugin-opener` is already in the deps.

### 3. Fuzzy search with subsequence matching
`includes()` fails on `cat_hat_confused.png` typed as `catconf`. A tiny frontend fuzzy scorer (or the `fuzzy-matcher` crate server-side) matches how people actually search reaction folders. Also search the **subfolder path** name, since the scan recurses but only matches `file_stem`.

### 4. Clipboard fallback options
Non-GIFs are copied as RGBA bitmaps. Expose alternatives: "copy as file reference" (what GIFs already do — often what users want for Discord), and copy-as-URL if URL folders are ever supported. A per-item right-click menu (copy bitmap / copy file / open / delete) covers this.

### 5. Multi-monitor polish + snap to cursor
Currently the window centers on the cursor's monitor — good. Nicer: position **near the cursor** (Spotlight-style) with screen-edge clamping, and remember the last position per monitor.

### 6. Animated GIF previews & thumbnails
`convertFileSrc` already animates GIFs in `<img>`, but heavy folders will choke lazy-load. Pre-generate small WebP thumbnails on first scan (Rust side, cached in `app_cache_dir`) for instant grids with 1000+ images.

### 7. Small systems improvements
- `list_reactions` re-walks the folder on every toggle-favorite and every show; cache the scan and invalidate on a file watcher (`notify` crate) or debounce — a 2000-image folder walk on every show is noticeable.
- Settings uses `unwrap()` on the mutex + `expect("no config dir")` — fine for a desktop app, but `parking_lot::Mutex` and graceful fallbacks are cheap wins.
- No real tests yet; the sort / fuzzy / clipboard logic in `lib.rs` is very unit-testable — worth growing the existing test harness.

---

## Design improvements (CSS / UI)

1. **Duplicate `.fav` rules** — `styles.css` lines 181–189 repeat the same selectors twice (`.item:hover .fav`, `.fav:hover`, `.fav.on` appear twice). Delete one block.
2. **Empty state**: if the folder is empty or search matches nothing, the grid is blank with no hint. Add "No reactions found — check the folder in Settings" with a button.
3. **Skeleton / loading flash**: on every show the grid rebuilds (`replaceChildren`) and images reload — cards pop in with empty tiles. Cache the last render and only diff/patch on `picker-shown` when the list actually changed; the picker will feel instant.
4. **Card labels**: only `file_name` shows in a tooltip; subfolder context is lost. Dim breadcrumbs (`folder / name`) under the label, or show folder chips as a filter row.
5. **Settings**: hotkey conflict errors are raw Rust strings (`Couldn't use that shortcut: ...`) — map common cases ("already registered by another app") to friendly copy. Also, "Reactions folder" could show the image count.
6. **Light theme acrylic**: `apply_acrylic` is hard-coded dark `(18,18,22,100)` regardless of theme — when the user switches to light, the blur tint stays dark. Apply the tint on theme change via an event.
7. **A11y / keyboard**: cards aren't focusable buttons, so screen readers and Tab get nothing; also add a visible focus ring for `.item.sel` in high-contrast scenarios.
8. **Branding**: show a tiny app name / version in the settings header.

---

## Suggested roadmap

**(1) recency ordering → (2) drop-to-add + right-click menu → (3) fuzzy search → (6) thumbnails**

That takes it from "nice tool" to "can't live without it" in four steps, all contained in the existing files.

First batch: recency + empty state + duplicate-CSS cleanup.

---

# Round 2 — Feature Pitch & Design Improvements

*Proposed after Round 1 (features #1–#7 and designs #1–#8) was fully implemented — see `IMPLEMENTATION_LOG.md`.*

## Feature pitches (ordered by value / effort)

### 1. Multi-select & bulk copy ⭐ best next feature
Right now every card is a one-click copy (`pick()` fires immediately). Power users queue reactions in Discord/Slack — let them `Ctrl+Click` or `Shift+Click` cards to build a selection, then `Enter` copies them in order (multi-file clipboard via `raw::set_file_list` — that call already exists; it just needs to accept N paths instead of 1). Show a floating "3 selected — Enter to copy, Esc to clear" pill. ~80 lines frontend + one Rust tweak.

### 2. Discord/Slack paste-optimized sizes
Reaction images are often 4 MB+; copying a full-res bitmap is slow. Add a Rust `resize` step option in `copy_image` (e.g., max 720px long edge, configurable in Settings as "Copy quality: Original / Compact"). Uses the `image` crate already in the deps — `img.thumbnail(720, 720)` before `to_rgba8`.

### 3. Paste-to-add (inverse of drag-drop)
Ctrl+V inside the picker reads clipboard image data back and saves it into the reactions folder with `unique_dest_path` (the collision-safe helper already exists). Catches the common flow: "screenshot something → want it as a reaction."

### 4. Tags / metadata per image
Favorites are flat; a `tags: HashMap<String, Vec<String>>` in settings lets users tag (`blush`, `angry`) and search `tag:angry`. The fuzzy scorer in `fuzzy.ts` gets a third input field trivially. Context menu gains "Add tag…" with a small inline input. Natural evolution of favorites + subfolder chips — works across subfolder boundaries.

### 5. Inline rename
Context menu has delete but no rename — add a `rename_reaction` Rust command (same `validate_inside_root` containment check, `fs::rename`, invalidate scan cache, migrate favorites/usage keys). Small, and completes the management story.

### 6. Usage stats / "most used" sort mode
`usage` is already persisted — surface it. A small sort-mode toggle (recent ⇄ most-used ⇄ A–Z) in the header, plus an optional count badge on cards after 10+ copies. Nearly free since the data exists.

### 7. Reaction preview on hover / large-view overlay
Cards are 90px; clicking copies instantly so there's no chance to see detail. Hold Space or hover 600ms on a card to show a 2× floating preview (for tall/animated GIFs). Pure frontend with the existing `convertFileSrc` URLs.

### 8. Window size / density settings + remembered size
`WIN_W`/`WIN_H` are hardcoded consts synced with `tauri.conf.json`. Persist `window_size` in settings and add a "Grid density: Comfortable / Compact" toggle that changes the `minmax(120px, 1fr)` column size — reaction hoarders want 2–3× the cards visible.

## Design improvements (next batch)

1. **Selected-card count + context menu on selection** — when multi-selecting (feature #1), the context menu should operate on the whole selection (copy N as files, favorite all).
2. **Search result ranking feedback** — add a tiny "sorted by best match" line under the search box when a query is active, or highlight the matched subsequence letters in the card label (bold the matched chars). ~20 lines, big usability win.
3. **GIF badge** — cards don't indicate which are animated; a subtle GIF pill in the card corner (the scan already has `is_gif` — expose it on `Reaction`).
4. **Thumbnail fallback shimmer** — while the background worker fills in thumbs, large images pop in. A `background: var(--input-bg)` placeholder behind `img` plus a fade-in on load (`img.onload` → class) makes grids feel smooth.
5. **Toast stacking** — `showToast` overwrites the single toast; rapid deletes/favorites lose messages.
6. **Settings: clear-cache / clear-usage buttons** — a small "Maintenance" section: total thumbnail cache size + "Clear thumbnails" button, and optionally "Clear usage history." Also a cheap startup sweep deleting orphaned thumbs (deleted files' thumbs currently linger in `thumbs_dir`).
7. **Folder chips overflow UX** — with many subfolders the chips row scrolls invisibly (scrollbar hidden); add edge-fade gradients or a "…" chip that opens a popover list.
8. **First-run onboarding** — a one-time "Press Ctrl+Shift+Space anywhere to summon me" hint card when the hotkey is still the default would raise discoverability of the whole point of the app.

## Suggested next roadmap

**(1) multi-select → (5) rename + (2) copy-size option → (4) tags → (8) density setting**

Multi-select is the biggest behavior win; rename/copy-size round out management; tags are the deepest change and come last since they touch settings, fuzzy scoring, and the context menu at once.

First batch: multi-select + GIF badge (self-contained in `main.ts` / `index.html` / `styles.css` plus one Rust clipboard change).
