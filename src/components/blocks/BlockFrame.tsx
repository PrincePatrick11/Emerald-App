import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { GripVertical, MoreHorizontal, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BlockDisplay } from '../../lib/blocks/display';
import BlockTitleField from './BlockTitleField';

interface BlockFrameProps {
  isEditing: boolean;
  /** The block's own title, or `null`: then there is no heading. */
  title: string | null;
  /** While editing: the title is being set, in place of the heading. */
  renaming: boolean;
  /** The new title on Enter or leaving the field, `undefined` on Escape. */
  onRenamed: (title: string | undefined) => void;
  /** What the type calls the block, as the title field's placeholder. */
  typeLabel: string;
  /** Hidden: gone in read mode, greyed out in edit mode. */
  hidden: boolean;
  /** How the block is shown (`blockDisplayOf`): written onto the shell for the styles. */
  display: BlockDisplay;
  onAdd: (e: MouseEvent) => void;
  onGripPointerDown: (e: PointerEvent) => void;
  /** The floating bar (`BlockToolbar`), shown while editing only. */
  toolbar?: ReactNode;
  children: ReactNode;
}

/** Closes the bar that is open — there is never more than one, across all blocks. */
let closeOpenBar: (() => void) | null = null;

/**
 * The shell around a block. It draws no box in either mode: the blocks flow
 * like one page, a block's own title — where it has one — a small heading
 * above it. While editing, hovering or focusing a block brings up "+" (add a
 * block below) and the handle at its left edge, and at its top right a small
 * "⋯" button; a click on it unfolds the floating bar in its place (closed by
 * Escape, a click outside, or another block's bar opening). None of it takes
 * room, so nothing moves.
 *
 * The display choices go onto the shell as `data-align`, `data-size` and
 * `data-view`, only those the type offers; the read-mode styles place the
 * block by them (`.block-stack--read` in index.css), and the block's own view
 * may read them too.
 *
 * The content sits at the same place in the tree in both modes: if the
 * structure changed with the mode, React would remount the block, and a text
 * block would lose its editor along with unsaved input. For the same reason a
 * hidden block is hidden via CSS in read mode, not omitted, and the parts only
 * editing shows are empty slots while reading.
 */
export default function BlockFrame({
  isEditing, title, renaming, onRenamed, typeLabel, hidden, display, onAdd, onGripPointerDown, toolbar, children,
}: BlockFrameProps) {
  const { t } = useTranslation();
  const frameRef = useRef<HTMLDivElement>(null);
  // `null`: above the block. A number: inside it, that far down from its top —
  // 0, or where the visible area starts when the block's top has scrolled away.
  const [barInset, setBarInset] = useState<number | null>(null);
  // Decided whenever the bar comes up (pointer in, focus in) and again while it is up and the page scrolls.
  const placeBar = () => {
    if (!isEditing || !frameRef.current) return;
    const inset = barPlace(frameRef.current);
    setBarInset((was) => (was === inset ? was : inset));
  };
  useEffect(() => {
    const frame = frameRef.current;
    if (!isEditing || !frame) return;
    const isUp = () => frame.matches(':hover, :focus-within, .block-frame--bar-open');
    if (isUp()) placeBar();
    const onScroll = () => { if (isUp()) placeBar(); };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
    // `placeBar` reads only the ref and `isEditing`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing]);
  const [barOpen, setBarOpen] = useState(false);
  // Who gets the focus once the bar has (un)folded: the bar after a keyboard opening, the button after Escape from the bar.
  const focusNext = useRef<'bar' | 'toggle' | null>(null);
  const open = isEditing && barOpen && !!toolbar;
  // Before the paint: the open bar is taller than the button, so it may need the other place.
  useLayoutEffect(() => { if (open) placeBar(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const frame = frameRef.current;
    const close = () => setBarOpen(false);
    closeOpenBar?.();
    closeOpenBar = close;
    // Not `useOutsideClick`: it listens for `mousedown`, which the handle's drag (`preventDefault` on
    // `pointerdown`) never sends; and Escape returns the focus to "⋯" only from inside the bar, so
    // Escape while typing in the block leaves the caret where it is.
    const onPointerDown = (e: globalThis.PointerEvent) => {
      if (!frame?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // A floating area around closes on Escape too, unless the key is marked handled.
      e.preventDefault();
      const inBar = !!frame?.querySelector(':scope > .block-toolbar')?.contains(document.activeElement);
      close();
      if (inBar) focusNext.current = 'toggle';
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKey, true);
      if (closeOpenBar === close) closeOpenBar = null;
    };
    // `placeBar` reads only the ref and `isEditing`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useLayoutEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    const frame = frameRef.current;
    if (target === 'bar' && open) frame?.querySelector<HTMLElement>(':scope > .block-toolbar button')?.focus();
    if (target === 'toggle' && !open) frame?.querySelector<HTMLElement>(':scope > .block-bar-toggle')?.focus();
  }, [open]);
  // Leaving edit mode folds the bar away.
  useEffect(() => { if (!isEditing) setBarOpen(false); }, [isEditing]);
  const className = [
    'block-frame',
    open && 'block-frame--bar-open',
    isEditing && 'block-frame--editing',
    hidden && 'block-frame--hidden',
  ].filter(Boolean).join(' ');

  return (
    <div
      ref={frameRef}
      className={className}
      data-align={display.align}
      data-size={display.size}
      data-view={display.view}
      data-bar-inside={isEditing && barInset !== null ? '' : undefined}
      style={isEditing && barInset ? { '--block-bar-top': `${barInset}px` } as CSSProperties : undefined}
      onPointerEnter={placeBar}
      // Again after the next paint: focusing a text block brings the sticky text toolbar up only then.
      onFocus={() => { placeBar(); requestAnimationFrame(placeBar); }}
    >
      {isEditing ? (
        <div className="block-gutter">
          <button type="button" className="block-gutter-btn" onClick={onAdd} title={t('blocks.add')} aria-label={t('blocks.add')}>
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="block-gutter-btn block-gutter-grip"
            onPointerDown={onGripPointerDown}
            title={t('blocks.dragToMove')}
            aria-label={t('blocks.dragToMove')}
          >
            <GripVertical size={14} />
          </button>
        </div>
      ) : null}
      {open ? toolbar : null}
      {isEditing && toolbar && !open ? (
        <button
          type="button"
          className="block-bar-toggle"
          aria-expanded={false}
          // The button is replaced by the bar, so it must not take the focus from the text on the way.
          onMouseDown={(e) => e.preventDefault()}
          // `detail` is 0 for Enter and Space: only then the focus moves into the bar, so a click keeps the caret in the text.
          onClick={(e) => { if (e.detail === 0) focusNext.current = 'bar'; setBarOpen(true); }}
          title={t('blocks.settings')}
          aria-label={t('blocks.settings')}
        >
          <MoreHorizontal size={14} />
        </button>
      ) : null}
      {isEditing && renaming
        ? <BlockTitleField title={title} placeholder={typeLabel} onDone={onRenamed} className="label-xs block-title block-title-field selectable" />
        : title ? <div className="label-xs block-title">{title}</div> : null}
      <div className="block-frame-body">{children}</div>
    </div>
  );
}

/**
 * Where the floating bar goes: `null` — above the block, where there is room;
 * else inside it, the number of pixels down from its top: 0, or as far as the
 * visible area starts when the block's top has scrolled under it (never past
 * the block's end). The visible area ends at what stays at the top of the
 * scroll area — the stack's sticky text toolbar — or at the scroll area's top
 * edge. Knows the stack's layout: `.block-stack-toolbar` is a sibling of
 * `.block-stack` (`BlockStack`), and the bar is the frame's own `.block-toolbar` (or, folded, its `.block-bar-toggle`).
 */
function barPlace(frame: HTMLElement): number | null {
  const bar = frame.querySelector<HTMLElement>(':scope > :is(.block-toolbar, .block-bar-toggle)');
  if (!bar) return null;
  const rect = frame.getBoundingClientRect();
  let limit = -Infinity;
  for (let el = frame.parentElement; el; el = el.parentElement) {
    // The scroll area clips what lies above its top edge whether or not it scrolls right now.
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY)) {
      limit = el.getBoundingClientRect().top;
      break;
    }
  }
  const stackToolbar = frame.closest('.block-stack')?.parentElement?.querySelector(':scope > .block-stack-toolbar');
  if (stackToolbar) limit = Math.max(limit, stackToolbar.getBoundingClientRect().bottom);
  if (rect.top - bar.offsetHeight >= limit) return null;
  return Math.round(Math.max(0, Math.min(limit - rect.top, rect.height - bar.offsetHeight)));
}
