<p align="center">
  <img src="apps/desktop/icon.svg" width="180" alt="SaveForge icon: a hammer striking a stone, with code and hex numbers flying off">
</p>

<h1 align="center">SaveForge</h1>

<p align="center">Open any save. Forge it into whatever you want.</p>

SaveForge is a save-file editor for Windows. Open a game's save, change gold, items, stats or
flags, and write it back. Your files never leave your computer: the app only contacts GitHub, to
look for a newer version of itself.

![SaveForge editing a save](docs/screenshots/desktop.png)

## Download

Get the installer from the [latest release](https://github.com/Hashem6060/SaveForge/releases/latest).
It is not code-signed, so Windows may say "Windows protected your PC": choose **More info**, then
**Run anyway**. After that, SaveForge offers new versions itself.

## What it opens

The format is recognised from the file's contents, not its name.

| Save                 | Notes                                             |
| -------------------- | ------------------------------------------------- |
| Twine (SugarCube)    | The game's variables at the point where you saved |
| LZString save codes  | Holding JSON                                      |
| JSON                 | Also JSON stored as text inside JSON              |
| Base64 save codes    | Holding JSON, gzip-compressed JSON or text        |
| gzip-compressed JSON |                                                   |
| SQLite databases     | Tables and rows                                   |
| Plain text           |                                                   |
| Anything else        | Hex editor                                        |

## What it does

- Open as many saves as you like in tabs, the same one twice if you want, and compare any two.
- Search values by name or value, or browse the whole structure.
- Undo, redo and a before-and-after view of every change.
- Saving goes into your project folder. Without one, SaveForge asks where to save every time.
  Whatever a save replaces is kept as a backup (the last five).
- Batch edit: set one value across many saves.
- Drag and drop, recent files and Windows "Open with".
- Ctrl+T new tab, Ctrl+W close, Ctrl+Tab next, Ctrl+S save.

Close the game before editing its save, and keep a copy of saves you care about.

## Build from source

You need Node (the version in `.node-version`) with Corepack. The desktop app also needs
[Rust and the Microsoft C++ build tools](https://v2.tauri.app/start/prerequisites/).

```sh
corepack enable            # Node 25+: npm install -g corepack first
pnpm install
pnpm dev                                  # in a browser
pnpm --filter @saveforge/desktop dev      # in a desktop window
pnpm check && pnpm test
```

`pnpm --filter @saveforge/desktop bundle` makes an installer. It signs the build for self-update,
so a fork needs its own key (`tauri signer generate`), and its own public key and release address
in `apps/desktop/src-tauri/tauri.conf.json`.

## Project layout

| Folder          | Contents                                                                |
| --------------- | ----------------------------------------------------------------------- |
| `packages/core` | Format detection, parsing, editing and backups; no browser or Node APIs |
| `apps/web`      | The interface (React)                                                   |
| `apps/desktop`  | The Windows app (Tauri)                                                 |
| `docs/formats`  | What is known about each save format, and where it came from            |
| `fixtures`      | Sample saves used by the tests                                          |

## Release a new version

Set the version in `apps/desktop/src-tauri/Cargo.toml` (and `Cargo.lock`), commit, and push a
matching tag such as `v0.0.2`. GitHub builds, signs and publishes it, and installed copies offer
the update.
