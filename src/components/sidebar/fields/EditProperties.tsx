import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ImagePlus, PenTool, Plus, Smile, X } from '../../../lib/emeraldIconSet';
import Dropdown, { type DropdownOption } from '../../ui/Dropdown';
import ContextMenu, { type ContextMenuEntry } from '../../ui/ContextMenu';
import EmojiPicker from '../../ui/EmojiPicker';
import { ACCEPTED_IMAGE_MIME, isImageIcon } from '../../../lib/helpers';
import { iconSrc } from '../../../lib/icons';
import { readIconFile } from '../../../lib/imageLimits';
import { reportImageError } from '../../../store/imageNoticeStore';
import { RowIcon } from './SidebarSection';
import IconCropDialog from './IconCropDialog';
import FromBlockMark from '../../ui/FromBlockMark';
import ViewSymbolPicker from '../../ui/ViewSymbolPicker';
import { viewSymbol } from '../../../lib/viewSymbols';

/**
 * The building blocks of the edit sidebar, the counterpart to
 * `SidebarPropertyRow` of the read view. The same row (icon, name, value on the
 * right, indented the same), except that here the value is a control: a
 * value button with a menu, a medium with a preview, or the type segments.
 *
 * The body around it is `EditSidebarBody`; the sections are the same
 * `SidebarSection`s as when reading, including their remembered open/closed state.
 */

/** The side column of an `ItemWindow` while editing; spacing as in an entry's properties. */
export function EditSidebarBody({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-5">{children}</div>;
}

/**
 * A property when editing: icon and name on the left (never truncated), the
 * control on the right. 36px tall so that a 28px value button has room.
 */
export function EditPropertyRow({ icon, label, fill = false, children }: {
  icon: ReactNode;
  label: string;
  /** The control takes the rest of the row instead of sitting at its right end (an entry's category). */
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5 h-9 pl-[9px] pr-3 text-[13px] min-w-0">
      <RowIcon>{icon}</RowIcon>
      <span className="sidebar-prop-label flex-none whitespace-nowrap">{label}</span>
      <div className={`${fill ? 'flex-1' : 'ml-auto'} min-w-0 flex justify-end pl-2`}>{children}</div>
    </div>
  );
}

/**
 * The value of a choice property (category): value button with
 * chevron, the menu portalled and right-aligned. `muted` for "None".
 */
export function PropertySelect<T extends string>({ value, options, onChange, text, muted = false, ariaLabel, fill = false, align = 'right', buttonClassName = '' }: {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  /** What the button shows, usually the emoji and name of the chosen option. */
  text: string;
  muted?: boolean;
  ariaLabel: string;
  /** Fills its row (`EditPropertyRow` with `fill`), the chevron at the far end. */
  fill?: boolean;
  /** Which edge of the button the menu lines up with. */
  align?: 'left' | 'right';
  /** Added to the button's classes (the entry's head sizes it to its line). */
  buttonClassName?: string;
}) {
  return (
    <Dropdown
      className={fill ? 'flex-1 min-w-0' : undefined}
      value={value}
      options={options}
      onChange={onChange}
      align={align}
      portal
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${ariaLabel}: ${text}`}
          title={text}
          className={`prop-value-btn${fill ? ' prop-value-btn--fill' : ''}${muted ? ' prop-value-btn--muted' : ''}${buttonClassName ? ` ${buttonClassName}` : ''}`}
        >
          <span className="min-w-0 truncate">{text}</span>
          <ChevronDown size={14} />
        </button>
      )}
    />
  );
}

/** The preview in the media button: a line symbol, the icon picture as a thumbnail (20×18) or the emoji. */
function MediaPreview({ value }: { value: string }) {
  const Symbol = viewSymbol(value);
  if (Symbol) return <span className="px-0.5 inline-flex"><Symbol size={16} /></span>;
  return isImageIcon(value)
    ? <img src={iconSrc(value)} alt="" className="prop-value-thumb w-5" />
    : <span className="text-sm leading-none px-0.5">{value}</span>;
}

/**
 * An icon as a property: the button shows only the preview (no chevron), or
 * "+ Add" when empty. A click opens the icon menu (`IconPicker`).
 *
 * `suggested` is what a block of the entry suggests (interface 3): shown,
 * marked as the block's, while the user has set nothing — choosing one of
 * their own takes its place. A `fixed` one may not be overridden: it stands
 * whatever the user set, without a menu.
 */
export function MediaPropertyRow({ rowIcon, label, value, onChange, onRemove, fallback, suggested, symbols = false }: {
  rowIcon: ReactNode;
  label: string;
  /** What a block suggests while the user has set nothing; a `fixed` one leaves nothing to choose. */
  suggested?: { value: string; blockName: string; fixed: boolean } | null;
} & IconPickerChoice) {
  const { t } = useTranslation();
  return (
    <EditPropertyRow icon={rowIcon} label={label}>
      {suggested?.fixed ? (
        // The block's value stands: shown, marked, nothing to choose — sized like `.prop-value-btn--media`, without its hover.
        <span className="inline-flex items-center gap-1.5 h-7 px-1">
          <MediaPreview value={suggested.value} />
          <FromBlockMark name={suggested.blockName} fixed />
        </span>
      ) : (
        <IconPicker
          label={label}
          value={value}
          onChange={onChange}
          onRemove={onRemove}
          fallback={fallback}
          symbols={symbols}
          align="right"
          button={({ open, expanded }) => (
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={expanded}
              aria-label={label}
              title={label}
              className={`prop-value-btn${value || suggested ? ' prop-value-btn--media' : ' prop-value-btn--muted'}`}
              onClick={open}
            >
              {value ? <MediaPreview value={value} /> : suggested ? (
                <>
                  <MediaPreview value={suggested.value} />
                  <FromBlockMark name={suggested.blockName} />
                </>
              ) : (
                <>
                  <Plus size={14} />
                  <span className="min-w-0 truncate">{t('properties.add')}</span>
                </>
              )}
            </button>
          )}
        />
      )}
    </EditPropertyRow>
  );
}

/** What an icon picker chooses from and writes to. */
interface IconPickerChoice {
  value?: string | null;
  onChange: (value: string) => void;
  onRemove?: () => void;
  /** The default icon that "Remove" resets to (instead of `onRemove`). */
  fallback?: string;
  /** The views' line symbols (`ViewSymbolPicker`) first, as the views' icon does everywhere. */
  symbols?: boolean;
}

/**
 * The one way to choose an icon: a click on the place's own `button` opens a
 * menu — the line symbols (with `symbols`), choose image (cut to a square
 * first, `IconCropDialog`), emoji, and Remove. Used by the properties' icon
 * row, a page's head (`PageHeadIcon`) and the rail's groups (`RailSettings`).
 *
 * With `fallback`, "Remove" resets to this icon instead of to nothing and
 * is absent while it already applies: a custom block and a template always
 * carry an icon.
 */
export function IconPicker({ label, value, onChange, onRemove, fallback, symbols = false, extraActions = [], align, button }: IconPickerChoice & {
  label: string;
  /** More of the menu, before "Remove" (a view's colour in its head). */
  extraActions?: ContextMenuEntry[];
  /** Which edge of the button the menu and the pickers line up with. */
  align: 'left' | 'right';
  /** The place's trigger; `open` opens the menu under it. */
  button: (props: { open: (e: MouseEvent<HTMLElement>) => void; expanded: boolean }) => ReactNode;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; toggleEmoji: () => void; toggleSymbol?: () => void } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // A chosen icon picture waits here until it is cut to a square or the cut is cancelled.
  const [cropping, setCropping] = useState<string | null>(null);

  const showNotice = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 2500);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const next = await readIconFile(file);
      // `null`: a rejected format (SVG too); say so.
      if (!next) { showNotice(t('common.unsupportedImageFormat')); return; }
      // Cut to a square first.
      setCropping(next);
    } catch (err) {
      // Better to set nothing than an empty image: the previous value is better than none.
      reportImageError(err, 'icon');
    }
  };

  const pickFile = () => inputRef.current?.click();
  const remove = fallback !== undefined
    ? (value === fallback ? undefined : () => onChange(fallback))
    : (value ? onRemove : undefined);

  const actions = (toggleEmoji: () => void, toggleSymbol?: () => void): ContextMenuEntry[] => [
    ...(toggleSymbol ? [{ label: t('properties.symbol'), icon: <PenTool size={12} />, onClick: toggleSymbol }] : []),
    { label: t('properties.chooseImage'), icon: <ImagePlus size={12} />, onClick: pickFile },
    { label: t('properties.emoji'), icon: <Smile size={12} />, onClick: toggleEmoji },
    ...extraActions,
    ...(remove ? [{ label: t('properties.remove'), icon: <X size={12} />, onClick: remove, danger: true }] : []),
  ];

  const trigger = (toggleEmoji: () => void, toggleSymbol?: () => void) => button({
    expanded: menu !== null,
    open: (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      setMenu({ x: align === 'right' ? r.right : r.left, y: r.bottom + 4, toggleEmoji, toggleSymbol });
    },
  });

  const emoji = (toggleSymbol?: () => void) => (
    <EmojiPicker
      value={value && !isImageIcon(value) && !viewSymbol(value) ? value : ''}
      onChange={onChange}
      align={align}
      wrapperClassName="relative min-w-0"
      trigger={({ toggle }) => trigger(toggle, toggleSymbol)}
    />
  );

  return (
    <>
      <input ref={inputRef} type="file" accept={ACCEPTED_IMAGE_MIME} className="hidden" onChange={handleUpload} aria-label={label} />
      {symbols ? (
        <ViewSymbolPicker
          value={value ?? ''}
          onChange={onChange}
          align={align}
          wrapperClassName="relative min-w-0"
          trigger={({ toggle }) => emoji(toggle)}
        />
      ) : emoji()}
      {notice && <p className="pl-[9px] pr-3 text-xs text-danger">{notice}</p>}
      {cropping && (
        <IconCropDialog
          key={cropping}
          src={cropping}
          onApply={(icon) => { setCropping(null); onChange(icon); }}
          onCancel={() => setCropping(null)}
          onUnreadable={() => showNotice(t('common.unsupportedImageFormat'))}
        />
      )}
      {menu && <ContextMenu align={align} minWidth={120} x={menu.x} y={menu.y} actions={actions(menu.toggleEmoji, menu.toggleSymbol)} onClose={() => setMenu(null)} />}
    </>
  );
}
