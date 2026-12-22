// Opens the built demo in headless Chrome, checks that the sample entries reach
// the page, then adds a section and checks that it is still there after a
// reload. Set CHROME_PATH if Chrome is not available as google-chrome.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { setTimeout: wait } = require('node:timers/promises');

const PAGE = 'http://127.0.0.1:1422/';

async function main() {
  const { preview } = await import('vite');
  const server = await preview({
    configFile: 'vite.demo.config.mts',
    preview: { host: '127.0.0.1', port: 1422, strictPort: true },
  });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-demo-'));
  const chrome = spawn(
    process.env.CHROME_PATH || 'google-chrome',
    [
      '--headless',
      '--no-sandbox',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      PAGE,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const exited = once(chrome, 'exit');
  let socket;
  try {
    let port;
    for await (const line of createInterface({ input: chrome.stderr })) {
      port = line.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/)?.[1];
      if (port) break;
    }
    chrome.stderr.resume();
    const targets = await fetch(`http://127.0.0.1:${port}/json/list`);
    const page = (await targets.json()).find(({ type }) => type === 'page');
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await once(socket, 'open');

    const replies = new Map();
    socket.addEventListener('message', ({ data }) => {
      const { id, result } = JSON.parse(data);
      replies.get(id)?.(result);
    });
    let nextId = 0;
    const evaluate = async (expression) => {
      nextId += 1;
      const id = nextId;
      const reply = new Promise((resolve) => {
        replies.set(id, resolve);
      });
      socket.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true },
        }),
      );
      return (await reply)?.result?.value;
    };
    const waitForText = async (text) => {
      const deadline = Date.now() + 20_000;
      let shown;
      do {
        shown = await evaluate('document.body?.innerText');
        if (shown?.includes(text)) return;
        await wait(100);
      } while (Date.now() < deadline);
      throw new Error(`"${text}" did not appear. The page shows:\n${shown}`);
    };

    await waitForText('Finally fixed the wobbly kitchen shelf');
    await evaluate(
      "journal.blocks.add('Smoke test', 'center').then(() => { setTimeout(() => location.reload()); })",
    );
    await waitForText('Smoke test');
    console.log('The demo shows its sample entries and keeps changes.');
  } finally {
    socket?.close();
    chrome.kill();
    await exited;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    await server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
