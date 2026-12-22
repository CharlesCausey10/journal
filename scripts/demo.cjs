// Builds the app's database code for the browser, then builds or serves the demo.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
require('./local-toolchain.cjs');

const sdk = process.env.WASI_SDK_PATH && path.resolve(process.env.WASI_SDK_PATH);
if (!sdk) {
  console.error('Set WASI_SDK_PATH to a WASI SDK folder. See demo/README.md.');
  process.exit(1);
}
const env = {
  ...process.env,
  WASI_SDK_PATH: sdk,
  CC_wasm32_wasip1: path.join(sdk, 'bin/clang'),
  AR_wasm32_wasip1: path.join(sdk, 'bin/llvm-ar'),
  // libsqlite3-sys only sets these for the target's former name, wasm32-wasi.
  LIBSQLITE3_FLAGS: [
    '-USQLITE_THREADSAFE',
    '-DSQLITE_THREADSAFE=0',
    '-DLONGDOUBLE_TYPE=double',
    '-D_WASI_EMULATED_MMAN',
    '-D_WASI_EMULATED_GETPID',
    '-D_WASI_EMULATED_SIGNAL',
    '-D_WASI_EMULATED_PROCESS_CLOCKS',
  ].join(' '),
};
function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', env });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('cargo', [
  'build', '--release', '--locked',
  '--target', 'wasm32-wasip1',
  '--manifest-path', 'demo/Cargo.toml',
  '--target-dir', 'demo/target',
]);
run(process.execPath, [
  path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js'),
  ...process.argv.slice(2),
  '--config', 'vite.demo.config.mts',
]);
