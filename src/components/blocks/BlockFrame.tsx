import { useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { Eye, EyeOff, SlidersHorizontal } from '../../lib/emeraldIconSet';
import { useTranslation } from 'react-i18next';
import type { BlockGlyph as GlyphSource } from '../../lib/blocks/blockType';
import type { BlockDisplay } from '../../lib/blocks/display';
import AnchoredPopover from '../ui/AnchoredPopover';
import { EDITABLE_SELECTOR, editMenuOwns } from '../ui/EditContextMenu';
import { DATE_CALENDAR_SELECTOR } from '../ui/DateField';
import { DROPDOWN_MENU_SELECTOR } from '../ui/Dropdown';
import { HELP_NOTE_SELECTOR } from '../layout/settings/HelpTip';
import { opensMenu } from '../layout/tabs/tabPointer';
import BlockGlyph from './BlockGlyph';
import BlockTitleField from './BlockTitleField';

interface BlockFrameProps {
  isEditing: boolean;
  /** The block's own title, or `null`. Read mode shows it as a small heading above the block. */
  title: string | null;
  /** What the header calls the block: its own title, else its type's name. */
  name: string;
  icon: GlyphSource;
  /** What the type calls the block, as the title field's placeholder. */
  typeLabel: string;
  /** The block is itself running text: while nobody works on it, it shows no name (unless it has a title of its own). */
  isText: boolean;
  /** Editing: the block being worked on — on its surface, with the whole header. */
  active: boolean;
  /** Pressing or focusing the block makes it the one being worked on. */
  onActivate: () => void;
  /** Editing: the block stands as a slim line, and this says why ("hidden"); `null`: as itself. */
  slimReason: string | null;
  /** Hidden by the eye: gone in read mode, a slim line in edit mode. */
  hidden: boolean;
  /** How the block is shown (`blockDisplayOf`): written onto the shell for the styles. */
  display: BlockDisplay;
  /** While editing: the title is being set, in the header in place of the name. */
  renaming: boolean;
  onStartRename: () => void;
  /** The new title on Enter or leaving the field, `undefined` on Escape. */
  onRenamed: (title: string | undefined) => void;
  onToggleHidden: () => void;
  /** The header (or the slim line) was pressed: the stack drags the block from there. */
  onDragStart: (e: PointerEvent) => void;
  /** The block's menu (Duplicate, Remove …); `keyboard` when the menu key opened it. */
  onOpenMenu: (at: { x: number; y: number }, keyboard: boolean) => void;
  /** The content of the settings field (`BlockSettingsField`); `close` shuts it. */
  settings: (close: () => void) => ReactNode;
  children: ReactNode;
}

/** The popups a block's settings field opens into the page, counted as inside it. */
const SETTINGS_POPUPS = [DATE_CALENDAR_SELECTOR, DROPDOWN_MENU_SELECTOR, HELP_NOTE_SELECTOR].join(', ');

/** What a press on the header must not start a drag from: its own controls and the title field — not the name, which drags like the rest. */
const HEADER_CONTROL = 'button, input, a, [role="button"]:not(.block-header-name)';

/**
 * The shell around a block. Reading, it draws nothing: the blocks flow like
 * one page, a block's own title a small heading above it.
 *
 * Editing, every block keeps the room of a surface around it, and the block
 * being worked on (`active`: pressed or focused last, `BlockStack` holds which)
 * shows it — a quiet rounded surface mixed from the text colour — with its
 * header at the top: icon, name and the eye at the left, "Settings" at the
 * right; no box, border or shadow of its own. The other blocks show only
 * their name there, quietly; running text shows none. A double click on the
 * name (or Enter or F2 on it) sets the title in place; the whole header drags
 * the block. "Settings" opens the settings field under it (Escape, a click
 * outside or a second click close it). A right click anywhere on the block —
 * except in running text and fields, which keep their own menus — opens the
 * block's menu; so do the menu key and Shift+F10 on whatever in the block
 * holds the focus.
 *
 * A hidden block, or one kept out of the text, stands as a slim line instead
 * while editing, quieter: its name, the crossed-out eye where the header has
 * the open one, and why. Its content stays mounted, out of sight.
 *
 * The display choices go onto the shell as `data-align`, `data-size` and
 * `data-view`, only those the type offers; the read-mode styles place the
 * block by them (`.block-stack--read` in index.css), and the block's own view
 * may read them too.
 *
 * The content sits at the same place in the tree in both modes: if the
 * structure changed with the mode, React would remount the block, and a text
 * block would lose its editor along with unsaved input. For the same reason a
 * hidden block is hidden via CSS, not omitted, and the parts only one mode
 * shows are empty slots in the other.
 */
export default function BlockFrame({
  isEditing, title, name, icon, typeLabel, isText, active, onActivate, slimReason, hidden, display,
  renaming, onStartRename, onRenamed, onToggleHidden, onDragStart, onOpenMenu, settings, children,
}: BlockFrameProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  // React passes events up from the settings field, which is portalled out of the frame: only what is in it counts.
  const inFrame = (target: EventTarget) => !!frameRef.current?.contains(target as Node);
  const slim = isEditing && slimReason !== null;
  // A press in running text or a field makes the block active only once the button is released: the header
  // appearing above would otherwise move the text under the pointer, and the caret would land on another line.
  const pressing = useRef(false);
  const onPressStart = (e: PointerEvent) => {
    if (!isEditing || !inFrame(e.target)) return;
    if (!(e.target as Element).closest(EDITABLE_SELECTOR)) {
      onActivate();
      return;
    }
    // A right click there activates nothing, not even through the focus it brings: the header appearing
    // would move the text, and the menu event would land on the frame instead of the text's own menu.
    const activates = e.button === 0;
    pressing.current = true;
    // A drag of selected text ends in `pointercancel`, with no `pointerup`: either ends the press.
    const end = (ev: Event) => {
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      pressing.current = false;
      if (activates && ev.type === 'pointerup') onActivate();
    };
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
  };
  const className = [
    'block-frame',
    isEditing && 'block-frame--editing',
    isEditing && active && 'block-frame--active',
    slim && 'block-frame--slim',
    hidden && 'block-frame--hidden',
  ].filter(Boolean).join(' ');

  const startDrag = (e: PointerEvent) => {
    if (e.button !== 0 || !inFrame(e.target) || (e.target as Element).closest(HEADER_CONTROL)) return;
    onDragStart(e);
  };

  /** From the keyboard (the menu key, Shift+F10) the menu opens below what holds the focus, its first entry focused. */
  const openMenuBelow = (el: Element) => {
    const rect = el.getBoundingClientRect();
    onOpenMenu({ x: rect.left, y: rect.bottom }, true);
  };

  const openMenu = (e: MouseEvent) => {
    if (!isEditing || e.defaultPrevented || !inFrame(e.target) || editMenuOwns(e.target)) return;
    e.preventDefault();
    // The menu key arrives as button 0 without a modifier (as in `TabItem`); Ctrl+click on macOS is a pointer's.
    if (e.button !== 2 && !e.ctrlKey) openMenuBelow(e.target as Element);
    else onOpenMenu({ x: e.clientX, y: e.clientY }, false);
  };

  // macOS sends no `contextmenu` for these keys.
  const onMenuKey = (e: KeyboardEvent) => {
    if (!isEditing || !opensMenu(e.key, e.shiftKey) || !inFrame(e.target) || editMenuOwns(e.target)) return;
    e.preventDefault();
    openMenuBelow(e.target as Element);
  };

  // Kept while renaming: the title field has to stay until its blur commits.
  const showHeader = isEditing && (slim || active || renaming || !isText || title !== null);
  return (
    <div
      ref={frameRef}
      className={className}
      data-align={display.align}
      data-size={display.size}
      data-view={display.view}
      onPointerDownCapture={onPressStart}
      // Focus by keyboard; a press sees to itself.
      onFocus={(e) => { if (isEditing && !pressing.current && inFrame(e.target)) onActivate(); }}
      onContextMenu={openMenu}
      onKeyDown={onMenuKey}
    >
      {showHeader ? (
        <div className={slim ? 'block-slim' : active ? 'block-header' : 'block-header block-header--quiet'} onPointerDown={startDrag}>
          {slim ? (
            <SlimStart
              name={name}
              icon={icon}
              typeLabel={typeLabel}
              title={title}
              active={active}
              renaming={renaming}
              onRenamed={onRenamed}
              reason={slimReason ?? ''}
              hidden={hidden}
              onShow={onToggleHidden}
            />
          ) : (
            <HeaderStart
              name={name}
              icon={icon}
              typeLabel={typeLabel}
              title={title}
              active={active}
              renaming={renaming}
              onStartRename={onStartRename}
              onRenamed={onRenamed}
              onHide={onToggleHidden}
            />
          )}
          <span className="block-header-space" />
          {/* At the same place in both looks: a setting that turns the block into a slim line or back keeps the field open. */}
          {active ? <SettingsButton settings={settings} /> : null}
        </div>
      ) : null}
      {!isEditing && title ? <div className="block-name block-title">{title}</div> : null}
      <div className="block-frame-body">{children}</div>
    </div>
  );
}

/**
 * "Settings" at the right of the header and the slim line, and the field it
 * opens under itself. Opened by Enter or Space, the focus moves to the
 * field's first control (the field is portalled, Tab would not reach it);
 * Escape closes it and gives the focus back to the button.
 */
function SettingsButton({ settings }: { settings: (close: () => void) => ReactNode }) {
  const { t } = useTranslation();
  const byKeyboard = useRef(false);
  return (
    <AnchoredPopover
      align="right"
      wrapperClassName="relative flex-shrink-0"
      className="block-settings-popover"
      // The field may hold what opens a popup of its own: a date field's
      // calendar, a menu, the note behind a "?".
      inside={SETTINGS_POPUPS}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          className="block-header-btn"
          aria-expanded={open}
          aria-haspopup="dialog"
          // `detail` is 0 for Enter and Space.
          onClick={(e) => { byKeyboard.current = e.detail === 0; toggle(); }}
        >
          <SlidersHorizontal size={14} />
          <span>{t('blocks.settingsButton')}</span>
        </button>
      )}
    >
      {(close) => <FocusFirst when={byKeyboard.current}>{settings(close)}</FocusFirst>}
    </AnchoredPopover>
  );
}

/**
 * Its content; `when` asked to, its first control is marked to take the focus
 * once the popover is placed (`data-autofocus`, `useMenuPosition`: a control
 * still hidden for measuring cannot take it).
 */
function FocusFirst({ when, children }: { when: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (when) ref.current?.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]')?.setAttribute('data-autofocus', '');
    // Only on mount: the field opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref}>{children}</div>;
}

/**
 * The left of a block's header while editing: icon, name, eye. The same slots
 * in both states, so the name keeps its element between the two presses of a
 * double click that makes the block the active one on its first press.
 */
function HeaderStart({
  name, icon, typeLabel, title, active, renaming, onStartRename, onRenamed, onHide,
}: {
  name: string;
  icon: GlyphSource;
  typeLabel: string;
  title: string | null;
  active: boolean;
  renaming: boolean;
  onStartRename: () => void;
  onRenamed: (title: string | undefined) => void;
  onHide: () => void;
}) {
  const { t } = useTranslation();
  const onNameKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== 'F2') return;
    e.preventDefault();
    onStartRename();
  };
  return (
    <>
      {active ? <BlockGlyph icon={icon} size={14} /> : null}
      {renaming ? (
        <BlockTitleField title={title} placeholder={typeLabel} onDone={onRenamed} className="block-header-name block-title-field selectable" />
      ) : (
        <span
          className="block-header-name"
          // Focusable only while active: the quiet names are no stops on the way through the page.
          tabIndex={active ? 0 : undefined}
          role={active ? 'button' : undefined}
          aria-label={active ? `${name} · ${t('blocks.renameHint')}` : undefined}
          title={active ? t('blocks.renameHint') : undefined}
          onDoubleClick={onStartRename}
          onKeyDown={active ? onNameKey : undefined}
        >
          {name}
        </span>
      )}
      {active ? (
        <button type="button" className="block-header-btn block-header-eye" onClick={onHide} title={t('blocks.hide')} aria-label={t('blocks.hide')}>
          <Eye size={14} />
        </button>
      ) : null}
    </>
  );
}

/**
 * The left of a slim line — a hidden block, or one kept out of the text, while
 * editing: the header's slots (icon while worked on, name, eye), the eye
 * crossed out, then why. Hiding a block therefore leaves the eye where it was.
 */
function SlimStart({ name, icon, typeLabel, title, active, renaming, onRenamed, reason, hidden, onShow }: {
  name: string;
  icon: GlyphSource;
  typeLabel: string;
  title: string | null;
  active: boolean;
  /** "Title …" from the settings field: the name becomes the title field, as in the header. */
  renaming: boolean;
  onRenamed: (title: string | undefined) => void;
  reason: string;
  /** Hidden by the eye: the eye shows it again. Kept out of the text, the eye is only a mark — its settings say where it shows. */
  hidden: boolean;
  onShow: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {active ? <BlockGlyph icon={icon} size={14} /> : null}
      {renaming ? (
        <BlockTitleField title={title} placeholder={typeLabel} onDone={onRenamed} className="block-header-name block-title-field selectable" />
      ) : (
        <span className="block-slim-name">{name}</span>
      )}
      {hidden ? (
        <button type="button" className="block-header-btn block-header-eye" onClick={onShow} title={t('blocks.show')} aria-label={t('blocks.show')}>
          <EyeOff size={14} />
        </button>
      ) : (
        <span className="block-slim-mark" aria-hidden="true"><EyeOff size={14} /></span>
      )}
      <span className="block-slim-label">{reason}</span>
    </>
  );
}
