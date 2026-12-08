<div align="center">

<!-- Optional: add a logo, e.g. <img src="docs/logo.png" width="120" alt="Reaction Picker logo" /> -->

# Reaction Picker

### Find the perfect reaction. Paste it anywhere. Get back to the conversation.

A blazing-fast, desktop-native reaction image launcher for Windows.<br/>
Summon it with a hotkey, search, click, paste. Done.

<br/>

![Platform](https://img.shields.io/badge/platform-Windows-0078D6?style=for-the-badge&logo=windows11&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2-FFC131?style=for-the-badge&logo=tauri&logoColor=black)
![Rust](https://img.shields.io/badge/Rust-backend-CE422B?style=for-the-badge&logo=rust&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-frontend-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-build-646CFF?style=for-the-badge&logo=vite&logoColor=white)

<br/>

<!-- Add a screenshot or demo GIF here — it makes the biggest difference! -->
<!-- <img src="docs/demo.gif" width="720" alt="Reaction Picker demo" /> -->

[**Features**](#features) · [**Quick Start**](#quick-start) · [**Search**](#search) · [**Controls**](#controls) · [**Development**](#development)

</div>

---

## What is this?

**Reaction Picker** keeps your favorite images, stickers, GIFs, and memes in one searchable tray app.

Hit a global shortcut from anywhere, find the right reaction with fuzzy search or tags, and copy it straight to your clipboard in one click. The window pops up near your cursor, floats above other apps, and vanishes the moment you copy or click away.

> **No tabbing, no file explorer, no digging through folders.** Just *summon → search → paste*.

---

## Features

<table>
<tr>
<td width="50%" valign="top">

### Speed
- **Global shortcut** to summon or hide the picker from anywhere
- **Fuzzy search** across names, folders, and tags
- **Cached thumbnails** keep huge libraries snappy
- **System tray** mode keeps it quietly in the background
- **Windows startup** option to launch at sign-in

</td>
<td width="50%" valign="top">

### Organization
- **Tags** with `#tag` filtering
- **Favorites** for your go-to reactions
- **Smart sorting**: recent, most-used, or A-Z
- **Subfolder browsing** with folder chips
- **Rename & delete** without leaving the app

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Copying
- **Copy as image** (paste pixels) or **as file**
- **Bulk selection** to copy many at once
- **GIFs preserved** when copying
- **Compact mode** resizes static images to 720 px

</td>
<td width="50%" valign="top">

### Polish
- **Previews**: hover or hold <kbd>Space</kbd> / <kbd>F3</kbd>
- **Drag-and-drop** import
- **Clipboard import** saves pasted images automatically
- **Dark & light** themes with acrylic window effect

</td>
</tr>
</table>

### Supported formats

| Format | Extensions |
| :--- | :--- |
| PNG | `.png` |
| JPEG | `.jpg` `.jpeg` |
| WebP | `.webp` |
| GIF | `.gif` |

> [!NOTE]
> GIFs are always preserved when copying. Compact copy mode only resizes **static** PNG, JPEG, and WebP images.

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

Type part of a filename, folder, or tag, then press <kbd>Enter</kbd> or click a reaction. It's on your clipboard. Paste away. 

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

<details open>
<summary><b>Keyboard & mouse shortcuts</b></summary>

<br/>

| Action | Control |
| :--- | :--- |
| Move through reactions | <kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> |
| Copy highlighted reaction | <kbd>Enter</kbd> |
| Copy highlighted as a file | <kbd>Shift</kbd> + <kbd>Enter</kbd> |
| Preview highlighted | Hold <kbd>Space</kbd> or <kbd>F3</kbd> |
| Toggle favorite | <kbd>Ctrl</kbd> + <kbd>D</kbd> |
| Open context menu | Right-click, <kbd>Menu</kbd>, or <kbd>Shift</kbd> + <kbd>F10</kbd> |
| Add/remove from selection | <kbd>Ctrl</kbd>/<kbd>Meta</kbd> + click |
| Select a range | <kbd>Shift</kbd> + click |
| Copy all selected | <kbd>Enter</kbd> or **Copy files** |
| Clear selection / close view | <kbd>Esc</kbd> |
| Toggle picker visibility | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Space</kbd> (default) |
| Change sort mode | Click **Recent**, **Top**, or **A-Z** |

</details>

<details>
<summary><b>Right-click actions</b></summary>

<br/>

Right-click any reaction to:

- Copy it as image data
- Copy it as a file
- Add or remove it from favorites
- Add comma-separated tags
- Rename the file
- Reveal it in Windows Explorer
- Delete it (with confirmation)

Selected reactions can be favorite-toggled, copied as files, or deleted in one batch.

</details>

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

<details>
<summary><b>Updates & signed releases</b></summary>

<br/>

Reaction Picker can check GitHub Releases for signed Tauri updater manifests. Automatic checks are on by default and can be changed in **Settings → Advanced**.

Release builds need the updater private key, plus the matching public key configured in `src-tauri/tauri.conf.json`:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "path\to\tauri-updater.key"
npm run tauri build
```

> [!WARNING]
> Never commit the private key to source control. Store it as a GitHub Actions secret for tagged releases.

</details>

### Automated GitHub releases

Pushing a semantic version tag starts the Windows release workflow:

```powershell
git tag v1.1.0
git push origin v1.1.0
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
    A["TypeScript Frontend<br/>(Vite)"] <-->|Tauri commands & events| B["Rust Backend"]
    B --> C[("Reaction folder")]
    B --> D[("Config & cache")]
    B --> E["Windows clipboard"]
    B --> F["Hotkey & tray"]
```

| Frontend (TypeScript) | Backend (Rust) |
| :--- | :--- |
| Rendering the searchable grid | Recursive folder scanning |
| Folder and tag filtering | Thumbnail generation and caching |
| Multi-selection and keyboard navigation | Favorites, tags, usage stats, preferences |
| Drag, paste, preview, rename, settings | Global shortcuts and system tray |
| | Windows clipboard operations |
| | Import, rename, reveal, and delete |
| | Copy-quality resizing and GIF handling |

Settings are stored as JSON in the app config directory. Thumbnails live in the app cache directory, and clearing the cache only removes generated thumbnails, **never** your reaction files.

<details>
<summary><b>Project structure</b></summary>

<br/>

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

</details>

---

## Built with

| Tool | Role |
| :--- | :--- |
| [Tauri 2](https://v2.tauri.app/) | Native desktop shell |
| [Vanilla TypeScript](https://www.typescriptlang.org/) | Lightweight frontend |
| [Vite](https://vite.dev/) | Dev server and production builds |
| [Rust](https://www.rust-lang.org/) | Filesystem and clipboard logic |
| [image](https://crates.io/crates/image) | Decoding and resizing |
| [walkdir](https://crates.io/crates/walkdir) | Recursive library scanning |
| Tauri plugins | Dialogs, global shortcuts, clipboard, opener, autostart |

---

## Pro tips

- **Name files naturally.** Search fuzzy-matches filenames and subsequences.
- **Use subfolders** to get handy folder chips.
- **Tag concepts** that aren't in the filename, like `#approval`, `#sad`, or `#surprised`.
- **Use compact copy mode** for static images headed to chat apps.
- **GIFs copy as files** on Windows so the animation survives.
- **Ctrl/Shift + click** to copy multiple reactions in one go.

---

<div align="center">

**Made with Rust and TypeScript**

If Reaction Picker saves you time, consider leaving a star on the repo.

</div>