# Reaction Picker

<div align="center">

**Find the perfect reaction. Paste it anywhere. Get back to the conversation.**

A fast, desktop-native reaction image launcher for Windows, built with Tauri, TypeScript, and Rust.

</div>

Reaction Picker keeps your favorite images, stickers, GIFs, and memes in one searchable tray app. Summon it from anywhere with a global shortcut, find the right reaction with fuzzy search or tags, and copy it directly to the clipboard in one click.

The window appears near your cursor, stays above other apps, and disappears as soon as you copy or click outside it.

## Highlights

- **Global shortcut** - summon or hide the picker from anywhere
- **Lightning-fast search** - fuzzy-match names, folders, and tags
- **Tag filtering** - organize reactions and search with `#tag`
- **Favorites** - keep frequently used reactions close
- **Smart sorting** - recent, most-used, or alphabetical
- **Subfolder browsing** - filter an entire reaction library by folder
- **Bulk selection** - copy several reactions from one folder or search
- **Image previews** - hover or hold Space/F3 for a larger look
- **Drag-and-drop import** - drop files directly into the picker
- **Clipboard import** - paste an image to save it automatically
- **Rename and delete** - manage reactions without leaving the app
- **Copy as image or file** - paste pixels into apps or copy Windows file entries
- **Compact copy mode** - resize static images to 720 px before copying
- **Dark and light themes** - with an acrylic window effect on Windows
- **System tray** - keep it running quietly in the background
- **Windows startup** - optionally launch at sign-in
- **Cached thumbnails** - keep large collections responsive

## Supported image formats

| Format | Extension |
| --- | --- |
| PNG | `.png` |
| JPEG | `.jpg`, `.jpeg` |
| WebP | `.webp` |
| GIF | `.gif` |

GIFs are preserved when copying. Compact copy mode only resizes static PNG, JPEG, and WebP images.

## Quick start

### 1. Choose a reaction folder

Open **Settings** from the gear icon or system tray. Pick a folder containing your reaction images. Subfolders are scanned recursively, so you can organize your collection like this:

```text
Reactions/
├── cats/
│   ├── impressed-cat.png
│   └── cat-jam.gif
├── memes/
│   ├── deal-with-it.png
│   └── surprised-pikachu.webp
└── work/
    └── approved.jpg
```

If no folder is configured, the app looks for a `Reactions` folder beside the system Pictures directory.

### 2. Add reactions

You can build the folder manually or add images in four ways:

- Drag PNG, JPEG, WebP, or GIF files into the picker
- Paste image data from the clipboard
- Paste an image already on the clipboard
- Copy files into the configured folder; the library refreshes when changes are detected

### 3. Summon the picker

The default global shortcut is:

```text
Ctrl + Shift + Space
```

The tray icon can also open or close the picker. Change the shortcut at any time in **Settings**.

### 4. Find and copy

Type part of a filename, a folder name, or a tag, then press Enter or click a reaction to copy it.

## Search

Reaction Picker uses a scoring fuzzy matcher rather than requiring exact text.

| Example | Matches |
| --- | --- |
| `cat` | Reaction names and tags containing `cat` |
| `angry cat` | Reactions matching both terms |
| `work appr` | Subsequence matches across names and folders |
| `#angry` | Reactions with the `angry` tag |
| `tag:cat` | Reactions with a matching `cat` tag |

Search is matched against:

- The image name
- The image's subfolder path
- The custom tags assigned to the image

Matched characters are highlighted in the result cards. Search results are ranked by best match.

## Keyboard and mouse controls

| Action | Control |
| --- | --- |
| Move through reactions | Arrow keys |
| Copy the highlighted reaction | Enter |
| Copy highlighted reaction as a file | Shift + Enter |
| Preview the highlighted reaction | Hold Space or F3 |
| Toggle favorite | Ctrl + D |
| Open context menu | Right-click, Menu key, or Shift + F10 |
| Add/remove from a Ctrl selection | Ctrl/Meta + click |
| Select a range | Shift + click |
| Copy all selected reactions | Enter or **Copy files** |
| Clear a selection | Escape |
| Close/clear the current view | Escape |
| Toggle global picker visibility | Default: Ctrl + Shift + Space |
| Sort mode | Click **Recent**, **Top**, or **A-Z** |

## Actions

Right-click any reaction to:

- Copy it as image data
- Copy it as a file
- Add or remove it from favorites
- Add comma-separated tags
- Rename the file
- Reveal it in Windows Explorer
- Delete it after confirmation

Selected reactions can be favorite-toggled, copied as files, or deleted in one batch.

## Settings

The settings panel includes:

- **Image folder** - choose the root library and scan subfolders
- **Global shortcut** - record a custom shortcut containing Ctrl, Alt, Shift, or Win
- **Copy quality** - original or compact 720 px static images
- **Grid density** - comfortable cards or compact tiles
- **Start with Windows** - run in the background after sign-in
- **Maintenance** - clear thumbnail cache, usage history, or reset window size

The window remembers its size and position preferences, theme, sort mode, folder filters, and copy settings.

## Development

### Prerequisites

Reaction Picker requires:

- [Node.js](https://nodejs.org/) and npm
- [Rust](https://www.rust-lang.org/tools/install)
- [Tauri's platform prerequisites](https://v2.tauri.app/start/prerequisites/)
- Microsoft Visual C++ Build Tools for Windows development

### Install dependencies

```powershell
npm install
```

### Run in development

```powershell
npm run tauri dev
```

This starts the Vite frontend and the native Tauri shell. The frontend is served on port `1420`.

### Run frontend-only checks

```powershell
npm run dev
npm run build
npm run preview
```

The Tauri build command compiles the Rust backend and production frontend.

### Updates

Reaction Picker can check GitHub Releases for signed Tauri updater manifests. Automatic checks are enabled by default and can be changed in **Settings → Advanced**.

Release builds require the updater private key and the corresponding public key configured in `src-tauri/tauri.conf.json`:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "E:\Documents\Projects\ReactionImagePicker\OutsideStorage\tauri-updater.key"
npm run tauri build
```

Do not commit the private key or add it to source control. Store it in a GitHub Actions secret for tagged releases.

### Create installers

```powershell
npm run tauri build
```

The Windows configuration targets both NSIS and MSI installers.

## Project structure

```text
.
├── src/
│   ├── main.ts         # Application bootstrap and native events
│   ├── core/           # Preferences, store, Tauri API, theme, and updater
│   ├── components/     # Fluent dialogs, dropdowns, menus, and controls
│   ├── layout/         # Mosaic, justified, and spatial navigation
│   ├── views/          # Picker and settings views
│   ├── styles/         # Tokens, themes, and component styles
│   ├── fuzzy.ts        # Fuzzy/subsequence search and tag scoring
│   └── icons.ts        # Fluent inline SVG icon system
├── src-tauri/
│   ├── src/
│   │   ├── lib.rs      # Native commands, tray, hotkey, clipboard, and state
│   │   └── main.rs     # Desktop entry point
│   ├── capabilities/   # Tauri window permissions
│   ├── icons/          # Bundled app icons
│   └── tauri.conf.json # Window, build, and installer configuration
├── index.html          # Application markup
├── package.json        # Frontend dependencies and scripts
└── vite.config.ts      # Vite/Tauri development configuration
```

## How it works

The TypeScript frontend handles:

- Rendering the searchable grid
- Folder and tag filtering
- Multi-selection and keyboard navigation
- Drag, paste, preview, rename, and settings interactions

The Rust backend handles:

- Recursive folder scanning
- Thumbnail generation and caching
- Favorites, tags, usage statistics, and preferences
- Global shortcuts and system tray integration
- Windows clipboard operations
- Image import, rename, reveal, and deletion
- Copy-quality resizing and GIF handling

Settings are stored as JSON in the app configuration directory. Thumbnails are stored in the app cache directory; clearing the cache only removes generated thumbnails, not reaction files.

## Technology

- [Tauri 2](https://v2.tauri.app/) - native desktop shell
- [Vanilla TypeScript](https://www.typescriptlang.org/) - lightweight frontend
- [Vite](https://vite.dev/) - development server and production builds
- [Rust](https://www.rust-lang.org/) - native filesystem and clipboard logic
- [image](https://crates.io/crates/image) - decoding and resizing
- [walkdir](https://crates.io/crates/walkdir) - recursive library scanning
- Tauri plugins for dialogs, global shortcuts, clipboard access, opener actions, and autostart

## Tips

- Name files naturally; the search fuzzy-matches filenames and subsequences.
- Put reactions in subfolders to get useful folder chips.
- Use tags for concepts that do not appear in a filename, such as `#approval`, `#sad`, or `#surprised`.
- Use compact copy mode for static images sent to chat apps.
- GIFs are copied as files on Windows so their animation is preserved.
- Use Ctrl + click or Shift + click to copy multiple reactions in one operation.
