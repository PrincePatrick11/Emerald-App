import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ImagePlus, PenTool, Plus, Smile, X } from 'lucide-react';
import Dropdown, { type DropdownOption } from '../../ui/Dropdown';
import ContextMenu, { type ContextMenuAction } from '../../ui/ContextMenu';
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
export function PropertySelect<T extends string>({ value, options, onChange, text, muted = false, ariaLabel, fill = false }: {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  /** What the button shows, usually the emoji and name of the chosen option. */
  text: string;
  muted?: boolean;
  ariaLabel: string;
  /** Fills its row (`EditPropertyRow` with `fill`), the chevron at the far end. */
  fill?: boolean;
}) {
  return (
    <Dropdown
      className={fill ? 'flex-1 min-w-0' : undefined}
      value={value}
      options={options}
      onChange={onChange}
      align="right"
      portal
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${ariaLabel}: ${text}`}
          title={text}
          className={`prop-value-btn${fill ? ' prop-value-btn--fill' : ''}${muted ? ' prop-value-btn--muted' : ''}`}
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
 * "+ Add" when empty. A click opens a menu: choose image, emoji, and Remove.
 *
 * With `fallback`, "Remove" resets to this icon instead of to nothing and
 * is absent while it already applies: a custom block and a template always
 * carry an icon.
 *
 * `suggested` is what a block of the entry suggests (interface 3): shown,
 * marked as the block's, while the user has set nothing — choosing one of
 * their own takes its place. A `fixed` one may not be overridden: it stands
 * whatever the user set, without a menu.
 *
 * `symbols` offers the views' line symbols (`ViewSymbolPicker`) first, as
 * the views' icon does everywhere.
 */
export function MediaPropertyRow({ rowIcon, label, value, onChange, onRemove, fallback, suggested, symbols = false }: {
  rowIcon: ReactNode;
  label: string;
  value?: string | null;
  onChange: (value: string) => void;
  onRemove?: () => void;
  /** The default icon that "Remove" resets to (instead of `onRemove`). */
  fallback?: string;
  suggested?: { value: string; blockName: string; fixed: boolean } | null;
  symbols?: boolean;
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

  const actions = (toggleEmoji: () => void, toggleSymbol?: () => void): ContextMenuAction[] => [
    ...(toggleSymbol ? [{ label: t('properties.symbol'), icon: <PenTool size={12} />, onClick: toggleSymbol }] : []),
    { label: t('properties.chooseImage'), icon: <ImagePlus size={12} />, onClick: pickFile },
    { label: t('properties.emoji'), icon: <Smile size={12} />, onClick: toggleEmoji },
    ...(remove ? [{ label: t('properties.remove'), icon: <X size={12} />, onClick: remove, danger: true }] : []),
  ];

  const button = (toggleEmoji: () => void, toggleSymbol?: () => void) => (
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={menu !== null}
      aria-label={label}
      title={label}
      className={`prop-value-btn${value || suggested ? ' prop-value-btn--media' : ' prop-value-btn--muted'}`}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setMenu({ x: r.right, y: r.bottom + 4, toggleEmoji, toggleSymbol });
      }}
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
  );

  return (
    <>
      <EditPropertyRow icon={rowIcon} label={label}>
        {suggested?.fixed ? (
          // The block's value stands: shown, marked, nothing to choose — sized like `.prop-value-btn--media`, without its hover.
          <span className="inline-flex items-center gap-1.5 h-7 px-1">
            <MediaPreview value={suggested.value} />
            <FromBlockMark name={suggested.blockName} fixed />
          </span>
        ) : (
          <>
            <input ref={inputRef} type="file" accept={ACCEPTED_IMAGE_MIME} className="hidden" onChange={handleUpload} />
            {(() => {
              const emoji = (toggleSymbol?: () => void) => (
                <EmojiPicker
                  value={value && !isImageIcon(value) && !viewSymbol(value) ? value : ''}
                  onChange={onChange}
                  align="right"
                  wrapperClassName="relative min-w-0"
                  trigger={({ toggle }) => button(toggle, toggleSymbol)}
                />
              );
              return symbols ? (
                <ViewSymbolPicker
                  value={value ?? ''}
                  onChange={onChange}
                  align="right"
                  wrapperClassName="relative min-w-0"
                  trigger={({ toggle }) => emoji(toggle)}
                />
              ) : emoji();
            })()}
          </>
        )}
      </EditPropertyRow>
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
      {menu && <ContextMenu align="right" minWidth={120} x={menu.x} y={menu.y} actions={actions(menu.toggleEmoji, menu.toggleSymbol)} onClose={() => setMenu(null)} />}
    </>
  );
}
