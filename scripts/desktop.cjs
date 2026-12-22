const { spawnSync } = require('node:child_process');
require('./local-toolchain.cjs');

const args = process.argv.slice(2);
const result =
  args[0] === 'test'
    ? spawnSync(
        'cargo',
        [
          'test',
          '--locked',
          '--manifest-path',
          'src-tauri/Cargo.toml',
          ...args.slice(1),
        ],
        { stdio: 'inherit' },
      )
    : spawnSync(
        process.execPath,
        [require.resolve('@tauri-apps/cli/tauri.js'), ...args],
        { stdio: 'inherit' },
      );
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
