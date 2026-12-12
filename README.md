# Reaction Picker

## Summon. Search. Paste. Characters retrieved.

A blazing-fast, desktop-native reaction image launcher for Windows. Pull up your favorite images, stickers, GIFs, and memes from anywhere with a single hotkey. Fuzzy search, instant preview, copy to clipboard — then vanish back into the system tray.

![App Preview](https://github.com/ctrltml918/reaction-picker/blob/main/reaction-picker_ZBgAJCMrpl.png?raw=true)

![Platform](https://img.shields.io/badge/platform-Windows-0078D6?style=for-the-badge&logo=windows11&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2-FFC131?style=for-the-badge&logo=tauri&logoColor=black)
![Rust](https://img.shields.io/badge/Rust-backend-CE422B?style=for-the-badge&logo=rust&logoColor=white)
![Svelte](https://img.shields.io/badge/Svelte-frontend-FF3E00?style=for-the-badge&logo=svelte&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-typed%20logic-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-build-646CFF?style=for-the-badge&logo=vite&logoColor=white)

[**Features**](#features) · [**Quick Start**](#quick-start) · [**Search**](#search) · [**Controls**](#controls) · [**Development**](#development)

---

## What is this?

**Reaction Picker** keeps your favorite images, stickers, GIFs, and memes in one searchable tray app.

Summon it from anywhere with a global shortcut, find the right reaction with fuzzy search or tags, and copy it to your clipboard in a single click. The window floats above other apps and disappears the moment you copy or click away.

> **No tabbing, no file explorer, no digging through folders.** Just *summon → search → paste*.

---

## Features

### Velocity
- **Global shortcut** to summon or hide the picker from anywhere
- **Fuzzy search** across names, folders, and tags
- **Cached thumbnails** keep huge libraries snappy
- **System tray** mode keeps it quietly in the background
- **Windows startup** option to launch at sign-in

### Organization
- **Tags** with `#tag` filtering
- **Favorites** for your go-to reactions
- **Smart sorting**: recent, most-used, or A-Z
- **Subfolder browsing** with folder chips
- **Rename & delete** without leaving the app

### Copying
- **Copy as image** (paste pixels) or **as file**
- **Bulk selection** to copy many at once
- **GIFs preserved** when copying
- **Compact mode** resizes static images to 720 px

### Polish & Integration
- **Previews**: hover or hold **Space** / **F3** for a live peek
- **Drag-and-drop** import images directly into the library
- **Clipboard import** saves pasted images automatically
- **Dark & light** themes with an acrylic window effect that adapts to your Windows theme

### Supported formats

| Format support | Extensions |
| :--- | :--- |
| PNG | `.png` |
| JPEG | `.jpg` `.jpeg` |
| WebP | `.webp` |
| GIF | `.gif` |

> **NOTE:** GIFs are always preserved when copying. Compact copy mode only resizes **static** PNG, JPEG, and WebP images — animated GIFs pass through unchanged.

---

## Quick Start

### 1. Choose a reaction folder

Open **Settings** (gear icon or system tray) and pick a folder of images. Subfolders are scanned recursively, so organize however you like:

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

> If no folder is configured, the app looks for a `Reactions` folder beside your system Pictures directory.

### 2. Add reactions

| Method | How |
| :--- | :--- |
| **Drag & drop** | Drop PNG, JPEG, WebP, or GIF files into the picker |
| **Paste** | Paste image data from the clipboard and it's saved automatically |
| **Copy files** | Drop files into your folder; the library refreshes on change |

### 3. Summon the picker

```text
Ctrl + Shift + Space
```

The tray icon can also open or close the picker. You can change the shortcut any time in **Settings**.

### 4. Find, copy, paste

Type part of a filename, folder, or tag, then press **Enter** or click a reaction. It is on your clipboard. Paste away.

---

## Search

Reaction Picker uses a **scoring fuzzy matcher**, so you never need exact text.

| Type this | Get this |
| :--- | :--- |
| `cat` | Names and tags containing `cat` |
| `angry cat` | Reactions matching **both** terms |
| `work appr` | Subsequence matches across names and folders |
| `#angry` | Reactions tagged `angry` |
| `tag:cat` | Reactions with a matching `cat` tag |

Search matches against the **image name**, its **subfolder path**, and any **custom tags**. Matched characters are highlighted in the result cards, and results are ranked by best match.

---

## Controls

### Keyboard and mouse shortcuts

| Action | Control |
| :--- | :--- |
| Move through reactions | **Left**, **Up**, **Right**, **Down** |
| Copy highlighted reaction | **Enter** |
| Copy highlighted as a file | **Shift** + **Enter** |
| Preview highlighted | Hold **Space** or **F3** |
| Toggle favorite | **Ctrl** + **D** |
| Open context menu | Right-click, **Menu**, or **Shift** + **F10** |
| Add/remove from selection | **Ctrl** / **Meta** + click |
| Select a range | **Shift** + click |
| Copy all selected | **Enter** or **Copy files** |
| Clear selection / close view | **Esc** |
| Toggle picker visibility | **Ctrl** + **Shift** + **Space** (default) |
| Change sort mode | Click **Recent**, **Top**, or **A-Z** |

### Right-click actions

Right-click any reaction to:

- Copy it as image data
- Copy it as a file
- Add or remove it from favorites
- Add comma-separated tags
- Rename the file
- Reveal it in Windows Explorer
- Delete it (with confirmation)

Selected reactions can be favorite-toggled, copied as files, or deleted in one batch.

---

## Settings

| Setting | What it does |
| :--- | :--- |
| **Image folder** | Choose the root library (subfolders are scanned) |
| **Global shortcut** | Record a custom shortcut with Ctrl, Alt, Shift, or Win |
| **Copy quality** | Original, or compact 720 px for static images |
| **Grid density** | Comfortable cards or compact tiles |
| **Start with Windows** | Run in the background after sign-in |
| **Maintenance** | Clear thumbnail cache, usage history, or reset window size |

The app remembers your window size and position preferences, theme, sort mode, folder filters, and copy settings.

---

## Development

### Prerequisites

- [Node.js](https://nodejs.org/) and npm
- [Rust](https://www.rust-lang.org/tools/install)
- [Tauri's platform prerequisites](https://v2.tauri.app/start/prerequisites/)
- Microsoft Visual C++ Build Tools (Windows)

### Run it

```powershell
# Install dependencies
npm install

# Start the Vite frontend + native Tauri shell (frontend on port 1420)
npm run tauri dev
```

### Frontend-only checks

```powershell
npm run dev
npm run build
npm run preview
```

### Build installers

```powershell
npm run tauri build
```

The Windows configuration targets both **NSIS** and **MSI** installers.

### Updates and signed releases

Reaction Picker can check GitHub Releases for signed Tauri updater manifests. Automatic checks are on by default and can be changed in **Settings → Advanced**.

Release builds need the updater private key, plus the matching public key configured in `src-tauri/tauri.conf.json`:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "path\to\tauri-updater.key"
npm run tauri build
```

> [!WARNING]
> Never commit the private key to source control. Store it as a GitHub Actions secret for tagged releases.

### Automated GitHub releases

Pushing a semantic version tag starts the Windows release workflow:

```powershell
git tag v2.0.4
git push origin v2.0.4
```

The workflow automatically:

- Runs the frontend and Rust test suites
- Builds NSIS and MSI Windows installers
- Generates updater signature and manifest artifacts
- Creates a commit-based changelog
- Publishes the GitHub release and uploads the installer files

Configure these repository secrets under **Settings → Secrets and variables → Actions**:

| Secret | Purpose |
| :--- | :--- |
| `TAURI_SIGNING_PRIVATE_KEY` | Required Minisign private key used to sign updater archives |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Optional key password |

An existing tag can be republished by opening **Actions → Release → Run workflow** and entering the tag name.

---

## How it works

```mermaid
flowchart LR
    A["Svelte + TypeScript Frontend - Vite"] <-->|Tauri commands & events| B["Rust Backend"]
    B --> C[("Reaction folder")]
    B --> D[("Config & cache")]
    B --> E["Windows clipboard"]
    B --> F["Hotkey & tray"]
```

| Frontend (Svelte + TypeScript) | Backend (Rust) |
| :--- | :--- |
| Rendering the searchable grid | Recursive folder scanning |
| Folder and tag filtering | Thumbnail generation and caching |
| Multi-selection and keyboard navigation | Favorites, tags, usage stats, preferences |
| Drag, paste, preview, rename, settings | Global shortcuts and system tray |
| | Windows clipboard operations |
| | Import, rename, reveal, and delete |
| | Copy-quality resizing and GIF handling |

Settings are stored as JSON in the app config directory. Thumbnails live in the app cache directory, and clearing the cache only removes generated thumbnails, **never** your reaction files.

### Project structure

```text
.
├── src/
│   ├── main.ts         # Application bootstrap and native events
│   ├── App.svelte      # Main application view
│   ├── core/           # Preferences, store, Tauri API, theme, and updater
│   ├── components/     # Svelte hosts and shared UI state
│   ├── layout/         # Mosaic, justified, and spatial navigation
│   ├── views/          # Svelte picker, widget, and settings views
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

---

## Built with

| Tool | Role |
| :--- | :--- |
| [Tauri 2](https://v2.tauri.app/) | Native desktop shell |
| [Svelte](https://svelte.dev/) + [TypeScript](https://www.typescriptlang.org/) | Reactive frontend and typed application logic |
| [Vite](https://vite.dev/) | Dev server and production builds |
| [Rust](https://www.rust-lang.org/) | Filesystem and clipboard logic |
| [image](https://crates.io/crates/image) | Decoding and resizing |
| [walkdir](https://crates.io/crates/walkdir) | Recursive library scanning |
| Tauri plugins | Dialogs, global shortcuts, clipboard, opener, autostart |

---

## Pro tips

- **Name files naturally.** The fuzzy matcher searches filenames and subsequences — no exact text needed.
- **Use subfolders** to get handy folder chips appear automatically in the picker.
- **Tag concepts** that aren't in the filename, like `#approval`, `#sad`, or `#surprised`.
- **Use compact copy mode** for static images headed to chat apps — they'll resize to 720 px.
- **GIFs copy as files** on Windows so the animation survives the trip.
- **Ctrl/Shift + click** to copy multiple reactions in one go.

---

**Made with Rust, Svelte, and TypeScript**

If Reaction Picker saves you time, consider leaving a star on the repo.
