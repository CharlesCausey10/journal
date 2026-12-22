// Uses the Rust toolchain under output/tauri-toolchain when there is one.
const fs = require('node:fs');
const path = require('node:path');

const local = path.resolve('output/tauri-toolchain');
if (fs.existsSync(path.join(local, 'cargo/bin/cargo.exe'))) {
  process.env.CARGO_HOME = path.join(local, 'cargo');
  process.env.RUSTUP_HOME = path.join(local, 'rustup');
  process.env.PATH =
    path.join(local, 'cargo/bin') + path.delimiter + process.env.PATH;
}
