# Journal

A daily journal for your desktop that you arrange yourself. Put notes, tasks and lists where you want them, choose how often each one starts fresh, and keep everything in a database on your own computer.

**[Try it in your browser](https://charlescausey10.github.io/journal/)** with sample entries, or **[download the latest release](https://github.com/CharlesCausey10/journal/releases/latest)** for Windows, macOS or Linux.

![The Journal window. Notes and "For tomorrow" are in the center, yesterday's note is on the left, and a task checklist is on the right.](docs/images/journal.png)

## Features

- **Sections you arrange.** Add sections to the center, the sidebars, the top or the bottom, then drag to move or resize them. Center sections can be rows, columns or a grid, and sections that share a side become tabs.
- **A schedule for each section.** A section can start fresh every day, week, month or year, or keep its text for good. It can also begin with starting text, such as a daily checklist.
- **Yesterday's notes, today.** A section can show the most recent earlier entry from another one, so what you write under "For tomorrow" is waiting the next day.
- **Formatting as you type.** Markdown shortcuts create headings, lists, quotes, links and checklists. Checked items can move to the bottom of their list.
- **Past days to look back on.** Step back a day at a time or pick a date. Past days are read-only.
- **Your look.** Choose from six color schemes, two of them dark, and six fonts. Text size is set per section.
- **Local and automatic.** Entries save as you type to a SQLite file on your computer. There is no account, and writing works offline.

Hover over a section and select its gear to change it. Layout changes such as moving, renaming or removing a section can be undone. A removed section keeps its saved entries, and you can restore it later from Settings.

| Section settings | Midnight blue color scheme |
| --- | --- |
| ![The settings panel for the Tasks section, with its title, location, schedule and text size.](docs/images/section-settings.png) | ![The same journal in the dark Midnight blue color scheme.](docs/images/journal-dark.png) |

## Install

Get the file for your system from the [latest release](https://github.com/CharlesCausey10/journal/releases/latest).

| System | File |
| --- | --- |
| Windows (x64) | `.exe` installer |
| macOS 11 or later (Intel and Apple Silicon) | `.dmg` |
| Linux (x64) | `.AppImage` |

**The installers are not code-signed, so Windows and macOS may warn you or block the app the first time you open it.** If you downloaded it from this repository's releases page and want to continue:

- **Windows:** if you see "Windows protected your PC", select **More info**, then **Run anyway**.
- **macOS:** try to open Journal once, then go to **System Settings > Privacy & Security** and select **Open Anyway**. Apple explains this in [Safely open apps on your Mac](https://support.apple.com/en-us/102445).
- **Linux:** make the AppImage executable before you run it, for example with `chmod +x`.

## How it is built

- **[Tauri 2](https://v2.tauri.app/)** provides the desktop window and installers, using the operating system's own web view instead of bundling a browser.
- **[React](https://react.dev/) and TypeScript** draw the interface, built with Vite. [Lexical](https://lexical.dev/) powers the text editor, and entries are stored as Markdown.
- **Rust and [SQLite](https://www.sqlite.org/)** handle the data. The interface sends requests to a small Rust layer, which checks them and runs each one in a database transaction.

The interface is in [`src/renderer`](src/renderer) and the Rust code is in [`src-tauri/src`](src-tauri/src).

## Build from source

Install Node.js 24+, Rust stable, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system. On Windows, the build scripts also recognize a local Rust toolchain under `output/tauri-toolchain`.

```sh
npm ci
npm start
```

Development uses a separate journal. Run `npm run build` to build the full application executable or `npm run package` to build installers for the current operating system. By default, Cargo writes the executable under `src-tauri/target/release` and installers under its `bundle` directory. Windows uses WebView2. The installer downloads its bootstrapper if required.

## Browser demo

The [browser demo](https://charlescausey10.github.io/journal/) runs this same source, with the Rust database code compiled to WebAssembly. It updates whenever `main` changes. See [demo/README.md](demo/README.md) for how it works.

## Local data and recovery

Journal stores its personal database in the following locations.

- Windows — `%APPDATA%\com.charlescausey.journal\journal.sqlite`
- macOS — `~/Library/Application Support/com.charlescausey.journal/journal.sqlite`

Close Journal before copying the database folder for a backup.

Journal checks older schema versions 1–3 and upgrades them to version 4. It saves verified before/after snapshots under `backups/tauri` and compares existing entries, blocks and settings before committing the migration. When startup fails, the recovery screen lets you retry, locate the data folder, or select a SQLite backup. Before removing a section, or changing when it starts fresh or what it shows, Journal saves a verified copy to `backups/layout` and keeps the latest 30. Restore verifies the selected database and archives the displaced database and its SQLite sidecars under `backups/recovery`.

## Verify

```sh
npm exec tsc -- --noEmit
npm run lint
npm test -- --runInBand
npm run build:web
npm run test:native
```

On Windows, run `npm run test:smoke` after a release build. It starts the packaged app with a fresh temporary journal, types in the Notes editor, closes the window, and checks the text and checklist preference after reopening.

## Releases

The desktop CI workflow builds on Windows, macOS and Linux. The release workflow prepares a draft on version tags. It builds a Windows x64 installer, a universal macOS DMG for Intel and Apple Silicon, and a Linux AppImage. For automatic update builds, configure the repository variable `JOURNAL_UPDATER_PUBLIC_KEY` and the matching secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` before tagging. For signed and notarized macOS distribution, configure the Apple certificate and notarization secrets referenced in the workflow.

Signed release builds check for updates and offer installation when closing after saving. Builds without the update key use manual installation. Create a GitHub release draft for the version tag before pushing it so the workflow can attach the installers.

## License

[MIT](LICENSE). The daily quotes come from an 1896 collection described in [QUOTE_SOURCES.md](QUOTE_SOURCES.md).
