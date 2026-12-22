# Browser demo

The demo is the desktop app with a different shell. It has no copy of the app's screens, saving rules or database schema, so a change to the app reaches the demo the next time it is built.

| Part | Desktop app | Demo |
| --- | --- | --- |
| Interface | `src/renderer` | The same files |
| Saving, layout and dates | `src-tauri/src/journal.rs` | The same file, compiled to WebAssembly |
| Database setup and schema | `src-tauri/src/storage.rs`, `schema.sql` | The same files, compiled to WebAssembly |
| Shell | Tauri, in `src-tauri/src/main.rs` | `main.ts`, `database.ts` and `src/lib.rs` in this folder |

Edit this folder to change the banner or the sample entries. It also needs a change if the interface starts using a new Tauri command, or if the shared Rust files need a new dependency, which goes in `Cargo.toml` here too. The "Browser demo" workflow builds and opens the demo on every pull request, so it fails if the two stop fitting together.

Visitors' changes are kept in their browser tab's session storage and are never sent anywhere.

## Run it

The workflow builds the demo, so this is only needed to try it locally.

1. Run `rustup target add wasm32-wasip1`.
2. Download and unpack [WASI SDK 25](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-25), which compiles SQLite, and set `WASI_SDK_PATH` to its folder.
3. Run `npm run demo` and open <http://127.0.0.1:1421>.

`npm run demo:build` writes the finished site to `dist-demo`, and `npm run demo:smoke` checks it in Chrome.

## Publish it

In the repository's **Settings > Pages**, set **Source** to **GitHub Actions**, then run the "Browser demo" workflow on `main`. After that, every change to `main` updates the demo. Nothing is published while Pages is off.
