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
const LIMIT_MS = 90_000;
// Reported when the check fails.
const EVENTS = new Set([
  'Inspector.targetCrashed',
  'Log.entryAdded',
  'Page.frameNavigated',
  'Page.javascriptDialogOpening',
  'Page.loadEventFired',
  'Runtime.consoleAPICalled',
  'Runtime.exceptionThrown',
]);

async function main() {
  // Fail with the reason instead of holding a CI runner until its time limit.
  let stage;
  let chromeOutput = '';
  let chrome;
  const enter = (name) => {
    stage = name;
    console.log(name);
  };
  const watchdog = setTimeout(() => {
    console.error(`Timed out: ${stage}\nChrome's output:\n${chromeOutput}`);
    chrome?.kill('SIGKILL');
    process.exit(1);
  }, LIMIT_MS);

  enter('Starting the preview server');
  const { preview } = await import('vite');
  const server = await preview({
    configFile: 'vite.demo.config.mts',
    preview: { host: '127.0.0.1', port: 1422, strictPort: true },
  });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-demo-'));
  enter('Starting Chrome');
  chrome = spawn(
    process.env.CHROME_PATH || 'google-chrome',
    [
      '--headless',
      '--no-sandbox',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const exited = once(chrome, 'exit');
  let socket;
  try {
    const port = await new Promise((resolve, reject) => {
      createInterface({ input: chrome.stderr }).on('line', (line) => {
        chromeOutput += `${line}\n`;
        const match = line.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/);
        if (match) resolve(match[1]);
      });
      chrome.on('error', reject);
      chrome.on('exit', () =>
        reject(new Error('Chrome closed early')),
      );
    });
    enter('Finding the page');
    let page;
    while (!page) {
      const targets = await fetch(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(5_000),
      });
      page = (await targets.json()).find(
        ({ type, url }) => type === 'page' && url === 'about:blank',
      );
      if (!page) await wait(100);
    }
    enter('Connecting to the page');
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await once(socket, 'open');

    socket.addEventListener('message', ({ data }) => {
      const { error, method } = JSON.parse(data);
      if (error || EVENTS.has(method)) chromeOutput += `${data}\n`;
    });
    let nextId = 0;
    // A reload can drop a reply, so callers get nothing and ask again.
    const send = (method, params) => {
      nextId += 1;
      const id = nextId;
      const reply = new Promise((resolve) => {
        socket.addEventListener('message', function receive({ data }) {
          const message = JSON.parse(data);
          if (message.id !== id) return;
          socket.removeEventListener('message', receive);
          resolve(message.result);
        });
      });
      socket.send(JSON.stringify({ id, method, params }));
      return Promise.race([reply, wait(5_000)]);
    };
    const evaluate = async (expression) => {
      const reply = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      return reply?.result?.value;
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

    // Connect before opening the demo so its errors are recorded from the start.
    enter('Opening the demo');
    await Promise.all(
      ['Page', 'Runtime', 'Log', 'Inspector'].map((domain) =>
        send(`${domain}.enable`),
      ),
    );
    await send('Page.navigate', { url: PAGE });
    enter('Waiting for the sample entries');
    await waitForText('Finally fixed the wobbly kitchen shelf');
    enter('Adding a section and reloading');
    await evaluate(
      "journal.blocks.add('Smoke test', 'center').then(() => { setTimeout(() => location.reload()); })",
    );
    await waitForText('Smoke test');
    console.log('The demo shows its sample entries and keeps changes.');
  } catch (error) {
    console.error(`Chrome's output:\n${chromeOutput}`);
    throw error;
  } finally {
    socket?.close();
    chrome.kill('SIGKILL');
    await exited;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    await server.close();
    clearTimeout(watchdog);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
