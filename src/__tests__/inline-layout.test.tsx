import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Block, LayoutSettings } from '../shared/journal';
import App from '../renderer/App';

jest.mock('../renderer/dailyQuotes', () => ({
  quoteForDate: jest.fn().mockResolvedValue({ text: 'Quote', author: 'Author' }),
}));

jest.mock('../renderer/MarkdownEditor.js', () => ({
  __esModule: true,
  default: () => null,
}), { virtual: true });

const layoutSettings: LayoutSettings = {
  centerOrientation: 'vertical',
  headerSizePx: 48,
  footerSizePx: 36,
  leftSizePx: 180,
  rightSizePx: 180,
  centerSizes: {},
  fontFamily: 'handlee',
  colorScheme: 'paper',
  moveCheckedToBottom: false,
};

const block = (overrides: Partial<Block> & Pick<Block, 'id' | 'label' | 'placement' | 'position'>): Block => ({
  fontSizePx: 18,
  resetFrequency: 'daily',
  templateContent: '',
  previousEntryBlockId: null,
  ...overrides,
});

let blocks: Block[];

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 9, 22, 12) });
  try { localStorage.setItem('journal-inline-layout-tip-seen', '1'); } catch { /* ignore */ }
  blocks = [
    block({ id: 1, label: 'Notes', placement: 'center', position: 0 }),
    block({ id: 2, label: 'Tasks', placement: 'right', position: 0 }),
    block({ id: 3, label: 'Goals', placement: 'right', position: 1, resetFrequency: 'never' }),
    block({ id: 4, label: 'Yesterday', placement: 'left', position: 0, previousEntryBlockId: 1 }),
  ];
  Object.defineProperty(window, 'ResizeObserver', {
    configurable: true,
    value: jest.fn(() => ({ observe() {}, disconnect() {} })),
  });
  Object.defineProperty(window, 'journal', {
    configurable: true,
    value: {
      blocks: {
        list: jest.fn(async () => blocks),
        add: jest.fn(async (label: string, placement: Block['placement'], resetFrequency: Block['resetFrequency']) =>
          block({ id: 9, label, placement, position: 5, resetFrequency })),
        remove: jest.fn(async (id: number) => {
          blocks = blocks
            .filter((item) => item.id !== id)
            .map((item) => item.previousEntryBlockId === id ? { ...item, previousEntryBlockId: null } : item);
          return true;
        }),
        listRemoved: jest.fn().mockResolvedValue([]),
        restore: jest.fn(async () => blocks),
        move: jest.fn(async () => blocks),
        updateSettings: jest.fn(async (id: number, update: Partial<Block>) => {
          blocks = blocks.map((item) => item.id === id ? { ...item, ...update } : item);
          return blocks.find((item) => item.id === id);
        }),
      },
      entries: {
        listForDate: jest.fn().mockResolvedValue([]),
        save: jest.fn(async (entry) => ({ ...entry, id: 'saved' })),
      },
      layout: {
        get: jest.fn().mockResolvedValue(layoutSettings),
        setCenterOrientation: jest.fn().mockResolvedValue(undefined),
      },
      settings: {},
    },
  });
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

async function renderJournal() {
  render(<App />);
  await screen.findByText('Notes');
}

test('layout editing lives in the main view, without a separate mode', async () => {
  await renderJournal();
  expect(screen.queryByRole('button', { name: 'Edit Layout' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add section' })).toBeInTheDocument();
  for (const label of ['Notes', 'Tasks', 'Yesterday']) {
    expect(screen.getByRole('button', { name: `Settings for ${label}` })).toBeInTheDocument();
  }
});

test('linked sections stay visible today even before they have anything to show', async () => {
  await renderJournal();
  expect(screen.getByText('Yesterday')).toBeInTheDocument();
});

test('the add panel puts the cursor in its title once it is visible', async () => {
  await renderJournal();
  // Browsers ignore focus on hidden elements, but JSDOM allows it.
  const panelVisibility: string[] = [];
  const focus = HTMLElement.prototype.focus;
  const spy = jest.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function focused(this: HTMLElement) {
    const panel = this.closest<HTMLElement>('.add-section-panel');
    if (panel) panelVisibility.push(panel.style.visibility);
    focus.call(this);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add section' }));
  expect(within(screen.getByRole('dialog', { name: 'Add a section' })).getByRole('textbox')).toHaveFocus();
  expect(panelVisibility).toEqual(['visible']);
  spy.mockRestore();
});

describe('tab row', () => {
  // JSDOM has no layout, so give the row a width and the tools their real size.
  const layOut = (rowWidth: number) => {
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function width(this: HTMLElement) {
      return this.classList.contains('region-tabs') ? rowWidth : 0;
    });
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width(this: HTMLElement) {
      if (!this.classList.contains('region-tabs-tools')) return 0;
      return this.closest('.is-compact') ? 26 : 80;
    });
  };
  const addRightTabs = (count: number) => {
    for (let index = 0; index < count; index += 1) {
      blocks.push(block({ id: 20 + index, label: `Extra ${index}`, placement: 'right', position: 2 + index }));
    }
  };
  afterEach(() => jest.restoreAllMocks());

  test('has no list button while every tab fits', async () => {
    layOut(180);
    await renderJournal();
    expect(screen.queryByRole('button', { name: 'All right sidebar sections' })).not.toBeInTheDocument();
  });

  test('lists every section once the tabs no longer fit, by mouse and keyboard', async () => {
    layOut(300);
    addRightTabs(4);
    await renderJournal();
    const more = screen.getByRole('button', { name: 'All right sidebar sections' });
    fireEvent.click(more);
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitemradio').map((item) => item.textContent))
      .toEqual(['Tasks', 'Goals', 'Extra 0', 'Extra 1', 'Extra 2', 'Extra 3']);
    expect(within(menu).getByRole('menuitemradio', { name: 'Tasks' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(within(menu).getByRole('menuitemradio', { name: 'Extra 3' })).toHaveFocus();
    fireEvent.click(document.activeElement!);
    expect(screen.getByRole('tab', { name: 'Extra 3' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(more).toHaveFocus();
    fireEvent.click(more);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('a tab can be dragged to move its section', async () => {
    await renderJournal();
    const dataTransfer = { setData: jest.fn(), setDragImage: jest.fn(), effectAllowed: '' };
    fireEvent.dragStart(screen.getByRole('tab', { name: 'Goals' }), { dataTransfer });
    expect(dataTransfer.setData).toHaveBeenCalledWith('application/x-journal-section', '3');
    // The open card is Tasks, so it must not stand in for Goals.
    expect(dataTransfer.setDragImage).not.toHaveBeenCalled();
  });
});

test('double-clicking a title renames it, with undo', async () => {
  await renderJournal();
  fireEvent.doubleClick(screen.getByText('Notes'));
  const input = screen.getByRole('textbox', { name: 'Rename Notes' });
  fireEvent.change(input, { target: { value: 'Morning pages' } });
  await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });

  expect(window.journal.blocks.updateSettings).toHaveBeenCalledWith(1, { label: 'Morning pages' }, '2026-10-22', false);
  expect(screen.getByText('Morning pages')).toBeInTheDocument();
  const notice = screen.getByRole('status');
  expect(notice).toHaveTextContent('Renamed “Notes” to “Morning pages”.');

  await act(async () => { fireEvent.click(within(notice).getByRole('button', { name: 'Undo' })); });
  expect(window.journal.blocks.updateSettings).toHaveBeenLastCalledWith(1, { label: 'Notes' }, '2026-10-22', true);
  expect(screen.getByText('Notes')).toBeInTheDocument();
});

test('Escape cancels a rename and empty titles are ignored', async () => {
  await renderJournal();
  fireEvent.doubleClick(screen.getByText('Notes'));
  let input = screen.getByRole('textbox', { name: 'Rename Notes' });
  fireEvent.change(input, { target: { value: 'Something else' } });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByRole('textbox', { name: 'Rename Notes' })).not.toBeInTheDocument();

  fireEvent.doubleClick(screen.getByText('Notes'));
  input = screen.getByRole('textbox', { name: 'Rename Notes' });
  fireEvent.change(input, { target: { value: '   ' } });
  await act(async () => { fireEvent.blur(input); });
  expect(window.journal.blocks.updateSettings).not.toHaveBeenCalled();
});

test('tabs can be renamed with a double-click or F2', async () => {
  await renderJournal();
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Goals' }), { key: 'F2' });
  const input = screen.getByRole('textbox', { name: 'Rename Goals' });
  fireEvent.change(input, { target: { value: 'Long-term goals' } });
  await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
  expect(screen.getByRole('tab', { name: 'Long-term goals' })).toBeInTheDocument();
});

test('new sections default to never resetting', async () => {
  await renderJournal();
  fireEvent.click(screen.getByRole('button', { name: 'Add section' }));
  const panel = screen.getByRole('dialog', { name: 'Add a section' });
  expect(within(panel).getByRole('combobox', { name: 'Starts fresh' })).toHaveValue('never');
  expect(within(panel).getByRole('radio', { name: 'Center' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.change(within(panel).getByRole('textbox', { name: 'Title' }), { target: { value: 'Ideas' } });
  fireEvent.click(within(panel).getByRole('radio', { name: 'Left' }));
  await act(async () => { fireEvent.click(within(panel).getByRole('button', { name: 'Add section' })); });

  expect(window.journal.blocks.add).toHaveBeenCalledWith('Ideas', 'left', 'never');
  expect(screen.queryByRole('dialog', { name: 'Add a section' })).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Added “Ideas”');
});

test('the + on a section adds next to it', async () => {
  await renderJournal();
  fireEvent.click(screen.getByRole('button', { name: 'Add a section next to Tasks' }));
  const panel = screen.getByRole('dialog', { name: 'Add a section' });
  expect(within(panel).getByRole('radio', { name: 'Right' })).toHaveAttribute('aria-checked', 'true');
});

test('section settings open from the gear and close with Escape', async () => {
  await renderJournal();
  const gear = screen.getByRole('button', { name: 'Settings for Notes' });
  fireEvent.click(gear);
  expect(gear).toHaveAttribute('aria-expanded', 'true');
  const panel = screen.getByRole('dialog', { name: 'Notes settings' });
  expect(within(panel).getByRole('combobox', { name: 'Location' })).toHaveValue('center');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Notes settings' })).not.toBeInTheDocument();
});

test('removing a section is immediate and can be undone, restoring links', async () => {
  await renderJournal();
  fireEvent.click(screen.getByRole('button', { name: 'Settings for Notes' }));
  await act(async () => {
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Notes settings' })).getByRole('button', { name: 'Remove section' }));
  });
  expect(window.journal.blocks.remove).toHaveBeenCalledWith(1);
  expect(screen.queryByText('Notes')).not.toBeInTheDocument();
  const notice = screen.getByRole('status');
  expect(notice).toHaveTextContent('Removed “Notes”. Its entries are kept.');

  await act(async () => { fireEvent.click(within(notice).getByRole('button', { name: 'Undo' })); });
  expect(window.journal.blocks.restore).toHaveBeenCalledWith(1, 'center', 0, [4]);
});

test('changing when a section starts fresh can be undone', async () => {
  await renderJournal();
  fireEvent.click(screen.getByRole('button', { name: 'Settings for Notes' }));
  const panel = screen.getByRole('dialog', { name: 'Notes settings' });
  await act(async () => {
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Starts fresh' }), { target: { value: 'weekly' } });
  });
  expect(window.journal.blocks.updateSettings).toHaveBeenCalledWith(1, { resetFrequency: 'weekly' }, '2026-10-22', false);
  const notice = screen.getByRole('status');
  expect(notice).toHaveTextContent('“Notes” now starts fresh every week.');
  await act(async () => { fireEvent.click(within(notice).getByRole('button', { name: 'Undo' })); });
  expect(window.journal.blocks.updateSettings).toHaveBeenLastCalledWith(1, { resetFrequency: 'daily' }, '2026-10-22', true);
});

test('moving a section from settings can be undone', async () => {
  await renderJournal();
  fireEvent.click(screen.getByRole('button', { name: 'Settings for Notes' }));
  const panel = screen.getByRole('dialog', { name: 'Notes settings' });
  await act(async () => {
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Location' }), { target: { value: 'footer' } });
  });
  expect(window.journal.blocks.move).toHaveBeenCalledWith(1, 'footer', 0);
  const notice = screen.getByRole('status');
  await act(async () => { fireEvent.click(within(notice).getByRole('button', { name: 'Undo' })); });
  expect(window.journal.blocks.move).toHaveBeenLastCalledWith(1, 'center', 0);
});

test('undo notices disappear on their own', async () => {
  await renderJournal();
  fireEvent.doubleClick(screen.getByText('Notes'));
  const input = screen.getByRole('textbox', { name: 'Rename Notes' });
  fireEvent.change(input, { target: { value: 'Pages' } });
  await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
  expect(screen.getByRole('status')).toBeInTheDocument();
  await act(async () => { jest.advanceTimersByTime(8100); });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('failed changes report an error', async () => {
  await renderJournal();
  jest.mocked(window.journal.blocks.updateSettings).mockRejectedValueOnce(new Error('nope'));
  fireEvent.doubleClick(screen.getByText('Notes'));
  const input = screen.getByRole('textbox', { name: 'Rename Notes' });
  fireEvent.change(input, { target: { value: 'Pages' } });
  await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
  expect(screen.getByRole('alert')).toHaveTextContent('Could not save this section setting.');
  expect(screen.getByText('Notes')).toBeInTheDocument();
});

test('a title typed in section settings is kept when clicking away', async () => {
  await renderJournal();
  fireEvent.click(screen.getByRole('button', { name: 'Settings for Notes' }));
  const panel = screen.getByRole('dialog', { name: 'Notes settings' });
  fireEvent.change(within(panel).getByRole('textbox', { name: 'Title' }), { target: { value: 'Pages' } });
  await act(async () => { fireEvent.pointerDown(document.body); });
  expect(screen.queryByRole('dialog', { name: 'Notes settings' })).not.toBeInTheDocument();
  expect(window.journal.blocks.updateSettings).toHaveBeenCalledTimes(1);
  expect(window.journal.blocks.updateSettings).toHaveBeenCalledWith(1, { label: 'Pages' }, '2026-10-22', false);
});

test('Enter then blur in the settings title renames once, and Escape drops the edit', async () => {
  await renderJournal();
  fireEvent.click(screen.getByRole('button', { name: 'Settings for Notes' }));
  let title = within(screen.getByRole('dialog', { name: 'Notes settings' })).getByRole('textbox', { name: 'Title' });
  fireEvent.change(title, { target: { value: 'Pages' } });
  await act(async () => { fireEvent.keyDown(title, { key: 'Enter' }); });
  await act(async () => { fireEvent.blur(title); });
  expect(window.journal.blocks.updateSettings).toHaveBeenCalledTimes(1);

  title = within(screen.getByRole('dialog', { name: 'Pages settings' })).getByRole('textbox', { name: 'Title' });
  fireEvent.change(title, { target: { value: 'Discard me' } });
  await act(async () => { fireEvent.keyDown(title, { key: 'Escape' }); });
  expect(screen.queryByRole('dialog', { name: 'Pages settings' })).not.toBeInTheDocument();
  expect(window.journal.blocks.updateSettings).toHaveBeenCalledTimes(1);
});

test('F2 inside a section starts renaming it', async () => {
  await renderJournal();
  const card = document.querySelector('[data-section-card="1"] .block-field') as HTMLElement;
  fireEvent.keyDown(card, { key: 'F2' });
  expect(screen.getByRole('textbox', { name: 'Rename Notes' })).toHaveFocus();
});

test('a toast that was hovered before Undo does not stop later toasts from closing', async () => {
  await renderJournal();
  const rename = async (from: string, to: string) => {
    fireEvent.doubleClick(screen.getByText(from));
    const input = screen.getByRole('textbox', { name: `Rename ${from}` });
    fireEvent.change(input, { target: { value: to } });
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
  };
  await rename('Notes', 'Pages');
  const notice = screen.getByRole('status');
  fireEvent.pointerEnter(notice);
  await act(async () => { fireEvent.click(within(notice).getByRole('button', { name: 'Undo' })); });
  await rename('Notes', 'Pages again');
  await act(async () => { jest.advanceTimersByTime(8100); });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('a section that others show cannot be linked to another section', async () => {
  await renderJournal();
  fireEvent.click(screen.getByRole('button', { name: 'Settings for Notes' }));
  const panel = screen.getByRole('dialog', { name: 'Notes settings' });
  expect(within(panel).getByRole('combobox', { name: 'Shows' })).toBeDisabled();
});

test('Settings brings back a removed section with its saved entries', async () => {
  const removed = block({ id: 7, label: 'Reading log', placement: 'left', position: 1 });
  jest.mocked(window.journal.blocks.listRemoved)
    .mockResolvedValue([{ id: 7, label: 'Reading log', placement: 'left', entryCount: 12 }]);
  jest.mocked(window.journal.blocks.restore).mockResolvedValue([...blocks, removed]);
  await renderJournal();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  const restore = await screen.findByRole('button', { name: 'Restore Reading log' });
  expect(screen.getByRole('dialog', { name: 'Settings' })).toHaveTextContent('Left sidebar · 12 saved entries');
  await act(async () => { fireEvent.click(restore); });
  expect(window.journal.blocks.restore).toHaveBeenCalledWith(7, 'left', 1, []);
  expect(screen.queryByRole('button', { name: 'Restore Reading log' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Settings for Reading log' })).toBeInTheDocument();
});
