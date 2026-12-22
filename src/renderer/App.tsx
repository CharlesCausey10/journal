import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type {
  ComponentType,
  CSSProperties,
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent,
  ReactNode,
  RefObject,
} from 'react';
import { MemoryRouter as Router, Routes, Route } from 'react-router-dom';
import '@fontsource/handlee/latin-400.css';
import type {
  Block,
  BlockPlacement,
  ColorScheme,
  Entry,
  FontFamily,
  LayoutSettings,
  RemovedBlock,
  ResetFrequency,
} from '../shared/journal';
import { quoteForDate } from './dailyQuotes';
import type { DailyQuote } from './dailyQuotes';
import './App.css';
import {
  CENTER_MIN_HEIGHT_PX,
  CENTER_MIN_WIDTH_PX,
  PANEL_GAP_PX,
  defaultPanelSizes,
  fitPanelPair,
  layoutSizeLimits,
} from '../shared/layout';

const loadMarkdownEditor = () => import('./MarkdownEditor.js');
const MarkdownEditor = lazy(() =>
  loadMarkdownEditor().then((module) => ({
    default: module.default as unknown as ComponentType<
      import('./MarkdownEditor.js').MarkdownEditorProps
    >,
  })),
);

const tabPlacements = ['header', 'left', 'right', 'footer'] as const;
type TabPlacement = (typeof tabPlacements)[number];
type SettingsTab = 'appearance';
type CenterOrientation = LayoutSettings['centerOrientation'];

// Order used wherever every region is listed (menus, the drop map).
const placementOrder: BlockPlacement[] = ['header', 'left', 'center', 'right', 'footer'];

const fontOptions: { value: FontFamily; label: string }[] = [
  { value: 'handlee', label: 'Handlee' },
  { value: 'arial', label: 'Arial' },
  { value: 'georgia', label: 'Georgia' },
  { value: 'trebuchet', label: 'Trebuchet MS' },
  { value: 'verdana', label: 'Verdana' },
  { value: 'courier', label: 'Courier New' },
];

const colorSchemeOptions: { value: ColorScheme; label: string }[] = [
  { value: 'paper', label: 'Soft paper' },
  { value: 'stone', label: 'Cool stone' },
  { value: 'sage', label: 'Quiet sage' },
  { value: 'lavender', label: 'Pale lavender' },
  { value: 'midnight', label: 'Midnight blue' },
  { value: 'charcoal', label: 'Moss charcoal' },
];

const fontStacks: Record<FontFamily, string> = {
  handlee: "'Handlee', cursive",
  arial: 'Arial, sans-serif',
  georgia: 'Georgia, serif',
  trebuchet: "'Trebuchet MS', sans-serif",
  verdana: 'Verdana, sans-serif',
  courier: "'Courier New', monospace",
};

const sectionTitles: Record<BlockPlacement, string> = {
  center: 'Center',
  header: 'Top',
  footer: 'Bottom',
  left: 'Left sidebar',
  right: 'Right sidebar',
};

const resetOptions: { value: ResetFrequency; label: string; summary: string }[] = [
  { value: 'never', label: 'Never — keep the text', summary: 'now keeps its text from day to day' },
  { value: 'daily', label: 'Every day', summary: 'now starts fresh every day' },
  { value: 'weekly', label: 'Every week', summary: 'now starts fresh every week' },
  { value: 'monthly', label: 'Every month', summary: 'now starts fresh every month' },
  { value: 'yearly', label: 'Every year', summary: 'now starts fresh every year' },
];

const orientationLabels: Record<CenterOrientation, string> = {
  vertical: 'rows',
  horizontal: 'columns',
  grid: 'a grid',
};

const UNDO_TIMEOUT_MS = 8000;
const LAYOUT_TIP_KEY = 'journal-inline-layout-tip-seen';

// "journal-flush" asks every editor to save now. Listeners add their save
// promises to the event's detail (when there is one) so callers can wait.
type FlushEvent = Event & { detail?: Promise<unknown>[] };
function trackFlush(event: Event, saving: Promise<unknown> | undefined) {
  const { detail } = event as FlushEvent;
  if (saving && Array.isArray(detail)) detail.push(saving);
}
async function flushAndWait() {
  const pending: Promise<unknown>[] = [];
  window.dispatchEvent(new CustomEvent('journal-flush', { detail: pending }));
  await Promise.allSettled(pending);
}

function today() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function GearIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M8.2 2.5h3.6l.45 1.8a6 6 0 0 1 1.25.72l1.78-.55 1.8 3.12-1.34 1.25a6 6 0 0 1 0 1.44l1.34 1.25-1.8 3.12-1.78-.55a6 6 0 0 1-1.25.72l-.45 1.8H8.2l-.45-1.8a6 6 0 0 1-1.25-.72l-1.78.55-1.8-3.12 1.34-1.25a6 6 0 0 1 0-1.44L2.92 7.6l1.8-3.12 1.78.55a6 6 0 0 1 1.25-.72L8.2 2.5Z" />
      <circle cx="10" cy="9.55" r="2.25" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 4.5v11M4.5 10h11" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="m5.5 8 4.5 4.5L14.5 8" />
    </svg>
  );
}

function GripIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="grip-icon">
      {[5.5, 10, 14.5].map((y) => (
        <g key={y}>
          <circle cx="7.5" cy={y} r="1.3" />
          <circle cx="12.5" cy={y} r="1.3" />
        </g>
      ))}
    </svg>
  );
}

interface BlockEditorProps {
  block: Block;
  entry?: Entry;
  entryDate: string;
  readOnly: boolean;
  moveCheckedToBottom: boolean;
  onSaved: (entry: Entry, requestedDate: string) => void;
  autoFocusOnStartup?: boolean;
  placeholder?: string;
  heading?: ReactNode;
}

function BlockEditor({
  block,
  entry,
  entryDate,
  readOnly,
  moveCheckedToBottom,
  onSaved,
  autoFocusOnStartup = false,
  placeholder,
  heading,
}: BlockEditorProps) {
  const [content, setContent] = useState(
    entry?.content ?? (block.previousEntryBlockId === null ? block.templateContent : ''),
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const entryId = useRef(entry?.id);
  const skipInitialSave = useRef(true);
  const mounted = useRef(true);
  const pendingContent = useRef<string | null>(null);
  const saveTimer = useRef<number | null>(null);

  const saveContent = useCallback((contentToSave: string): Promise<unknown> | undefined => {
    if (
      !entryId.current &&
      !contentToSave.trim() &&
      !block.templateContent.trim()
    ) return undefined;

    if (mounted.current) {
      setSaving(true);
      setSaveError(false);
    }
    entryId.current ??= crypto.randomUUID();
    return window.journal.entries
      .save({
        ...(entryId.current ? { id: entryId.current } : {}),
        blockId: block.id,
        entryDate,
        content: contentToSave,
      })
      .then((savedEntry) => {
        entryId.current = savedEntry.id;
        onSaved(savedEntry, entryDate);
        return savedEntry;
      })
      .catch(() => {
        if (mounted.current) setSaveError(true);
      })
      .finally(() => {
        if (mounted.current) setSaving(false);
      });
  }, [block.id, block.templateContent, entryDate, onSaved]);
  const saveContentRef = useRef(saveContent);
  useEffect(() => {
    saveContentRef.current = saveContent;
  }, [saveContent]);

  // Save only when the text itself changes. A new starting text arriving from
  // section settings must not save the old one as today's entry.
  const templateRef = useRef(block.templateContent);
  useEffect(() => {
    templateRef.current = block.templateContent;
  }, [block.templateContent]);

  useEffect(() => {
    if (readOnly) return undefined;
    if (skipInitialSave.current) {
      skipInitialSave.current = false;
      return undefined;
    }
    if (!entryId.current && !content.trim() && !templateRef.current.trim()) {
      pendingContent.current = null;
      return undefined;
    }

    pendingContent.current = content;
    const timeout = window.setTimeout(() => {
      saveTimer.current = null;
      pendingContent.current = null;
      saveContentRef.current(content);
    }, 600);
    saveTimer.current = timeout;

    return () => {
      window.clearTimeout(timeout);
      if (saveTimer.current === timeout) saveTimer.current = null;
    };
  }, [content, readOnly]);

  useEffect(() => {
    const flush = (event?: Event) => {
      if (pendingContent.current === null) return;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
      const value = pendingContent.current;
      pendingContent.current = null;
      const pendingSave = saveContentRef.current(value);
      if (event) trackFlush(event, pendingSave);
    };
    mounted.current = true;
    window.addEventListener('journal-flush', flush);
    return () => {
      mounted.current = false;
      window.removeEventListener('journal-flush', flush);
      flush();
    };
  }, []);

  return (
    <div className={`block-field placement-${block.placement}`} data-editor-block={block.id}>
      {heading && (
        <div className="block-label section-heading">
          {heading}
          <span className="save-status" aria-live="polite">
            {saveError ? 'Could not save' : saving ? 'Saving…' : ''}
          </span>
        </div>
      )}
      <MarkdownEditor
        autoFocusOnStartup={autoFocusOnStartup}
        value={content}
        label={block.label}
        fontSizePx={block.fontSizePx}
        readOnly={readOnly}
        moveCheckedToBottom={moveCheckedToBottom}
        placeholder={placeholder}
        onChange={readOnly ? undefined : setContent}
      />
    </div>
  );
}

function PastNote({
  block,
  content,
  heading,
}: {
  block: Block;
  content: string;
  heading?: ReactNode;
}) {
  return (
    <article className={`past-note placement-${block.placement}`}>
      {heading && <div className="block-label section-heading">{heading}</div>}
      <div className="past-note-content" style={{ fontSize: `${block.fontSizePx}px` }}>
        <MarkdownEditor
          value={content}
          label={block.label}
          fontSizePx={block.fontSizePx}
          readOnly
        />
      </div>
    </article>
  );
}

// A section's title. Double-click (or F2 on a tab, or "Rename" in settings)
// swaps it for a text box; Enter or clicking away saves, Escape cancels.
function InlineTitle({
  label,
  editing,
  onStartEditing,
  onFinish,
}: {
  label: string;
  editing: boolean;
  onStartEditing: () => void;
  onFinish: (label: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useLayoutEffect(() => {
    if (!editing) return;
    finished.current = false;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  const finish = (value: string | null) => {
    if (finished.current) return;
    finished.current = true;
    const clean = value?.trim();
    onFinish(clean && clean !== label ? clean : null);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        className="section-title-input"
        aria-label={`Rename ${label}`}
        defaultValue={label}
        maxLength={40}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            finish(event.currentTarget.value);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            finish(null);
          }
        }}
        onBlur={(event) => finish(event.currentTarget.value)}
      />
    );
  }

  return (
    <span
      className="section-title"
      title="Double-click to rename"
      onDoubleClick={onStartEditing}
    >
      {label}
    </span>
  );
}

// Controls that appear when the pointer is over a section (or when one of
// them has keyboard focus), so the journal stays uncluttered while writing.
function SectionTools({
  block,
  settingsOpen,
  addOpen,
  onOpenSettings,
  onAddHere,
  onDragStart,
  onDragEnd,
}: {
  block: Block;
  settingsOpen: boolean;
  addOpen: boolean;
  onOpenSettings: (focus?: SettingsFocus) => void;
  onAddHere: () => void;
  onDragStart: (event: ReactDragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
}) {
  return (
    <div className={`section-tools${settingsOpen || addOpen ? ' is-active' : ''}`}>
      <button
        type="button"
        className="section-tool section-drag-handle"
        draggable
        aria-label={`Move ${block.label}`}
        title="Drag to move this section (or click for move options)"
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onClick={() => onOpenSettings('location')}
      >
        <GripIcon />
      </button>
      <button
        type="button"
        className="section-tool"
        aria-label={`Add a section next to ${block.label}`}
        title="Add a section here"
        aria-expanded={addOpen}
        aria-haspopup="dialog"
        data-add-anchor={block.id}
        onClick={onAddHere}
      >
        <PlusIcon />
      </button>
      <button
        type="button"
        className="section-tool"
        aria-label={`Settings for ${block.label}`}
        title={`Settings for ${block.label}`}
        aria-expanded={settingsOpen}
        aria-haspopup="dialog"
        data-settings-anchor={block.id}
        onClick={() => onOpenSettings()}
      >
        <GearIcon />
      </button>
    </div>
  );
}

// Keeps a floating panel next to the control that opened it, and closes it on
// Escape or a click elsewhere. Nothing behind it is blocked or blurred.
function useFloatingPanel(
  panelRef: RefObject<HTMLElement | null>,
  anchorSelector: string,
  onClose: (returnFocus: boolean) => void,
) {
  const onCloseRef = useRef(onClose);
  const positionRef = useRef<() => void>(() => {});
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // The anchor can move (for example after the section is moved), so follow it
  // after every render as well as on resize and scroll.
  useLayoutEffect(() => {
    positionRef.current();
  });

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return undefined;
    const edge = 8;

    const position = () => {
      const anchor = document.querySelector(anchorSelector);
      const panelRect = panel.getBoundingClientRect();
      let left: number;
      let top: number;
      if (anchor) {
        const anchorRect = anchor.getBoundingClientRect();
        left = anchorRect.right - panelRect.width;
        const below = anchorRect.bottom + 6;
        top = below + panelRect.height > window.innerHeight - edge
          ? anchorRect.top - panelRect.height - 6
          : below;
      } else {
        left = (window.innerWidth - panelRect.width) / 2;
        top = (window.innerHeight - panelRect.height) / 2;
      }
      left = Math.max(edge, Math.min(left, window.innerWidth - panelRect.width - edge));
      top = Math.max(edge, Math.min(top, window.innerHeight - panelRect.height - edge));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      panel.style.visibility = 'visible';
    };

    const onPointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      const anchor = document.querySelector(anchorSelector);
      if (panel.contains(target) || anchor?.contains(target)) return;
      onCloseRef.current(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onCloseRef.current(true);
    };

    positionRef.current = position;
    position();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(panel);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      positionRef.current = () => {};
    };
  }, [anchorSelector, panelRef]);
}

// Below this width the tab row keeps only the gear next to the tabs. Moving is
// still possible by dragging a tab or from the gear, and adding from the toolbar.
const COMPACT_TAB_ROW_PX = 360;
// Matches the min-width of .region-tab.
const TAB_MIN_WIDTH_PX = 72;

// The tabs of a region with several sections. Tabs and tools each get their own
// space, so they never overlap. Tabs shorten first; once they can't get any
// narrower the row scrolls and a button lists every section by its full name.
function RegionTabs({
  regionName,
  blocks,
  activeId,
  renamingId,
  titleFor,
  tools,
  onSelect,
  onRename,
  onDragStart,
  onDragEnd,
}: {
  regionName: string;
  blocks: Block[];
  activeId: number;
  renamingId: number | null;
  titleFor: (block: Block) => ReactNode;
  tools: ReactNode;
  onSelect: (block: Block) => void;
  onRename: (block: Block) => void;
  onDragStart: (block: Block, event: ReactDragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const [rowWidth, setRowWidth] = useState(0);
  const [overflowing, setOverflowing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const compact = rowWidth > 0 && rowWidth < COMPACT_TAB_ROW_PX;

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    const measure = () => setRowWidth(row.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  // Work from the narrowest the tabs can get and the room without the list
  // button, so that showing the button can't change the answer.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || !toolsRef.current) return;
    const gap = parseFloat(getComputedStyle(rowRef.current!).columnGap) || 0;
    const available = rowRef.current!.clientWidth - toolsRef.current.offsetWidth - gap;
    const listGap = parseFloat(getComputedStyle(list).columnGap) || 0;
    const needed = blocks.length * (TAB_MIN_WIDTH_PX + listGap) - listGap;
    const next = rowRef.current!.clientWidth > 0 && needed > available;
    setOverflowing(next);
    if (!next) setMenuOpen(false);
  }, [blocks.length, rowWidth, compact]);

  // Keep the selected tab in view when it, or the room for it, changes.
  useLayoutEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector('[aria-selected="true"], .region-tab-renaming');
    if (!list || !tab) return;
    const listRect = list.getBoundingClientRect();
    const tabRect = tab.getBoundingClientRect();
    if (tabRect.left < listRect.left) list.scrollLeft -= listRect.left - tabRect.left;
    else if (tabRect.right > listRect.right) list.scrollLeft += tabRect.right - listRect.right;
  }, [activeId, renamingId, rowWidth, overflowing]);

  return (
    <>
      <div ref={rowRef} className={`region-tabs section-heading${compact ? ' is-compact' : ''}${overflowing ? ' is-overflowing' : ''}`}>
        <div ref={listRef} className="region-tab-list" role="tablist" aria-label={`${regionName} sections`}>
          {blocks.map((block) => (
            renamingId === block.id ? (
              <span key={block.id} className="region-tab region-tab-renaming">
                {titleFor(block)}
              </span>
            ) : (
              <button
                key={block.id}
                className="region-tab"
                type="button"
                role="tab"
                aria-selected={activeId === block.id}
                title={`${block.label}\nDouble-click to rename, drag to move`}
                draggable
                onDragStart={(event) => onDragStart(block, event)}
                onDragEnd={onDragEnd}
                onClick={() => onSelect(block)}
                onDoubleClick={() => onRename(block)}
                onKeyDown={(event) => {
                  if (event.key === 'F2') {
                    event.preventDefault();
                    event.stopPropagation();
                    onRename(block);
                  }
                }}
              >
                {block.label}
              </button>
            )
          ))}
        </div>
        {overflowing && (
          <button
            type="button"
            className="section-tool region-tabs-more"
            aria-label={`All ${regionName.toLowerCase()} sections`}
            title="Show all sections here"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            data-tabs-menu-anchor={menuId}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <ChevronDownIcon />
          </button>
        )}
        <div ref={toolsRef} className="region-tabs-tools">{tools}</div>
      </div>
      {overflowing && menuOpen && (
        <TabsMenu
          label={`All ${regionName.toLowerCase()} sections`}
          blocks={blocks}
          activeId={activeId}
          anchorSelector={`[data-tabs-menu-anchor="${menuId}"]`}
          onSelect={onSelect}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </>
  );
}

function TabsMenu({
  label,
  blocks,
  activeId,
  anchorSelector,
  onSelect,
  onClose,
}: {
  label: string;
  blocks: Block[];
  activeId: number;
  anchorSelector: string;
  onSelect: (block: Block) => void;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const close = (returnFocus: boolean) => {
    if (returnFocus) (document.querySelector(anchorSelector) as HTMLElement | null)?.focus();
    onClose();
  };
  useFloatingPanel(menuRef, anchorSelector, close);

  useLayoutEffect(() => {
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, []);

  const moveFocus = (event: ReactKeyboardEvent) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const current = items.indexOf(document.activeElement as HTMLElement);
    const targets: Record<string, number> = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    };
    if (event.key === 'Tab') close(true);
    else if (event.key in targets) {
      event.preventDefault();
      items[targets[event.key]]?.focus();
    }
  };

  return (
    <div
      ref={menuRef}
      className="floating-panel tabs-menu"
      role="menu"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={moveFocus}
    >
      {blocks.map((block) => (
        <button
          key={block.id}
          type="button"
          role="menuitemradio"
          tabIndex={-1}
          aria-checked={block.id === activeId}
          onClick={() => {
            onSelect(block);
            close(true);
          }}
        >
          {block.label}
        </button>
      ))}
    </div>
  );
}

function TemplateEditor({
  block,
  moveCheckedToBottom,
  onSave,
}: {
  block: Block;
  moveCheckedToBottom: boolean;
  onSave: (content: string) => void;
}) {
  const [content, setContent] = useState(block.templateContent);
  const timer = useRef<number | null>(null);
  const contentRef = useRef(content);
  const saveRef = useRef(onSave);
  useEffect(() => {
    contentRef.current = content;
    saveRef.current = onSave;
  }, [content, onSave]);
  useEffect(() => {
    const flush = () => {
      if (timer.current === null) return;
      window.clearTimeout(timer.current);
      timer.current = null;
      saveRef.current(contentRef.current);
    };
    window.addEventListener('journal-flush', flush);
    return () => {
      window.removeEventListener('journal-flush', flush);
      flush();
    };
  }, []);
  const changeContent = (value: string) => {
    // The editor reports its first render too; only real edits are saved.
    if (value === contentRef.current) return;
    contentRef.current = value;
    setContent(value);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      saveRef.current(value);
    }, 500);
  };
  return (
    <div className="template-editor">
      <MarkdownEditor
        value={content}
        label={`${block.label} starting text`}
        fontSizePx={Math.min(block.fontSizePx, 18)}
        readOnly={false}
        moveCheckedToBottom={moveCheckedToBottom}
        placeholder="Nothing yet"
        onChange={changeContent}
      />
    </div>
  );
}

type SettingsFocus = 'title' | 'location';

interface SectionSettingsProps {
  block: Block;
  blocks: Block[];
  centerCount: number;
  centerOrientation: CenterOrientation;
  moveCheckedToBottom: boolean;
  focus?: SettingsFocus;
  onClose: (returnFocus: boolean) => void;
  onRename: (label: string) => void;
  onMove: (placement: BlockPlacement) => void;
  onChangeReset: (frequency: ResetFrequency) => void;
  onChangeLink: (sourceId: number | null) => void;
  onChangeFontSize: (size: number) => void;
  onChangeTemplate: (content: string) => void;
  onChangeOrientation: (orientation: CenterOrientation) => void;
  onRemove: () => void;
}

function SectionSettings({
  block,
  blocks,
  centerCount,
  centerOrientation,
  moveCheckedToBottom,
  focus,
  onClose,
  onRename,
  onMove,
  onChangeReset,
  onChangeLink,
  onChangeFontSize,
  onChangeTemplate,
  onChangeOrientation,
  onRemove,
}: SectionSettingsProps) {
  const panelRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLSelectElement>(null);
  const [fontSize, setFontSize] = useState(block.fontSizePx);
  const fontTimer = useRef<number | null>(null);
  useFloatingPanel(panelRef, `[data-settings-anchor="${block.id}"]`, onClose);

  // The last title sent, so Enter followed by a blur renames only once.
  const committedTitle = useRef(block.label);
  // What is in the Title field now. Refs to elements are gone by the time the
  // panel's unmount cleanup runs, so the text is tracked here.
  const draftTitle = useRef<string | null>(null);
  const pendingFontSize = useRef<number | null>(null);
  const latest = useRef({ onRename, onChangeFontSize });
  useEffect(() => {
    latest.current = { onRename, onChangeFontSize };
  }, [onRename, onChangeFontSize]);

  useEffect(() => {
    (focus === 'location' ? locationRef.current : titleRef.current)?.focus();
  }, [focus]);

  // Follow renames made elsewhere (inline, or undo) unless the field is in use.
  useEffect(() => {
    committedTitle.current = block.label;
    const input = titleRef.current;
    if (input && document.activeElement !== input) {
      input.value = block.label;
      draftTitle.current = null;
    }
  }, [block.label]);

  const commitTitle = (value: string) => {
    const clean = value.trim();
    if (!clean) {
      if (titleRef.current) titleRef.current.value = committedTitle.current;
      return;
    }
    if (clean === committedTitle.current) return;
    committedTitle.current = clean;
    latest.current.onRename(clean);
  };
  const commitTitleRef = useRef(commitTitle);
  useEffect(() => {
    commitTitleRef.current = commitTitle;
  });

  // Closing the panel (Escape aside, which is handled the same way) must not
  // lose a title being typed or the last slider position.
  useEffect(() => () => {
    if (fontTimer.current !== null) window.clearTimeout(fontTimer.current);
    if (pendingFontSize.current !== null) latest.current.onChangeFontSize(pendingFontSize.current);
    if (draftTitle.current !== null) commitTitleRef.current(draftTitle.current);
  }, []);

  // A section that others show entries from can't itself show another one,
  // and only sections that aren't linked can be shown.
  const isSource = blocks.some((other) => other.previousEntryBlockId === block.id);
  const sources = blocks.filter(
    (source) => source.id !== block.id && source.previousEntryBlockId === null,
  );
  const linkedSource = blocks.find((source) => source.id === block.previousEntryBlockId);
  const resetHelp = block.resetFrequency === 'never'
    ? 'Shown whenever this section is empty.'
    : `Fills the section at the start of each new ${{ daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[block.resetFrequency]}.`;

  return (
    <section
      ref={panelRef}
      className="floating-panel section-settings"
      role="dialog"
      aria-label={`${block.label} settings`}
    >
      <div className="floating-panel-heading">
        <h2>Section settings</h2>
        <button type="button" className="floating-close" aria-label="Close section settings" onClick={() => onClose(true)}>×</button>
      </div>
      <div className="floating-panel-body">
        <label>
          Title
          <input
            ref={titleRef}
            defaultValue={block.label}
            maxLength={40}
            onChange={(event) => { draftTitle.current = event.target.value; }}
            onBlur={(event) => commitTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitTitle(event.currentTarget.value);
              } else if (event.key === 'Escape') {
                // Escape still closes the panel, but drops the unsaved title.
                event.currentTarget.value = committedTitle.current;
                draftTitle.current = null;
              }
            }}
          />
        </label>
        <label>
          Location
          <select
            ref={locationRef}
            value={block.placement}
            onChange={(event) => onMove(event.target.value as BlockPlacement)}
          >
            {placementOrder.map((placement) => (
              <option key={placement} value={placement}>{sectionTitles[placement]}</option>
            ))}
          </select>
        </label>
        {block.placement === 'center' && centerCount > 1 && (
          <div className="setting-group">
            <span className="setting-label">Center sections</span>
            <div className="segmented" role="group" aria-label="Center arrangement">
              <button type="button" aria-pressed={centerOrientation === 'vertical'} onClick={() => onChangeOrientation('vertical')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 12h16M4 19h16" /></svg>Rows</button>
              <button type="button" aria-pressed={centerOrientation === 'horizontal'} onClick={() => onChangeOrientation('horizontal')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4v16M12 4v16M19 4v16" /></svg>Columns</button>
              <button type="button" aria-pressed={centerOrientation === 'grid'} onClick={() => onChangeOrientation('grid')}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" /><rect x="13" y="4" width="7" height="7" /><rect x="4" y="13" width="7" height="7" /><rect x="13" y="13" width="7" height="7" /></svg>Grid</button>
            </div>
          </div>
        )}
        <label>
          Shows
          <select
            value={block.previousEntryBlockId ?? ''}
            disabled={isSource && block.previousEntryBlockId === null}
            onChange={(event) => onChangeLink(event.target.value ? Number(event.target.value) : null)}
          >
            <option value="">Its own text (editable)</option>
            {sources.map((source) => (
              <option key={source.id} value={source.id}>
                Previous entry from “{source.label}”
              </option>
            ))}
          </select>
        </label>
        {isSource && block.previousEntryBlockId === null && (
          <p className="setting-help">
            Other sections show this one’s entries, so it keeps its own text.
          </p>
        )}
        {block.previousEntryBlockId === null ? (
          <>
            <label>
              Starts fresh
              <select
                value={block.resetFrequency}
                onChange={(event) => onChangeReset(event.target.value as ResetFrequency)}
              >
                {resetOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <details className="template-details">
              <summary>Starting text</summary>
              <p className="setting-help">{resetHelp}</p>
              <TemplateEditor
                key={block.id}
                block={block}
                moveCheckedToBottom={moveCheckedToBottom}
                onSave={onChangeTemplate}
              />
            </details>
          </>
        ) : (
          <p className="setting-help">
            Read-only. Shows the most recent entry from “{linkedSource?.label ?? 'another section'}” before the day you’re viewing.
          </p>
        )}
        <label>
          Text size: {fontSize}px
          <input
            type="range"
            min="12"
            max="36"
            value={fontSize}
            onChange={(event) => {
              const size = Number(event.target.value);
              setFontSize(size);
              if (fontTimer.current !== null) window.clearTimeout(fontTimer.current);
              pendingFontSize.current = size;
              fontTimer.current = window.setTimeout(() => {
                fontTimer.current = null;
                pendingFontSize.current = null;
                onChangeFontSize(size);
              }, 150);
            }}
          />
        </label>
        <div className="section-settings-footer">
          <button type="button" className="remove-section-button" onClick={onRemove}>Remove section</button>
          <span className="setting-help">Saved entries are kept. Bring it back any time from Settings.</span>
        </div>
      </div>
    </section>
  );
}

function PlacementPicker({
  value,
  onChange,
}: {
  value: BlockPlacement;
  onChange: (placement: BlockPlacement) => void;
}) {
  return (
    <div className="placement-picker" role="radiogroup" aria-label="Location">
      {placementOrder.map((placement) => (
        <button
          key={placement}
          type="button"
          role="radio"
          aria-checked={value === placement}
          className={`placement-option placement-option-${placement}`}
          onClick={() => onChange(placement)}
        >
          {sectionTitles[placement].replace(' sidebar', '')}
        </button>
      ))}
    </div>
  );
}

function AddSectionPanel({
  anchorSelector,
  initialPlacement,
  onAdd,
  onClose,
}: {
  anchorSelector: string;
  initialPlacement: BlockPlacement;
  onAdd: (label: string, placement: BlockPlacement, resetFrequency: ResetFrequency) => Promise<boolean>;
  onClose: (returnFocus: boolean) => void;
}) {
  const panelRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState('');
  const [placement, setPlacement] = useState(initialPlacement);
  const [resetFrequency, setResetFrequency] = useState<ResetFrequency>('never');
  const [busy, setBusy] = useState(false);
  useFloatingPanel(panelRef, anchorSelector, onClose);

  // The panel is hidden until useFloatingPanel positions it, and hidden inputs
  // can't take focus, so autoFocus would be too early.
  useLayoutEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <form
      ref={panelRef}
      className="floating-panel add-section-panel"
      role="dialog"
      aria-label="Add a section"
      onSubmit={(event) => {
        event.preventDefault();
        const clean = label.trim();
        if (!clean || busy) return;
        setBusy(true);
        void onAdd(clean, placement, resetFrequency).finally(() => setBusy(false));
      }}
    >
      <div className="floating-panel-heading">
        <h2>Add a section</h2>
        <button type="button" className="floating-close" aria-label="Close add section" onClick={() => onClose(true)}>×</button>
      </div>
      <div className="floating-panel-body">
        <label>
          Title
          <input ref={titleRef} value={label} onChange={(event) => setLabel(event.target.value)} maxLength={40} placeholder="e.g. Ideas" required />
        </label>
        <div className="setting-group">
          <span className="setting-label">Location</span>
          <PlacementPicker value={placement} onChange={setPlacement} />
        </div>
        <label>
          Starts fresh
          <select value={resetFrequency} onChange={(event) => setResetFrequency(event.target.value as ResetFrequency)}>
            {resetOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <div className="floating-panel-actions">
          <button type="button" onClick={() => onClose(true)}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy || !label.trim()}>Add section</button>
        </div>
      </div>
    </form>
  );
}

// Shown over the journal while a section is being dragged: every region,
// including empty ones, becomes a target, and existing sections are listed so
// a drop can land before a specific one.
function DropMap({
  blocks,
  draggingId,
  onDrop,
  onCancel,
}: {
  blocks: Block[];
  draggingId: number;
  onDrop: (placement: BlockPlacement, position: number) => void;
  onCancel: () => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const readId = (event: ReactDragEvent) =>
    event.dataTransfer.types.includes('application/x-journal-section');

  return (
    <div className="drop-map" aria-hidden="true">
      {placementOrder.map((placement) => {
        const group = blocks
          .filter((block) => block.placement === placement)
          .sort((a, b) => a.position - b.position);
        const others = group.filter((block) => block.id !== draggingId);
        return (
          <div
            key={placement}
            className={`drop-zone drop-zone-${placement}${hover === placement ? ' is-over' : ''}`}
            onDragOver={(event) => {
              if (!readId(event)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setHover(placement);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) setHover(null);
            }}
            onDrop={(event) => {
              event.preventDefault();
              onDrop(placement, others.length);
            }}
          >
            <span className="drop-zone-title">{sectionTitles[placement]}</span>
            <div className="drop-zone-sections">
              {group.map((block) => {
                const position = others.findIndex((other) => other.id === block.id);
                const key = `${placement}:${block.id}`;
                return (
                  <div
                    key={block.id}
                    className={`drop-chip${block.id === draggingId ? ' is-dragging' : ''}${hover === key ? ' is-over' : ''}`}
                    onDragOver={(event) => {
                      if (!readId(event)) return;
                      event.preventDefault();
                      event.stopPropagation();
                      // Letting go over the section's own chip leaves it where it is.
                      event.dataTransfer.dropEffect = block.id === draggingId ? 'none' : 'move';
                      setHover(block.id === draggingId ? null : key);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (block.id === draggingId) onCancel();
                      else onDrop(placement, position);
                    }}
                  >
                    {block.label}
                  </div>
                );
              })}
              {group.length === 0 && <span className="drop-zone-empty">Drop here</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface ResizeHandleProps {
  axis: 'x' | 'y';
  className: string;
  onResize: (delta: number, handle: HTMLButtonElement) => void;
}

function ResizeHandle({ axis, className, onResize }: ResizeHandleProps) {
  const lastCoordinate = useRef<number | null>(null);
  const coordinate = (event: PointerEvent<HTMLButtonElement>) =>
    axis === 'x' ? event.clientX : event.clientY;

  return (
    <button
      type="button"
      className={`resize-handle ${className}`}
      aria-label="Resize panel"
      onPointerDown={(event) => {
        lastCoordinate.current = coordinate(event);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (lastCoordinate.current === null) return;
        const current = coordinate(event);
        onResize(current - lastCoordinate.current, event.currentTarget);
        lastCoordinate.current = current;
      }}
      onPointerUp={() => {
        lastCoordinate.current = null;
      }}
      onPointerCancel={() => {
        lastCoordinate.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          event.preventDefault();
          onResize(-8, event.currentTarget);
        }
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          event.preventDefault();
          onResize(8, event.currentTarget);
        }
      }}
    />
  );
}

interface Notice {
  id: number;
  message: string;
  kind: 'undo' | 'tip' | 'error';
  undo?: () => Promise<unknown>;
}

function Home() {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [entriesByBlock, setEntriesByBlock] = useState<Map<number, Entry>>(
    () => new Map(),
  );
  const [entriesRevision, setEntriesRevision] = useState(0);
  const [blockRevisions, setBlockRevisions] = useState<Record<number, number>>({});
  const entriesRef = useRef(entriesByBlock);
  useEffect(() => {
    entriesRef.current = entriesByBlock;
  }, [entriesByBlock]);
  const [settings, setSettings] = useState<LayoutSettings>({
    centerOrientation: 'vertical',
    ...defaultPanelSizes,
    centerSizes: {},
    fontFamily: 'handlee',
    colorScheme: 'paper',
    moveCheckedToBottom: false,
  });
  const [activeBlocks, setActiveBlocks] = useState<
    Record<TabPlacement, number | null>
  >({ header: null, left: null, right: null, footer: null });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [activeDialog, setActiveDialog] = useState<SettingsTab | null>(null);
  const [removedBlocks, setRemovedBlocks] = useState<RemovedBlock[]>([]);
  const [settingsFor, setSettingsFor] = useState<{ blockId: number; focus?: SettingsFocus } | null>(null);
  const [addPanel, setAddPanel] = useState<{ anchor: string; placement: BlockPlacement } | null>(null);
  const [renamingBlockId, setRenamingBlockId] = useState<number | null>(null);
  const [draggingBlockId, setDraggingBlockId] = useState<number | null>(null);
  const [flashBlockId, setFlashBlockId] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(() => {
    try {
      if (localStorage.getItem(LAYOUT_TIP_KEY) === '1') return null;
    } catch {
      return null;
    }
    return {
      id: 0,
      kind: 'tip',
      message: 'Tip: hover over a section for its settings, and double-click a title to rename it.',
    };
  });
  const [settingsError, setSettingsError] = useState('');
  const [savingChecklistSetting, setSavingChecklistSetting] = useState(false);
  const sizeSaveTimers = useRef(new Map<string, { timer: number; save: () => void }>());
  const noticeTimer = useRef<number | null>(null);
  const noticeHovered = useRef(false);
  const flashTimer = useRef<number | null>(null);
  const [entryDate, setEntryDate] = useState(today);
  const [todayDate, setTodayDate] = useState(today);
  const [dailyQuote, setDailyQuote] = useState<DailyQuote | null>(null);
  const [layoutViewport, setLayoutViewport] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });
  const entryDateRef = useRef(entryDate);
  useEffect(() => {
    entryDateRef.current = entryDate;
  }, [entryDate]);
  const blocksRef = useRef(blocks);
  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);
  const isReadOnlyDate = entryDate < todayDate;

  useEffect(() => {
    let lastToday = todayDate;
    let timer: number;

    const checkDate = () => {
      window.clearTimeout(timer);
      const nextToday = today();
      if (nextToday !== lastToday) {
        const previousToday = lastToday;
        lastToday = nextToday;
        setTodayDate(nextToday);
        setEntryDate((selected) => selected === previousToday ? nextToday : selected);
      }

      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      // Check at midnight, with a periodic fallback for sleep or clock changes.
      timer = window.setTimeout(checkDate, Math.min(midnight.getTime() - now.getTime(), 60_000));
    };

    checkDate();
    window.addEventListener('focus', checkDate);
    document.addEventListener('visibilitychange', checkDate);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', checkDate);
      document.removeEventListener('visibilitychange', checkDate);
    };
  }, [todayDate]);

  const handleEntrySaved = useCallback((savedEntry: Entry, requestedDate: string) => {
    if (entryDateRef.current !== requestedDate) return;
    setEntriesByBlock((previous) => {
      const existingEntry = previous.get(savedEntry.blockId);
      if (existingEntry && existingEntry.updatedAt > savedEntry.updatedAt) {
        return previous;
      }
      return new Map(previous).set(savedEntry.blockId, savedEntry);
    });
  }, []);

  useEffect(() => {
    let isCurrent = true;

    void quoteForDate(todayDate).then((quote) => {
      if (isCurrent) setDailyQuote(quote);
      return quote;
    });

    return () => {
      isCurrent = false;
    };
  }, [todayDate]);

  const changeDateByDays = (days: number) => {
    const nextDate = new Date(`${entryDate}T00:00:00`);
    nextDate.setDate(nextDate.getDate() + days);
    const nextDateString = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`;
    if (nextDateString <= todayDate) setEntryDate(nextDateString);
  };

  useEffect(() => {
    const flush = () => sizeSaveTimers.current.forEach(({ timer, save }) => {
      window.clearTimeout(timer);
      save();
    });
    window.addEventListener('journal-flush', flush);
    return () => { window.removeEventListener('journal-flush', flush); flush(); };
  }, []);

  // F2 anywhere inside a section (for example while writing in it) renames it.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'F2' || event.defaultPrevented) return;
      const target = event.target as Element | null;
      if (target instanceof HTMLInputElement) return;
      const card = target?.closest?.('[data-section-card]');
      const id = Number(card?.getAttribute('data-section-card'));
      if (!id) return;
      event.preventDefault();
      setSettingsFor(null);
      setRenamingBlockId(id);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => () => {
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
  }, []);

  useEffect(() => {
    let isCurrent = true;

    async function loadLayout() {
      try {
        const [savedBlocks, savedEntries, savedSettings] = await Promise.all([
          window.journal.blocks.list(),
          window.journal.entries.listForDate(entryDate),
          window.journal.layout.get(),
          loadMarkdownEditor(),
        ]);
        if (!isCurrent) return;

        const entries = new Map<number, Entry>();
        savedEntries.forEach((entry) => entries.set(entry.blockId, entry));
        setBlocks(savedBlocks);
        setEntriesByBlock(entries);
        setEntriesRevision((revision) => revision + 1);
        setSettings(savedSettings);
        setActiveBlocks((previous) => {
          const active = { ...previous };
          tabPlacements.forEach((placement) => {
            const stillThere = savedBlocks.some(
              (block) => block.id === previous[placement] && block.placement === placement,
            );
            if (!stillThere) {
              active[placement] =
                savedBlocks.find((block) => block.placement === placement)?.id ?? null;
            }
          });
          return active;
        });
      } catch {
        if (isCurrent) setLoadError(true);
      } finally {
        if (isCurrent) setLoading(false);
      }
    }

    void loadLayout();
    return () => {
      isCurrent = false;
    };
  }, [entryDate]);

  // ---- Notices (undo toasts, tips and errors) -------------------------------

  const scheduleNoticeDismiss = useCallback(() => {
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => {
      noticeTimer.current = null;
      if (noticeHovered.current) return;
      setNotice(null);
    }, UNDO_TIMEOUT_MS);
  }, []);

  const showNotice = useCallback((next: Omit<Notice, 'id'>) => {
    noticeHovered.current = false;
    setNotice({ ...next, id: Date.now() + Math.random() });
    if (next.kind === 'error') {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
      noticeTimer.current = null;
    } else {
      scheduleNoticeDismiss();
    }
  }, [scheduleNoticeDismiss]);

  const showError = useCallback((message: string) => {
    showNotice({ kind: 'error', message });
  }, [showNotice]);

  const showUndo = (message: string, undo: () => Promise<unknown>) => {
    showNotice({ kind: 'undo', message, undo });
  };

  const flashSection = (blockId: number) => {
    setFlashBlockId(blockId);
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => {
      flashTimer.current = null;
      setFlashBlockId(null);
    }, 1400);
  };

  // A one-time pointer to the inline controls, shown once the journal loads.
  useEffect(() => {
    if (loading || loadError || notice?.kind !== 'tip') return;
    try {
      localStorage.setItem(LAYOUT_TIP_KEY, '1');
    } catch { /* The tip is optional when browser storage is unavailable. */ }
    scheduleNoticeDismiss();
  }, [loading, loadError, notice?.kind, scheduleNoticeDismiss]);

  // ---- Layout data ----------------------------------------------------------

  const groupedBlocks = (placement: BlockPlacement, source = blocks) =>
    source
      .filter((block) => block.placement === placement)
      .sort((a, b) => a.position - b.position);

  // Past days only show sections that had something written. Today shows every
  // section, including linked ones that have nothing earlier to show yet, so
  // a section never disappears right after it is created or linked.
  const blocksForDate = (placement: BlockPlacement) =>
    groupedBlocks(placement).filter((block) =>
      !isReadOnlyDate || Boolean(entriesByBlock.get(block.id)?.content.trim()));

  const visibleRegions = {
    left: blocksForDate('left').length > 0,
    right: blocksForDate('right').length > 0,
    header: blocksForDate('header').length > 0,
    footer: blocksForDate('footer').length > 0,
  };

  useLayoutEffect(() => {
    if (loading) return undefined;
    const shell = document.querySelector('.journal-shell');
    if (!shell) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      setLayoutViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(shell);
    return () => observer.disconnect();
  }, [loading]);

  const [leftSizePx, rightSizePx] = fitPanelPair(
    settings.leftSizePx, settings.rightSizePx, layoutViewport.width,
    layoutSizeLimits.left.min, layoutSizeLimits.right.min, CENTER_MIN_WIDTH_PX,
    visibleRegions.left, visibleRegions.right,
  );
  const [headerSizePx, footerSizePx] = fitPanelPair(
    settings.headerSizePx, settings.footerSizePx, layoutViewport.height,
    layoutSizeLimits.header.min, layoutSizeLimits.footer.min, CENTER_MIN_HEIGHT_PX,
    visibleRegions.header, visibleRegions.footer,
  );
  const visiblePanelSizes = { headerSizePx, footerSizePx, leftSizePx, rightSizePx };

  const sizeFor = (placement: BlockPlacement, blockId?: number) => {
    if (placement === 'center') return settings.centerSizes[blockId!] ?? 1;
    const key = `${placement}SizePx` as
      | 'headerSizePx'
      | 'footerSizePx'
      | 'leftSizePx'
      | 'rightSizePx';
    return visiblePanelSizes[key];
  };

  const setLayoutSize = (
    placement: BlockPlacement,
    value: number,
    blockId?: number,
  ) => {
    const { min } = layoutSizeLimits[placement];
    let { max } = layoutSizeLimits[placement];
    if (placement !== 'center') {
      const vertical = placement === 'header' || placement === 'footer';
      const opposite = { header: 'footer', footer: 'header', left: 'right', right: 'left' } as const;
      const available = vertical ? layoutViewport.height : layoutViewport.width;
      const centerMin = vertical ? CENTER_MIN_HEIGHT_PX : CENTER_MIN_WIDTH_PX;
      const gaps = vertical
        ? Number(visibleRegions.header) + Number(visibleRegions.footer)
        : Number(visibleRegions.left) + Number(visibleRegions.right);
      max = Math.max(min, Math.min(max, available - sizeFor(opposite[placement]) - centerMin - PANEL_GAP_PX * gaps));
    }
    const sizeValue = Math.max(min, Math.min(max, value));
    if (sizeValue === sizeFor(placement, blockId)) return;

    setSettings((previous) => {
      if (placement === 'center') {
        return {
          ...previous,
          centerSizes: { ...previous.centerSizes, [blockId!]: sizeValue },
        };
      }
      const key = `${placement}SizePx` as
        | 'headerSizePx'
        | 'footerSizePx'
        | 'leftSizePx'
        | 'rightSizePx';
      return { ...previous, [key]: sizeValue };
    });

    const timerKey = `${placement}:${blockId ?? ''}`;
    const previousTimer = sizeSaveTimers.current.get(timerKey);
    if (previousTimer) window.clearTimeout(previousTimer.timer);
    const save = () => {
      void window.journal.layout
        .setSize(placement, sizeValue, blockId)
        .catch(() => showError('A size change could not be saved.'));
      sizeSaveTimers.current.delete(timerKey);
    };
    sizeSaveTimers.current.set(timerKey, { timer: window.setTimeout(save, 250), save });
  };

  const updateSize = (placement: BlockPlacement, delta: number, blockId?: number) => {
    setLayoutSize(placement, sizeFor(placement, blockId) + delta, blockId);
  };

  const updateCenterPair = (first: Block, second: Block, delta: number, handle: HTMLButtonElement) => {
    const firstPane = handle.parentElement;
    const secondPane = firstPane?.nextElementSibling;
    if (!firstPane || !secondPane) return;
    const firstBounds = firstPane.getBoundingClientRect();
    const secondBounds = secondPane.getBoundingClientRect();
    const pairPixels = settings.centerOrientation === 'horizontal'
      ? firstBounds.width + secondBounds.width
      : firstBounds.height + secondBounds.height;
    if (pairPixels <= 0) return;
    const firstSize = sizeFor('center', first.id);
    const secondSize = sizeFor('center', second.id);
    const pairSize = firstSize + secondSize;
    const minWeight = Math.max(layoutSizeLimits.center.min, pairSize * Math.min(48, pairPixels / 2) / pairPixels);
    const lower = Math.max(minWeight, pairSize - layoutSizeLimits.center.max);
    const upper = Math.min(layoutSizeLimits.center.max, pairSize - minWeight);
    const nextFirst = Math.max(lower, Math.min(upper, firstSize + delta * pairSize / pairPixels));
    const nextSecond = pairSize - nextFirst;
    setLayoutSize('center', nextFirst, first.id);
    setLayoutSize('center', nextSecond, second.id);
  };

  const changeOrientation = (centerOrientation: CenterOrientation, undoable = true) => {
    const previous = settings.centerOrientation;
    if (previous === centerOrientation) return;
    setSettings((current) => ({ ...current, centerOrientation }));
    void window.journal.layout
      .setCenterOrientation(centerOrientation)
      .then(() => {
        if (undoable) {
          showUndo(`Center sections arranged in ${orientationLabels[centerOrientation]}.`, async () => {
            changeOrientation(previous, false);
          });
        }
        return undefined;
      })
      .catch(() => {
        setSettings((current) => ({ ...current, centerOrientation: previous }));
        showError('The arrangement could not be saved.');
      });
  };

  const setSelectedBlock = (placement: TabPlacement, id: number) => {
    setActiveBlocks((previous) => ({ ...previous, [placement]: id }));
  };

  const selectBlock = (block: Block) => {
    if (block.placement !== 'center') setSelectedBlock(block.placement, block.id);
  };

  // Reloads today's entries after a setting change. Only editors whose text
  // actually changed are reloaded, and never the one being typed in, so
  // changing one section does not disturb writing in another.
  const refreshEntries = async (alsoReload: number[] = []) => {
    // Save unsaved typing first, so nothing older than the screen comes back.
    await flushAndWait();
    const requestedDate = entryDateRef.current;
    const entries = await window.journal.entries.listForDate(requestedDate);
    if (entryDateRef.current !== requestedDate) return;
    const next = new Map(entries.map((entry) => [entry.blockId, entry]));
    const previous = entriesRef.current;
    const changed = new Set(alsoReload.filter((id) => !next.has(id)));
    new Set([...previous.keys(), ...next.keys()]).forEach((id) => {
      const before = previous.get(id);
      const after = next.get(id);
      if (before?.id !== after?.id || before?.content !== after?.content) changed.add(id);
    });
    const active = document.activeElement;
    changed.forEach((id) => {
      const card = document.querySelector(`[data-editor-block="${id}"]`);
      if (card && active && card.contains(active)) changed.delete(id);
    });
    setEntriesByBlock(next);
    if (changed.size > 0) {
      setBlockRevisions((current) => {
        const updated = { ...current };
        changed.forEach((id) => { updated[id] = (updated[id] ?? 0) + 1; });
        return updated;
      });
    }
  };

  const applyBlockList = (updatedBlocks: Block[], focusId?: number) => {
    setBlocks(updatedBlocks);
    setActiveBlocks((previous) => {
      const next = { ...previous };
      tabPlacements.forEach((placement) => {
        const focused = updatedBlocks.find((block) => block.id === focusId);
        if (focused?.placement === placement) {
          next[placement] = focused.id;
        } else if (!updatedBlocks.some(
          (block) => block.id === next[placement] && block.placement === placement,
        )) {
          next[placement] =
            updatedBlocks.find((block) => block.placement === placement)?.id ?? null;
        }
      });
      return next;
    });
  };

  // Settings lists removed sections, so they can come back after Undo is gone.
  useEffect(() => {
    if (!activeDialog) return undefined;
    let isCurrent = true;
    window.journal.blocks.listRemoved()
      .then((removed) => { if (isCurrent) setRemovedBlocks(removed); return undefined; })
      .catch(() => { if (isCurrent) setRemovedBlocks([]); });
    return () => { isCurrent = false; };
  }, [activeDialog]);

  const restoreRemoved = async (removed: RemovedBlock) => {
    try {
      setSettingsError('');
      const restored = await window.journal.blocks.restore(
        removed.id, removed.placement, groupedBlocks(removed.placement, blocksRef.current).length, [],
      );
      setRemovedBlocks((previous) => previous.filter((item) => item.id !== removed.id));
      applyBlockList(restored, removed.id);
      await refreshEntries();
      flashSection(removed.id);
    } catch {
      setSettingsError('Could not restore this section.');
    }
  };

  // ---- Section actions --------------------------------------------------------

  const addSection = async (
    label: string,
    placement: BlockPlacement,
    resetFrequency: ResetFrequency,
  ) => {
    try {
      const block = await window.journal.blocks.add(label, placement, resetFrequency);
      setBlocks((previous) => [...previous, block]);
      selectBlock(block);
      setAddPanel(null);
      flashSection(block.id);
      if (entryDateRef.current < todayDate) {
        // Past days hide empty sections, so show today, where the new one is.
        setEntryDate(todayDate);
      } else {
        // Put the caret in the new section, ready to write.
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
          (document.querySelector(`[data-editor-block="${block.id}"] [contenteditable="true"]`) as HTMLElement | null)?.focus();
        }));
      }
      showUndo(`Added “${block.label}” to ${sectionTitles[placement].toLowerCase()}.`, () => removeSection(block, false));
      return true;
    } catch {
      showError('Could not add this section. Use a title up to 40 characters.');
      return false;
    }
  };

  const removeSection = async (block: Block, undoable = true) => {
    const position = groupedBlocks(block.placement, blocksRef.current)
      .findIndex((item) => item.id === block.id);
    const linkedBlockIds = blocksRef.current
      .filter((item) => item.previousEntryBlockId === block.id)
      .map((item) => item.id);
    try {
      const removed = await window.journal.blocks.remove(block.id);
      if (!removed) throw new Error('Section was not found');
      setSettingsFor((current) => current?.blockId === block.id ? null : current);
      const updatedBlocks = await window.journal.blocks.list();
      applyBlockList(updatedBlocks);
      if (linkedBlockIds.length > 0) await refreshEntries();
      if (undoable) {
        showUndo(`Removed “${block.label}”. Its entries are kept.`, async () => {
          const restored = await window.journal.blocks.restore(
            block.id, block.placement, Math.max(0, position), linkedBlockIds,
          );
          applyBlockList(restored, block.id);
          await refreshEntries();
          flashSection(block.id);
        });
      }
      return true;
    } catch {
      showError('Could not remove this section.');
      return false;
    }
  };

  const updatePanelSettings = async (
    blockId: number,
    update: {
      fontSizePx?: number;
      resetFrequency?: ResetFrequency;
      templateContent?: string;
      label?: string;
      previousEntryBlockId?: number | null;
    },
    undo = false,
  ) => {
    try {
      const updatedBlock = await window.journal.blocks.updateSettings(
        blockId,
        update,
        entryDate < today() ? today() : entryDate,
        undo,
      );
      setBlocks((previous) =>
        previous.map((block) =>
          block.id === blockId ? updatedBlock : block,
        ),
      );
      if (
        update.resetFrequency ||
        update.previousEntryBlockId !== undefined ||
        update.templateContent !== undefined
      ) {
        // A new starting text shows straight away in a section with no entry.
        await refreshEntries(update.templateContent !== undefined ? [blockId] : []);
      }
      return true;
    } catch {
      showError('Could not save this section setting.');
      return false;
    }
  };

  // Saves a setting and offers to put the previous value back.
  const changeSetting = async (
    block: Block,
    update: Partial<Pick<Block, 'label' | 'resetFrequency' | 'previousEntryBlockId'>>,
    message: string,
  ) => {
    const previous = Object.fromEntries(
      Object.keys(update).map((key) => [key, block[key as keyof typeof update]]),
    ) as typeof update;
    const saved = await updatePanelSettings(block.id, update);
    if (saved) {
      showUndo(message, async () => {
        const restored = await updatePanelSettings(block.id, previous, true);
        if (restored) flashSection(block.id);
      });
    }
  };

  const renameSection = (block: Block, label: string) =>
    changeSetting(block, { label }, `Renamed “${block.label}” to “${label}”.`);

  const movePanel = async (
    blockId: number,
    placement: BlockPlacement,
    position: number,
  ) => {
    try {
      const updatedBlocks = await window.journal.blocks.move(
        blockId,
        placement,
        position,
      );
      applyBlockList(updatedBlocks, blockId);
      flashSection(blockId);
      return true;
    } catch {
      showError('Could not move this section.');
      return false;
    }
  };

  const moveSection = async (block: Block, placement: BlockPlacement, position?: number) => {
    const group = groupedBlocks(block.placement, blocksRef.current);
    const from = group.findIndex((item) => item.id === block.id);
    const target = position ?? groupedBlocks(placement, blocksRef.current)
      .filter((item) => item.id !== block.id).length;
    if (placement === block.placement && target === from) return;
    const moved = await movePanel(block.id, placement, target);
    if (!moved) return;
    const where = placement === block.placement
      ? 'its new spot'
      : sectionTitles[placement].toLowerCase();
    showUndo(`Moved “${block.label}” to ${where}.`, () => movePanel(block.id, block.placement, Math.max(0, from)));
  };

  const startDrag = (block: Block, event: ReactDragEvent<HTMLButtonElement>) => {
    event.dataTransfer.setData('application/x-journal-section', String(block.id));
    event.dataTransfer.setData('text/plain', block.label);
    event.dataTransfer.effectAllowed = 'move';
    // A tab that isn't open drags as itself, since the card shows another section.
    const card = event.currentTarget.closest('[data-section-card]');
    if (card?.getAttribute('data-section-card') === String(block.id) && typeof event.dataTransfer.setDragImage === 'function') {
      event.dataTransfer.setDragImage(card, 24, 18);
    }
    setSettingsFor(null);
    setAddPanel(null);
    // Changing the page during dragstart cancels the drag in some browsers.
    window.setTimeout(() => setDraggingBlockId(block.id), 0);
  };

  const endDrag = () => {
    window.setTimeout(() => setDraggingBlockId(null), 0);
  };

  const openSettings = (block: Block, focus?: SettingsFocus) => {
    setAddPanel(null);
    setRenamingBlockId(null);
    setSettingsFor((current) =>
      current?.blockId === block.id && !focus ? null : { blockId: block.id, focus });
  };

  const openAddPanel = (anchor: string, placement: BlockPlacement) => {
    setSettingsFor(null);
    setAddPanel((current) => current?.anchor === anchor ? null : { anchor, placement });
  };

  const returnFocus = (selector: string) => {
    window.requestAnimationFrame(() => {
      (document.querySelector(selector) as HTMLElement | null)?.focus();
    });
  };

  const changeMoveCheckedToBottom = async (enabled: boolean) => {
    setSettingsError('');
    setSavingChecklistSetting(true);
    try {
      await window.journal.settings.setMoveCheckedToBottom(enabled);
      setSettings((previous) => ({ ...previous, moveCheckedToBottom: enabled }));
    } catch {
      setSettingsError('Could not save the checklist setting.');
    } finally {
      setSavingChecklistSetting(false);
    }
  };

  const changeFontFamily = async (fontFamily: FontFamily) => {
    setSettingsError('');
    setSettings((previous) => ({ ...previous, fontFamily }));
    try {
      await window.journal.settings.setFontFamily(fontFamily);
    } catch {
      setSettingsError('Could not save the font setting.');
    }
  };

  const changeColorScheme = async (colorScheme: ColorScheme) => {
    setSettingsError('');
    setSettings((previous) => ({ ...previous, colorScheme }));
    try {
      await window.journal.settings.setColorScheme(colorScheme);
    } catch {
      setSettingsError('Could not save the color scheme.');
    }
  };

  useLayoutEffect(() => {
    const page = document.querySelector('.journal-page');
    if (page) {
      const background = getComputedStyle(page).getPropertyValue('--theme-page').trim();
      document.documentElement.style.setProperty('--startup-background', background);
      document.documentElement.style.backgroundColor = background;
      document.body.style.backgroundColor = background;
      if (!loading && !loadError) {
        try {
          localStorage.setItem('journal-startup-appearance', JSON.stringify({
            theme: settings.colorScheme, background,
          }));
        } catch { /* Appearance still works when browser storage is unavailable. */ }
      }
    }
  }, [settings.colorScheme, loading, loadError]);

  useEffect(() => {
    if (loading) return undefined;
    let cancelled = false;
    // Wait for editor commit effects and local fonts as well as the entry queries.
    const fonts = document.fonts?.ready ?? Promise.resolve();
    void fonts.then(() => {
      if (!cancelled) window.dispatchEvent(new Event('journal-ready'));
      return undefined;
    });
    return () => { cancelled = true; };
  }, [loading]);

  const cssVariables = {
    '--header-size': `${headerSizePx}px`,
    '--footer-size': `${footerSizePx}px`,
    '--left-size': `${leftSizePx}px`,
    '--right-size': `${rightSizePx}px`,
    gridTemplateColumns: [
      ...(visibleRegions.left ? ['var(--left-size)'] : []),
      'minmax(0, 1fr)',
      ...(visibleRegions.right ? ['var(--right-size)'] : []),
    ].join(' '),
    gridTemplateRows: [
      ...(visibleRegions.header ? ['var(--header-size)'] : []),
      'minmax(0, 1fr)',
      ...(visibleRegions.footer ? ['var(--footer-size)'] : []),
    ].join(' '),
    gridTemplateAreas: [
      ...(visibleRegions.header ? ['header'] : []),
      'center',
      ...(visibleRegions.footer ? ['footer'] : []),
    ].map((region) => `"${[
      ...(visibleRegions.left ? ['left'] : []),
      region,
      ...(visibleRegions.right ? ['right'] : []),
    ].join(' ')}"`).join(' '),
  } as CSSProperties;

  const titleFor = (block: Block) => (
    <InlineTitle
      label={block.label}
      editing={renamingBlockId === block.id}
      onStartEditing={() => {
        setSettingsFor(null);
        setRenamingBlockId(block.id);
      }}
      onFinish={(label) => {
        setRenamingBlockId(null);
        if (label) void renameSection(block, label);
      }}
    />
  );

  const toolsFor = (block: Block) => (
    <SectionTools
      block={block}
      settingsOpen={settingsFor?.blockId === block.id}
      addOpen={addPanel?.anchor === `[data-add-anchor="${block.id}"]`}
      onOpenSettings={(focus) => openSettings(block, focus)}
      onAddHere={() => openAddPanel(`[data-add-anchor="${block.id}"]`, block.placement)}
      onDragStart={(event) => startDrag(block, event)}
      onDragEnd={endDrag}
    />
  );

  const linkedPlaceholder = (block: Block) => {
    if (block.previousEntryBlockId === null) return undefined;
    const source = blocks.find((item) => item.id === block.previousEntryBlockId);
    return `Nothing earlier from “${source?.label ?? 'the linked section'}” yet.`;
  };

  const sectionClass = (block: Block | undefined) =>
    `${block && flashBlockId === block.id ? ' section-flash' : ''}${block && settingsFor?.blockId === block.id ? ' section-selected' : ''}`;

  const renderTabRegion = (placement: TabPlacement) => {
    const regionBlocks = blocksForDate(placement);
    if (!visibleRegions[placement]) return null;
    const active =
      regionBlocks.find((block) => block.id === activeBlocks[placement]) ??
      regionBlocks[0];
    const activeEntry = active ? entriesByBlock.get(active.id) : undefined;
    const activeContent = active
      ? activeEntry?.content ?? active.templateContent
      : '';
    return (
      <section
        className={`tab-region section-card region-${placement}${active ? ' has-content' : ''}${regionBlocks.length > 1 ? ' has-tabs' : ''}${sectionClass(active)}`}
        data-section-card={active?.id}
      >
        {regionBlocks.length > 1 ? (
          <RegionTabs
            regionName={sectionTitles[placement]}
            blocks={regionBlocks}
            activeId={active.id}
            renamingId={renamingBlockId}
            titleFor={titleFor}
            tools={toolsFor(active)}
            onSelect={(block) => setSelectedBlock(placement, block.id)}
            onRename={(block) => {
              setSelectedBlock(placement, block.id);
              setSettingsFor(null);
              setRenamingBlockId(block.id);
            }}
            onDragStart={startDrag}
            onDragEnd={endDrag}
          />
        ) : active ? (
          <div className="region-title section-heading">
            {titleFor(active)}
            {toolsFor(active)}
          </div>
        ) : null}
        {active && isReadOnlyDate ? (
          activeContent.trim() ? (
            <PastNote block={active} content={activeContent} />
          ) : null
        ) : active ? (
          <BlockEditor
            key={`${active.id}-${entryDate}-${entriesRevision}-${blockRevisions[active.id] ?? 0}-${active.previousEntryBlockId ?? 'normal'}`}
            block={active}
            entry={activeEntry}
            entryDate={entryDate}
            readOnly={active.previousEntryBlockId !== null}
            moveCheckedToBottom={settings.moveCheckedToBottom}
            placeholder={linkedPlaceholder(active)}
            onSaved={handleEntrySaved}
          />
        ) : null}
        {placement === 'header' && (
          <ResizeHandle axis="y" className="header-resize" onResize={(delta) => updateSize('header', delta)} />
        )}
        {placement === 'footer' && (
          <ResizeHandle axis="y" className="footer-resize" onResize={(delta) => updateSize('footer', -delta)} />
        )}
        {placement === 'left' && (
          <ResizeHandle axis="x" className="left-resize" onResize={(delta) => updateSize('left', delta)} />
        )}
        {placement === 'right' && (
          <ResizeHandle axis="x" className="right-resize" onResize={(delta) => updateSize('right', -delta)} />
        )}
      </section>
    );
  };

  const centerBlocks = blocksForDate('center');
  const allCenterCount = groupedBlocks('center').length;
  const startupFocusBlockId = centerBlocks.find((block) => block.previousEntryBlockId === null)?.id;
  const settingsBlock = blocks.find((block) => block.id === settingsFor?.blockId);
  if (loading) return null;

  return (
    <main className={`journal-page theme-${settings.colorScheme}${draggingBlockId !== null ? ' is-dragging-section' : ''}`}>
      {loadError ? (
        <p className="load-message" role="alert">
          Could not load or save the journal layout.
        </p>
      ) : (
        <>
        <div
          className={`journal-shell font-${settings.fontFamily} theme-${settings.colorScheme}`}
          style={cssVariables}
        >
          {renderTabRegion('header')}
          {renderTabRegion('left')}
          <section className="center-region">
            <div
              className={`center-panes ${settings.centerOrientation}`}
            >
              {centerBlocks.map((block, index) => (
                <div
                  className={`center-pane-wrap section-card${sectionClass(block)}`}
                  data-section-card={block.id}
                  key={`${block.id}-${entryDate}-${entriesRevision}-${blockRevisions[block.id] ?? 0}-${block.previousEntryBlockId ?? 'normal'}`}
                  style={{ flexGrow: settings.centerSizes[block.id] ?? 1, flexShrink: 1, flexBasis: 0 }}
                >
                  {isReadOnlyDate ? (
                    <PastNote
                      block={block}
                      content={
                        entriesByBlock.get(block.id)?.content ??
                        block.templateContent
                      }
                      heading={<>{titleFor(block)}{toolsFor(block)}</>}
                    />
                  ) : (
                    <BlockEditor
                      autoFocusOnStartup={block.id === startupFocusBlockId}
                      block={block}
                      entry={entriesByBlock.get(block.id)}
                      entryDate={entryDate}
                      readOnly={block.previousEntryBlockId !== null}
                      moveCheckedToBottom={settings.moveCheckedToBottom}
                      placeholder={linkedPlaceholder(block)}
                      onSaved={handleEntrySaved}
                      heading={<>{titleFor(block)}{toolsFor(block)}</>}
                    />
                  )}
                  {settings.centerOrientation !== 'grid' && index < centerBlocks.length - 1 && (
                    <ResizeHandle
                      axis={
                        settings.centerOrientation === 'horizontal' ? 'x' : 'y'
                      }
                      className={`center-resize ${settings.centerOrientation === 'horizontal' ? 'center-resize-x' : 'center-resize-y'}`}
                      onResize={(delta, handle) =>
                        updateCenterPair(
                          block,
                          centerBlocks[index + 1],
                          delta,
                          handle,
                        )
                      }
                    />
                  )}
                </div>
              ))}
              {centerBlocks.length === 0 && (
                <div className="center-empty">
                  <p>{isReadOnlyDate ? 'Nothing was written here on this day.' : 'There are no sections in the center yet.'}</p>
                  {!isReadOnlyDate && (
                    <button type="button" data-add-anchor="center-empty" onClick={() => openAddPanel('[data-add-anchor="center-empty"]', 'center')}>
                      <PlusIcon /> Add a section
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
          {renderTabRegion('right')}
          {renderTabRegion('footer')}
          {draggingBlockId !== null && (
            <DropMap
              blocks={blocks}
              draggingId={draggingBlockId}
              onDrop={(placement, position) => {
                const block = blocks.find((item) => item.id === draggingBlockId);
                setDraggingBlockId(null);
                if (block) void moveSection(block, placement, position);
              }}
              onCancel={() => setDraggingBlockId(null)}
            />
          )}
          {activeDialog && (
            <div className="dialog-layer">
              <button type="button" className="dialog-backdrop" aria-label="Close dialog" onClick={() => setActiveDialog(null)} />
              <section className="app-dialog settings-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
                <div className="dialog-heading">
                  <h2 id="dialog-title">Settings</h2>
                  <button type="button" aria-label="Close dialog" onClick={() => setActiveDialog(null)}>×</button>
                </div>
                <div className="dialog-content settings-content">
                  <label>
                    Textbox font
                    <select value={settings.fontFamily} style={{ fontFamily: fontStacks[settings.fontFamily] }} onChange={(event) => void changeFontFamily(event.target.value as FontFamily)}>
                      {fontOptions.map((option) => <option key={option.value} value={option.value} style={{ fontFamily: fontStacks[option.value] }}>{option.label}</option>)}
                    </select>
                  </label>
                  <fieldset className="color-scheme-setting">
                    <legend>Color scheme</legend>
                    <div className="color-scheme-options">
                      {colorSchemeOptions.map((option) => (
                        <button key={option.value} type="button" aria-label={option.label} aria-pressed={settings.colorScheme === option.value} onClick={() => void changeColorScheme(option.value)}>
                          <span className={`scheme-name-preview scheme-name-preview-${option.value}`}>{option.label}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <label className="checklist-setting">
                    <input
                      type="checkbox"
                      checked={settings.moveCheckedToBottom}
                      disabled={savingChecklistSetting}
                      onChange={(event) => void changeMoveCheckedToBottom(event.target.checked)}
                    />
                    Move checked items to the bottom of the checklist
                  </label>
                  <p className="dialog-help settings-layout-help">
                    To change a section, hover over it and use its gear. Double-click a title (or press F2 inside the section) to rename it, and drag its tab or dotted handle to move it.
                  </p>
                  {removedBlocks.length > 0 && (
                    <section className="removed-sections" aria-labelledby="removed-sections-title">
                      <h3 id="removed-sections-title">Removed sections</h3>
                      <ul>
                        {removedBlocks.map((removed) => (
                          <li key={removed.id}>
                            <span>
                              <strong>{removed.label}</strong>
                              <small>
                                {sectionTitles[removed.placement]} · {removed.entryCount === 1 ? '1 saved entry' : `${removed.entryCount} saved entries`}
                              </small>
                            </span>
                            <button type="button" aria-label={`Restore ${removed.label}`} onClick={() => void restoreRemoved(removed)}>Restore</button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {settingsError && <p className="dialog-error" role="alert">{settingsError}</p>}

                </div>
              </section>
            </div>
          )}
        </div>
        {settingsBlock && (
          <SectionSettings
            key={settingsBlock.id}
            block={settingsBlock}
            blocks={blocks}
            centerCount={allCenterCount}
            centerOrientation={settings.centerOrientation}
            moveCheckedToBottom={settings.moveCheckedToBottom}
            focus={settingsFor?.focus}
            onClose={(shouldReturnFocus) => {
              setSettingsFor(null);
              if (shouldReturnFocus) returnFocus(`[data-settings-anchor="${settingsBlock.id}"]`);
            }}
            onRename={(label) => void renameSection(settingsBlock, label)}
            onMove={(placement) => void moveSection(settingsBlock, placement)}
            onChangeReset={(resetFrequency) => void changeSetting(
              settingsBlock,
              { resetFrequency },
              `“${settingsBlock.label}” ${resetOptions.find((option) => option.value === resetFrequency)?.summary}.`,
            )}
            onChangeLink={(previousEntryBlockId) => void changeSetting(
              settingsBlock,
              { previousEntryBlockId },
              previousEntryBlockId === null
                ? `“${settingsBlock.label}” is editable again.`
                : `“${settingsBlock.label}” now shows the previous entry from “${blocks.find((block) => block.id === previousEntryBlockId)?.label}”.`,
            )}
            onChangeFontSize={(fontSizePx) => void updatePanelSettings(settingsBlock.id, { fontSizePx })}
            onChangeTemplate={(templateContent) => void updatePanelSettings(settingsBlock.id, { templateContent })}
            onChangeOrientation={(orientation) => changeOrientation(orientation)}
            onRemove={() => void removeSection(settingsBlock)}
          />
        )}
        {addPanel && (
          <AddSectionPanel
            key={addPanel.anchor}
            anchorSelector={addPanel.anchor}
            initialPlacement={addPanel.placement}
            onAdd={addSection}
            onClose={(shouldReturnFocus) => {
              const { anchor } = addPanel;
              setAddPanel(null);
              if (shouldReturnFocus) returnFocus(anchor);
            }}
          />
        )}
        {notice && (
          <div
            key={notice.id}
            className={`layout-notice notice-kind-${notice.kind}`}
            role={notice.kind === 'error' ? 'alert' : 'status'}
            onPointerEnter={() => { noticeHovered.current = true; }}
            onPointerLeave={() => { noticeHovered.current = false; if (notice.kind !== 'error') scheduleNoticeDismiss(); }}
          >
            <span>{notice.message}</span>
            {notice.undo && (
              <button
                type="button"
                className="notice-undo"
                onClick={() => {
                  const { undo } = notice;
                  noticeHovered.current = false;
                  setNotice(null);
                  void undo?.().catch(() => showError('Could not undo that change.'));
                }}
              >
                Undo
              </button>
            )}
            <button type="button" className="notice-close" aria-label="Dismiss" onClick={() => { noticeHovered.current = false; setNotice(null); }}>×</button>
          </div>
        )}
        <div className="center-toolbar bottom-toolbar">
          {dailyQuote && (
            <span className="daily-quote" aria-label="Today's thought">
              “{dailyQuote.text}” — {dailyQuote.author}
            </span>
          )}
          {entryDate !== todayDate && (
            <button type="button" onClick={() => setEntryDate(todayDate)}>
              Today
            </button>
          )}
          <div className="date-selector">
            <button
              type="button"
              aria-label="Previous day"
              onClick={() => changeDateByDays(-1)}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="m12 4-6 6 6 6" />
              </svg>
            </button>
            <input
              type="date"
              aria-label="Journal date"
              value={entryDate}
              max={todayDate}
              onChange={(event) => {
                if (event.target.value <= todayDate) setEntryDate(event.target.value);
              }}
            />
            <button
              type="button"
              aria-label="Next day"
              disabled={entryDate >= todayDate}
              onClick={() => changeDateByDays(1)}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="m8 4 6 6-6 6" />
              </svg>
            </button>
          </div>
          <button
            type="button"
            data-add-anchor="toolbar"
            aria-expanded={addPanel?.anchor === '[data-add-anchor="toolbar"]'}
            aria-haspopup="dialog"
            onClick={() => openAddPanel('[data-add-anchor="toolbar"]', 'center')}
          >
            <PlusIcon />
            Add section
          </button>
          <button type="button" onClick={() => setActiveDialog('appearance')}>
            <GearIcon />
            Settings
          </button>
        </div>
        </>
      )}
    </main>
  );
}

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Suspense fallback={null}><Home /></Suspense>} />
      </Routes>
    </Router>
  );
}
