# Implementation Log — Roadmap Execution

**Updated:** 2026-11-30  
**Source Plan:** `ROADMAP.md`

---

## Round 1 Summary

### 1. Recent Picks & MRU Ordering (Feature #1)
- Added `usage: Vec<(String, u64)>` to `Settings`, `record_usage`, `effective_recency` (30-day recency window), and MRU sorting (favorites first → recently used → alphabetical).

### 2. Drag-and-Drop Import, Reveal in Folder, Delete & Context Menu (Features #2 & #4)
- Initialized `tauri_plugin_opener` and implemented `import_reactions` (collision-safe destination paths), `copy_image_as_file`, `reveal_in_folder`, and `delete_reaction`.
- Wired `getCurrentWebview().onDragDropEvent(...)` with `#drop-overlay` and added `#ctx-menu`.

### 3. Fuzzy Subsequence Search & Subfolder Context (Feature #3 & Design #4)
- Exposed `rel_dir` on `Reaction`, added `src/fuzzy.ts`, added `#folder-chips`, clear button, and card subfolder labels.

### 4. Multi-Monitor Spotlight Cursor Positioning (Feature #5)
- Added `clamp_near_cursor` / `position_near_cursor` clamping inside `mon.work_area()`.

### 5. Thumbnail Cache & Directory Scan Cache (Features #6 & #7)
- Added `ScanCache` with directory mtime invalidation, background `spawn_thumbnail_worker` (240px WebP thumbnails for large static images; GIFs kept animated), poison-recovering mutex locks, fallback paths, and unit tests.

### 6. Round 1 Design Improvements (Design #1–#8)
- Removed duplicate `.fav` CSS rules, added empty state, `cardCache` DOM reuse, friendly hotkey errors, image count pill, dynamic light/dark acrylic tint, accessibility roles/outlines, and app version branding.

---

## Round 2 Summary

### 1. Multi-Select & Bulk Copy (Feature #1 & Design #1)
- **Files:** `src-tauri/src/lib.rs`, `src/main.ts`, `index.html`, `src/styles.css`
- Added `Ctrl+Click` / `Shift+Click` selection tracking (`multiSel`), floating `#selection-bar` (`N selected — Enter to copy, Esc to clear`), and `Enter` / button bulk copying.
- Added `copy_images_as_files` command in Rust validating all selected paths and passing the full path slice to `copy_files_list_to_clipboard` (`clipboard_win::raw::set_file_list`), bumping usage timestamps and counts for every copied item.
- Updated `#ctx-menu` to adapt dynamically when right-clicking within a multi-selection (`Copy N as files`, `Add/Remove all from favorites`, `Delete N reactions`).

### 2. Paste-Optimized Copy Quality (Feature #2)
- **Files:** `src-tauri/src/lib.rs`, `src/main.ts`, `index.html`, `src/styles.css`
- Added `copy_quality` (`"original"` vs `"compact"`) to `Settings` and `set_copy_quality` / `get_ui_preferences` commands.
- When set to `"compact"`, `copy_image` resizes non-GIF images with `img.thumbnail(720, 720)` before writing RGBA bytes to the clipboard.

### 3. Paste-to-Add from Clipboard (Feature #3)
- **Files:** `src-tauri/src/lib.rs`, `src/main.ts`
- Added `paste_reaction_from_clipboard` (reads clipboard RGBA image via `app.clipboard().read_image()` and writes PNG via `unique_dest_path`) and `import_pasted_bytes` (preserves encoded PNG/JPG/WebP/GIF blobs from web clipboard items).
- Added a `window` `"paste"` handler that preserves normal text pasting inside the search input while importing pasted image blobs or native clipboard screenshots.

### 4. Per-Image Tags & `#tag` / `tag:` Search (Feature #4)
- **Files:** `src-tauri/src/lib.rs`, `src/fuzzy.ts`, `src/main.ts`, `index.html`, `src/styles.css`
- Added `tags: HashMap<String, Vec<String>>` to `Settings`, exposed `tags` on `Reaction`, and added `set_reaction_tags` (normalized lowercase unique tags).
- Extended `scoreReaction` in `src/fuzzy.ts` to support explicit `tag:<name>` and `#<name>` tokens as well as general fuzzy matching against tags.
- Added `"Edit tags…"` in the context menu backed by an inline themed modal (`#modal-backdrop`) with removable tag pills, and rendered up to 2 tag pills on cards.

### 5. Inline Rename (Feature #5)
- **Files:** `src-tauri/src/lib.rs`, `src/main.ts`, `index.html`, `src/styles.css`
- Added `rename_reaction` in Rust with `validate_inside_root`, `sanitize_file_stem` (preserving extension and supporting Windows case-only renames), `fs::rename`, scan cache invalidation, thumbnail cleanup, and `migrate_reaction_key` to preserve `favorites`, `usage`, `usage_counts`, and `tags`.
- Added `"Rename…"` in the context menu using the inline modal.

### 6. Usage Counts & Sort Mode Toggle (Feature #6)
- **Files:** `src-tauri/src/lib.rs`, `src/main.ts`, `src/icons.ts`, `index.html`, `src/styles.css`
- Added `usage_counts: HashMap<String, u32>` to `Settings`, `use_count` on `Reaction`, and `sort_reactions_by_mode` supporting `"recent"`, `"most_used"`, and `"alpha"` via `set_sort_mode`.
- Added `#sort-btn` in the header to cycle sort modes and `.use-badge` on cards with `use_count >= 10`.

### 7. Large Hover / Key-Hold Preview Overlay (Feature #7)
- **Files:** `src/main.ts`, `index.html`, `src/styles.css`
- Added `#preview-overlay` triggered after hovering 600ms on a card or holding `Space` (when search input is not focused) / `F3`, displaying full-res image/animated GIF, name, folder, copy count, and tags.

### 8. Window Size Persistence & Grid Density (Feature #8)
- **Files:** `src-tauri/tauri.conf.json`, `src-tauri/src/lib.rs`, `src/main.ts`, `index.html`, `src/styles.css`
- Enabled window resizing (`resizable: true`, `minWidth: 480`, `minHeight: 360`) in `tauri.conf.json`.
- Persisted `window_size` on `WindowEvent::Resized` (when visible and above minimum dimensions), restored it in `setup`, updated `position_near_cursor` to read `win.outer_size()`, and added `reset_window_size`.
- Added `density` (`"comfortable"` / `"compact"`) setting toggling compact CSS grid sizing.

### 9. Round 2 Design Improvements (Design #1–#8)
- **Matched character highlights & result feedback (#2):** `scoreSubsequence` returns matched character indices rendered with `<mark>` elements in `.label`, plus `#search-meta` (`N matches · sorted by best match`).
- **GIF badge (#3):** Exposed `is_gif` on `Reaction` and rendered `.gif-badge` on animated GIF cards.
- **Thumbnail fallback shimmer & fade-in (#4):** Added `.thumb-wrap` placeholder surface and `.loaded` opacity fade-in on `img.onload`.
- **Toast stacking (#5):** Replaced single toast with `#toast-stack` supporting up to 4 stacked auto-dismissing notifications.
- **Maintenance & orphan cleanup (#6):** Added `cleanup_orphaned_thumbs` startup sweep plus `get_cache_stats`, `clear_thumbnails`, and `clear_usage_history` in Settings.
- **Folder chips overflow UX (#7):** Added horizontal fade mask (`overflowing` class) and `#folder-more` (`…`) button opening `#folder-popover`.
- **First-run onboarding (#8):** Added dismissible `#onboarding` shortcut tip banner when using the default `ctrl+shift+space` hotkey.

---

## Files Modified / Created

- **Modified:** `src-tauri/tauri.conf.json`
- **Modified:** `src-tauri/src/lib.rs`
- **Modified:** `index.html`
- **Modified:** `src/main.ts`
- **Modified:** `src/fuzzy.ts`
- **Modified:** `src/icons.ts`
- **Modified:** `src/styles.css`
- **Modified:** `IMPLEMENTATION_LOG.md`

---

## Verification Status

- `npm run build` (`tsc && vite build`): **Passed** (16 modules transformed, built in 222ms with zero TypeScript or bundler errors).
- `node --experimental-strip-types` fuzzy matcher checks (`scoreReaction` subsequence, `#tag`, `tag:` filtering, and highlight indices): **Passed**.
- Rust build/tests (`cargo test` / `cargo tauri build`): **Not run in this environment** because `cargo` / `rustc` are not installed on this machine. Run `cargo test` inside `src-tauri/` and `npm run tauri build` on a machine with Rust installed to compile and execute the Rust test suite.
