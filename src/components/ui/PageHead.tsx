import type { ReactNode } from 'react';
import { Check, Plus, Smile } from '../../lib/emeraldIconSet';
import type { ContextMenuEntry } from './ContextMenu';
import { isImeComposing } from '../../lib/helpers';
import { ENTRY_TITLE_INPUT_CLASSES } from './EntryDetailFrame';
import { IconPicker } from '../sidebar/fields/EditProperties';
import UnsavedDot from './UnsavedDot';

/**
 * The head of a page, built like an entry's (Z46, Z56): the icon field at the
 * left, as tall as the title and the line under it together; beside it the
 * title and that line (`sub`); below them what the page adds (the tags, an
 * entry's tasks) as `children`. The entry, a template, a custom block, a view
 * and the picture window share it, so the icon field, the title and the line
 * have the same measures everywhere.
 *
 * `isEditing` gives the icon its square and the line its fields' gap; reading,
 * the icon stands free and the line is quiet text. `unsaved` puts the dot for
 * unsaved changes (`UnsavedDot`) beside the title — only for the picture
 * window, which has neither a tab nor "Done" to carry it.
 */
export default function PageHead({ isEditing, icon, title, sub, unsaved = false, children }: {
  isEditing: boolean;
  /** The icon field: `PageHeadIcon`, or a glyph in `.entry-head-icon`; none for a head of name and line only (the picture window). */
  icon?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  /** The dot in the head, for a page with neither tab nor "Done" (the picture window). */
  unsaved?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`entry-head${isEditing ? ' entry-head--edit' : ''}`}>
      <div className="entry-head-main">
        {icon}
        <div className="entry-head-text">
          <div className="entry-head-title-row">
            {title}
            {unsaved && <UnsavedDot />}
          </div>
          {sub}
        </div>
      </div>
      {children}
    </div>
  );
}

/** The title as an input, in the entry's size. */
export function PageHeadTitle({ value, onChange, placeholder, ariaLabel, autoFocus, onEnter }: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  /** Enter in the field (a window that saves with it). */
  onEnter?: () => void;
}) {
  return (
    <input
      autoFocus={autoFocus}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onEnter ? (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); onEnter(); } } : undefined}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={`${ENTRY_TITLE_INPUT_CLASSES} entry-head-title`}
    />
  );
}

/** The line under the title: quiet text, or (`fields`) controls of its height side by side. */
export function PageHeadSub({ fields = false, children }: { fields?: boolean; children: ReactNode }) {
  return <div className={`entry-head-sub${fields ? ' entry-head-sub--edit' : ''}`}>{children}</div>;
}

/** The row under the head's main part: tags, chips, "+ Tag". */
export function PageHeadTags({ children }: { children: ReactNode }) {
  return <div className="entry-head-tags">{children}</div>;
}

/**
 * The icon field while editing: a square that opens the icon menu
 * (`IconPicker`), the glyph in it, a quiet placeholder without one. `glyph`
 * is what the page shows for its value; `extraActions` come before "Remove"
 * (a view's colour). `tone` tints the square (a view's colour).
 */
export function PageHeadIcon({
  label, title, glyph, value, onChange, onRemove, fallback, symbols, extraActions, tone,
}: {
  label: string;
  title?: string;
  glyph: ReactNode;
  value?: string | null;
  onChange: (value: string) => void;
  onRemove?: () => void;
  fallback?: string;
  symbols?: boolean;
  extraActions?: ContextMenuEntry[];
  tone?: string | null;
}) {
  return (
    <IconPicker
      label={label}
      value={value}
      onChange={onChange}
      onRemove={onRemove}
      fallback={fallback}
      symbols={symbols}
      extraActions={extraActions}
      align="left"
      button={({ open, expanded }) => (
        <button
          type="button"
          className={`entry-head-icon entry-head-icon--edit${tone ? ' entry-head-icon--tone' : ''}`}
          style={tone ? { color: tone, ['--head-icon-tone' as string]: tone } : undefined}
          aria-haspopup="menu"
          aria-expanded={expanded}
          aria-label={label}
          title={title ?? label}
          onClick={open}
        >
          {glyph ?? <Smile size={16} className="entry-head-icon-placeholder" />}
        </button>
      )}
    />
  );
}

/**
 * A switch as a chip in the head's line (a custom block's "Hide empty", a
 * view's "In the rail"): on, a tick on the chosen fill; off, a dashed edge
 * with "+". The full wording as its tooltip. `disabled` (the start view,
 * which cannot be given up) still shows its state.
 */
export function HeadToggleChip({ label, checked, onChange, title, disabled = false }: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      className={`head-toggle-chip${checked ? ' head-toggle-chip--on' : ''}`}
      title={title ?? label}
      onClick={() => { if (!disabled) onChange(!checked); }}
    >
      {checked ? <Check size={12} strokeWidth={2.4} /> : <Plus size={12} />}
      <span className="truncate">{label}</span>
    </button>
  );
}

/** "+ Tag", "+ Category" — a quiet pill of the chips' height that adds something. */
export function HeadAddPill({ label, onClick, expanded, haspopup }: {
  label: string;
  onClick: () => void;
  expanded?: boolean;
  /** What it opens, where it opens a menu ("+ Category"). */
  haspopup?: 'listbox' | 'menu';
}) {
  return (
    <button type="button" className="head-add-pill" onClick={onClick} aria-haspopup={haspopup} aria-expanded={expanded}>
      <Plus size={12} />
      <span>{label}</span>
    </button>
  );
}
