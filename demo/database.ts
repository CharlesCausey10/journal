import {
  ConsoleStdout,
  Directory,
  File,
  OpenFile,
  PreopenDirectory,
  WASI,
} from '@bjorn3/browser_wasi_shim';
import wasmUrl from './target/wasm32-wasip1/release/journal_demo.wasm?url';

const FILE = 'journal.sqlite';
const REALTIME_CLOCK = 0;

interface Exports {
  [name: string]: WebAssembly.ExportValue;
  memory: WebAssembly.Memory;
  prepare_request(length: number): number;
  run_request(): number;
  response(): number;
}

let compiled: Promise<WebAssembly.Module> | undefined;

/** The desktop app's Rust and SQLite code, running on files kept in memory. */
export async function openDatabase(saved?: Uint8Array) {
  compiled ??= fetch(wasmUrl).then(async (response) => {
    if (!response.ok) throw new Error('The demo could not be downloaded.');
    return WebAssembly.compile(await response.arrayBuffer());
  });
  const folder = new Directory(saved ? [[FILE, new File(saved)]] : []);
  const log = () => ConsoleStdout.lineBuffered((line) => console.warn(line));
  const wasi = new WASI([], [], [
    new OpenFile(new File([])),
    log(),
    log(),
    new PreopenDirectory('/', new Map([['journal', folder]])),
  ]);
  const clock = { daysAgo: 0 };
  const systemClock = wasi.wasiImport.clock_time_get;
  let exports: Exports;
  const instance = await WebAssembly.instantiate(await compiled, {
    wasi_snapshot_preview1: {
      ...wasi.wasiImport,
      // WASI has no time zones, so Rust reads its clock as local time. Give it
      // the visitor's local time so both halves of the app agree on the date.
      clock_time_get(id: number, precision: bigint, address: number) {
        if (id !== REALTIME_CLOCK) return systemClock(id, precision, address);
        const now = new Date();
        now.setDate(now.getDate() - clock.daysAgo);
        const local = now.getTime() - now.getTimezoneOffset() * 60_000;
        new DataView(exports.memory.buffer).setBigUint64(
          address,
          BigInt(local) * 1_000_000n,
          true,
        );
        return 0;
      },
    },
  });
  exports = instance.exports as Exports;
  wasi.initialize(instance as Parameters<typeof wasi.initialize>[0]);

  return {
    /** Lets sample entries be written on earlier days. */
    clock,
    request(action: string, input: unknown) {
      const message = new TextEncoder().encode(
        JSON.stringify({ action, input }),
      );
      const address = exports.prepare_request(message.length);
      new Uint8Array(exports.memory.buffer, address, message.length).set(
        message,
      );
      const length = exports.run_request();
      const result = JSON.parse(
        new TextDecoder().decode(
          new Uint8Array(exports.memory.buffer, exports.response(), length),
        ),
      );
      // Tauri also rejects with the message alone.
      if ('error' in result) throw result.error;
      return result.value;
    },
    file: () => (folder.contents.get(FILE) as File).data,
  };
}
