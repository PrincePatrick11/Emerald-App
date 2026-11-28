import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import SearchField from './SearchField';
import { useOutsideClick } from '../../hooks/useOutsideClick';
import { useSystemFonts } from '../../hooks/useSystemFonts';
import { isInstalled } from '../../lib/systemFonts';
import {
  FONT_OPTIONS, fontStack, systemFontChoice, systemFontFamily,
  type FontChoice, type FontFallback,
} from '../../themes/theme';

interface Props {
  value: FontChoice;
  onChange: (choice: FontChoice) => void;
  /** The fallbacks of the place the font is for — the samples are drawn with them. */
  fallback: FontFallback;
  /** Classes of the trigger button: the field look of its surroundings. */
  triggerClassName: string;
  /** A font's label, where the caller marks one (the export menu's "(app)"). */
  labelOf?: (choice: FontChoice, label: string) => string;
  /** A further choice to keep listed even while this machine lacks it — the
   *  export menu's app font, so it can be picked again. */
  keep?: FontChoice;
  id?: string;
  ariaLabel?: string;
}

interface Row {
  choice: FontChoice;
  label: string;
  missing: boolean;
}

const MENU_HEIGHT = 340;
/** Gap to the trigger, and the least room kept to the window's edge. */
const GAP = 4;
const EDGE = 8;

/**
 * A font choice: the app's fonts on top, under them those installed on this
 * machine, with a search over both — the installed ones run into the
 * hundreds. Each row shows a sample in its font beside the name, the name in
 * the interface font so a symbol font stays readable. A chosen installed font
 * this machine lacks stays chosen and is marked "not installed".
 */
export default function FontPicker({ value, onChange, fallback, triggerClassName, labelOf, keep, id, ariaLabel }: Props) {
  const { t } = useTranslation();
  const installed = useSystemFonts();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState(0);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const chosenFamily = systemFontFamily(value);
  const chosenMissing = chosenFamily !== null && installed !== null && !isInstalled(chosenFamily, installed);
  const label = (choice: FontChoice, name: string) => labelOf?.(choice, name) ?? name;
  const chosenName = chosenFamily ?? FONT_OPTIONS.find((font) => font.id === value)?.label ?? value;
  const triggerText = chosenMissing
    ? t('fontPicker.missingName', { font: label(value, chosenName) })
    : label(value, chosenName);

  // A few hundred names filtered per render — cheap enough not to memoize.
  const q = query.trim().toLowerCase();
  const hit = (name: string) => !q || name.toLowerCase().includes(q);
  const bundled: Row[] = FONT_OPTIONS
    .filter((font) => hit(font.label))
    .map((font) => ({ choice: font.id, label: label(font.id, font.label), missing: false }));
  const system: Row[] = (installed ?? [])
    .filter(hit)
    .map((family) => {
      const choice = systemFontChoice(family);
      return { choice, label: label(choice, family), missing: false };
    });
  // Installed choices this machine lacks stay listed on top of their group, marked.
  const missing = [...new Set([value, keep])].flatMap((choice) => {
    const family = choice ? systemFontFamily(choice) : null;
    return choice && family !== null && installed !== null && !isInstalled(family, installed) && hit(family)
      ? [{ choice, label: label(choice, family), missing: true }]
      : [];
  });
  system.unshift(...missing);
  const rows = [...bundled, ...system];

  const close = () => setOpen(false);
  useOutsideClick(open, close, { refs: [triggerRef, menuRef], escape: 'capture' });

  const toggle = () => {
    if (open) { close(); return; }
    setQuery('');
    setOpen(true);
  };

  // Under the trigger (above it when short on room), as wide as it, never past
  // the window's edge; following it while the page behind scrolls or the
  // window changes size — the menu is portalled.
  const place = useCallback(() => {
    if (!triggerRef.current) return;
    const r = triggerRef.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const up = below < MENU_HEIGHT && above > below;
    setPos({
      position: 'fixed',
      zIndex: 9999,
      left: r.left,
      width: r.width,
      maxHeight: Math.min(MENU_HEIGHT, Math.max(up ? above : below, 120)),
      ...(up ? { bottom: window.innerHeight - r.top + GAP } : { top: r.bottom + GAP }),
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    // Capture: a scroll of any ancestor arrives too. The menu's own list is left out.
    const onScroll = (e: Event) => { if (!menuRef.current?.contains(e.target as Node)) place(); };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, place]);

  // Start at the chosen font: on opening, and once more when the installed
  // fonts arrive after it — not on every keystroke, which changes the rows too.
  useLayoutEffect(() => {
    if (!open) return;
    setCurrent(Math.max(rows.findIndex((row) => row.choice === value), 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, installed]);

  // The current row into view, inside the list only — `scrollIntoView` would scroll the page behind too.
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-row="${current}"]`);
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
    }
  }, [open, current, pos]);

  const pick = (choice: FontChoice) => {
    onChange(choice);
    close();
    triggerRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // An input method composing a word owns Enter and the arrows; WebKit reports it as key code 229.
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setCurrent((i) => (i + step + rows.length) % rows.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = rows[current];
      if (row) pick(row.choice);
    }
  };

  /** `i` is the row's place in `rows`, which the keys move through. */
  const renderRow = (row: Row, i: number) => {
    return (
      <button
        key={row.choice}
        type="button"
        role="option"
        aria-selected={row.choice === value}
        data-row={i}
        onClick={() => pick(row.choice)}
        onMouseMove={() => setCurrent(i)}
        className={`w-full h-8 text-left flex items-center gap-3 px-3 text-xs transition-colors ${
          row.choice === value ? 'list-toolbar-option-active' : 'list-toolbar-option-idle'
        } ${i === current ? 'list-toolbar-option--current' : ''}`}
      >
        <span className="flex-1 min-w-0 truncate">
          {row.label}
          {row.missing && <span className="text-subtle italic"> · {t('fontPicker.notInstalled')}</span>}
        </span>
        <span
          aria-hidden
          className="flex-shrink-0 text-sm leading-none max-h-5 overflow-hidden"
          style={{ fontFamily: fontStack(row.choice, fallback) }}
        >
          {t('fontPicker.sample')}
        </span>
      </button>
    );
  };

  const menu = (
    <div
      ref={menuRef}
      className="list-toolbar-menu rounded-lg flex flex-col overflow-hidden"
      style={pos ?? { position: 'fixed', visibility: 'hidden' }}
    >
      <div className="p-2 flex-shrink-0">
        <SearchField
          value={query}
          onValueChange={(q) => { setQuery(q); setCurrent(0); }}
          onKeyDown={onKeyDown}
          placeholder={t('fontPicker.search')}
          aria-label={t('fontPicker.search')}
          autoFocus
        />
      </div>
      <div ref={listRef} role="listbox" aria-label={ariaLabel} className="relative flex-1 min-h-0 overflow-y-auto pb-1">
        {bundled.length > 0 && <p role="presentation" className="label-xs px-3 pt-1 pb-1">{t('fontPicker.bundled')}</p>}
        {bundled.map((row, i) => renderRow(row, i))}
        {system.length > 0 && <p role="presentation" className="label-xs px-3 pt-3 pb-1">{t('fontPicker.installed')}</p>}
        {system.map((row, i) => renderRow(row, bundled.length + i))}
        {rows.length === 0 && <p className="px-3 py-2 text-xs text-subtle">{t('fontPicker.noMatch')}</p>}
      </div>
    </div>
  );

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={`${triggerClassName} cursor-pointer flex items-center gap-2.5 text-left`}
      >
        <span className={`flex-1 min-w-0 truncate${chosenMissing ? ' text-subtle' : ''}`}>{triggerText}</span>
        <ChevronDown size={12} className="flex-shrink-0 opacity-60" />
      </button>
      {open && createPortal(menu, document.body)}
    </>
  );
}
