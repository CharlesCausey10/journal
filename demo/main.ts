// Runs before the app's own entry point and stands in for Tauri, the desktop
// shell. Everything after this file is the desktop app's code, unchanged.
import { openDatabase } from './database';
import { addSampleJournal } from './sampleJournal';
import './banner.css';

const SAVED = 'journal-demo';
type Database = Awaited<ReturnType<typeof openDatabase>>;

// The journal lasts as long as the tab, so a reload keeps the visitor's changes.
function load() {
  try {
    const saved = sessionStorage.getItem(SAVED);
    return saved
      ? Uint8Array.from(atob(saved), (character) => character.charCodeAt(0))
      : undefined;
  } catch {
    return undefined;
  }
}
function store(database: Database) {
  try {
    let binary = '';
    for (const byte of database.file()) binary += String.fromCharCode(byte);
    sessionStorage.setItem(SAVED, btoa(binary));
  } catch {
    // Without storage the demo still works until the page is reloaded.
  }
}

let database: Database;
let startingOver = false;

async function open() {
  const saved = load();
  if (saved) {
    try {
      database = await openDatabase(saved);
      database.request('ready', null);
      return;
    } catch (error) {
      console.warn('Starting a new demo journal', error);
    }
  }
  database = await openDatabase();
  database.request('ready', null);
  await addSampleJournal(database.clock);
  store(database);
}

let opening: Promise<void> | undefined;
async function invoke(command: string, args?: Record<string, unknown>) {
  if (command !== 'journal_request') return null;
  const action = args?.action as string;
  // The app sends "ready" and waits for it before making any other request.
  if (action === 'ready') {
    opening ??= open();
    return opening;
  }
  const result = database.request(action, args?.input);
  if (!startingOver && !/:(list|get)/.test(action)) store(database);
  return result;
}

window.__TAURI__ = {
  core: { invoke: invoke as typeof window.__TAURI__.core.invoke },
  window: {
    getCurrentWindow: () => ({
      onCloseRequested: async () => () => {},
      destroy: async () => {},
    }),
  },
};

// The desktop app saves the last keystrokes as its window closes.
window.addEventListener('pagehide', () =>
  window.dispatchEvent(new Event('journal-flush')),
);

const banner = document.createElement('aside');
banner.className = 'demo-banner';
banner.setAttribute('aria-label', 'About this demo');
banner.innerHTML = `
  <p><strong>Live demo</strong> with sample entries. What you write stays in this tab and is cleared when you close it.</p>
  <button type="button">Start over</button>
  <a href="https://github.com/CharlesCausey10/journal/releases/latest" target="_blank" rel="noreferrer">Get the desktop app</a>`;
banner.querySelector('button')!.addEventListener('click', () => {
  startingOver = true;
  try {
    sessionStorage.removeItem(SAVED);
  } catch {
    // Nothing was stored.
  }
  window.location.reload();
});
document.body.prepend(banner);
