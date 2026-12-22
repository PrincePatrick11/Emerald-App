import { Fragment, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { CheckSquare, Square } from '../../lib/emeraldIconSet';
import { openInNewTab, showInArea } from '../../store/tabStore';
import { useAreaId } from '../layout/areas/AreaContext';
import { isImageIcon } from '../../lib/helpers';
import { middleClickHandlers } from '../../lib/mouseButtons';
import { iconSrc } from '../../lib/icons';
import type { ActiveView } from '../../types';

/** The one row of every view: 44px, whatever it holds. */
export const ROW_GEOMETRY_CLASS = 'w-full text-left flex items-center gap-3 px-4 h-11';

/** `group` for the hover details in a row's content. */
const ROW_CLASS = `panel-interactive ${ROW_GEOMETRY_CLASS} group`;

/** Frame per presentation; the card's `w-full` is for the grid cell. */
const LAYOUT_CLASS: Record<ListItemLayout, string> = {
  row: ROW_CLASS,
  // A column from the top: a button centres its content, and cards of one
  // grid row stretch to the tallest — a shorter one would sit lower.
  card: 'panel-interactive w-full text-left px-4 py-4 flex flex-col justify-start',
};

type ListItemLayout = 'row' | 'card';

type ListItemTarget =
  /** Where click (this tab) and middle click (new tab) lead. */
  | { view: ActiveView; onOpen?: undefined }
  /** What a click does instead, for items that open a dialog rather than a
   *  page (a category, a picture, a symbol); no middle click then. */
  | { view?: undefined; onOpen: () => void };

type ListItemProps = ListItemTarget & {
  layout: ListItemLayout;
  onContextMenu?: (event: MouseEvent) => void;
  /** Rename in place: the same frame as a plain `div`, without
   *  click, middle click and context menu; the input field inside it (`RenameField`)
   *  should receive clicks, not the navigation. `view` is then unused. */
  editing?: boolean;
  /** A list with a multi-selection (`useListSelection`). */
  select?: ListItemSelect;
  children: ReactNode;
};

/** An item of a list that can select several. */
export interface ListItemSelect {
  /** The list is in its selection mode: the box shows. */
  showBox: boolean;
  selected: boolean;
  /** `true` if the click went to the selection; `false` opens the item as usual. */
  onClick: (event: MouseEvent) => boolean;
}

/** The tick box of a selectable item: what it shows, not a control of its own. Unticked it takes the colour around it. */
export function SelectBox({ selected }: { selected: boolean }) {
  return selected
    ? <CheckSquare size={14} className="text-accent flex-shrink-0" aria-hidden />
    : <Square size={14} className="flex-shrink-0" aria-hidden />;
}

/**
 * A clickable entry on a view, in a `panel-interactive` frame. A click opens
 * `view` in the list's own area, in the same tab (Back returns to the list);
 * a middle click opens a new tab there, or in the main area if this area is
 * locked. With `onOpen` instead of `view`, a click runs that. The content is
 * `RowContent` or `CardContent`.
 */
export default function ListItem({ view, onOpen, layout, onContextMenu, editing, select, children }: ListItemProps) {
  const areaId = useAreaId();

  if (editing) return <div className={LAYOUT_CLASS[layout]}>{children}</div>;

  const card = layout === 'card';
  const box = select?.showBox && (
    <span className={card ? 'list-item-select-box text-subtle' : 'flex text-subtle'}><SelectBox selected={select.selected} /></span>
  );
  const className = [LAYOUT_CLASS[layout], select?.showBox && card && 'relative', select?.selected && 'row-selected'].filter(Boolean).join(' ');
  return (
    <button
      onClick={(event) => {
        if (select?.onClick(event)) return;
        if (view) showInArea(view, areaId); else onOpen?.();
      }}
      // Shift + click picks a range: no text selection along the way.
      onMouseDown={select ? (event) => { if (event.shiftKey) event.preventDefault(); } : undefined}
      {...(view && middleClickHandlers(() => openInNewTab(view, { area: areaId })))}
      onContextMenu={onContextMenu}
      aria-pressed={select?.showBox ? select.selected : undefined}
      className={className}
    >
      {box}
      {children}
    </button>
  );
}

/**
 * The same row for what does not open a page: a category, a tag, a task, a
 * trashed item. Whatever a click does here is the caller's; without an
 * `onClick` the pointer stays an arrow.
 */
export function ListRow({ className = '', onClick, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div onClick={onClick} className={`${ROW_CLASS} ${onClick ? '' : 'cursor-default'} ${className}`} {...rest}>
      {children}
    </div>
  );
}

/** An entry's icon, an emoji or an image, at row or card size. */
export function ItemGlyph({ icon, large }: { icon: string; large?: boolean }) {
  if (isImageIcon(icon)) {
    return <img src={iconSrc(icon)} alt="" className={`${large ? 'w-6 h-6' : 'w-5 h-5'} object-cover rounded-md`} />;
  }
  return <>{icon}</>;
}

/** A row's symbol column, at least as wide as an emoji, so names line up across
 *  a list. */
function RowSymbol({ children }: { children: ReactNode }) {
  return <span className="min-w-5 flex items-center justify-center flex-shrink-0 text-base">{children}</span>;
}

/**
 * Inside a row: symbol and name on the left, metadata on the right. `info`
 * follows the metadata, each part after a "·" and never cut: when room runs
 * out, the metadata is shortened first — the name keeps at least a minimum width.
 */
export function RowContent({ icon, title, meta, info = [] }: { icon?: ReactNode; title: ReactNode; meta?: ReactNode; info?: readonly ReactNode[] }) {
  return (
    <>
      {icon != null && <RowSymbol>{icon}</RowSymbol>}
      {/* The name keeps a minimum of its own: in a narrow row the metadata gives way, not the name. */}
      <span className="flex-1 min-w-[6rem] truncate text-sm text-soft">{title}</span>
      {(meta != null || info.length > 0) && (
        <span className="text-xs text-muted max-w-[60%] min-w-0 flex items-center gap-1 overflow-hidden">
          {meta != null && <span className="min-w-0 truncate">{meta}</span>}
          {info.map((part, i) => <Fragment key={i}>{(meta != null || i > 0) && <span aria-hidden>·</span>}{part}</Fragment>)}
        </span>
      )}
    </>
  );
}

/**
 * Inside a card: the same three things, stacked. `info` gets a line of its
 * own below the metadata, wrapping instead of cut — a part too wide for a
 * narrow card wraps inside itself (`.card-info`); `children` follow below
 * (an entry's tags).
 */
export function CardContent({ icon, title, meta, info = [], children }: {
  icon: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  info?: readonly ReactNode[];
  children?: ReactNode;
}) {
  return (
    <>
      <div className="flex items-center text-xl mb-2 h-7">{icon}</div>
      <div className="text-sm font-medium text-secondary truncate mb-1">{title}</div>
      {meta != null && <div className="text-xs text-muted truncate">{meta}</div>}
      {info.length > 0 && <div className="card-info text-xs text-muted flex flex-wrap gap-x-2.5 gap-y-0.5 mt-0.5">{info}</div>}
      {children}
    </>
  );
}

/** The class of a `RenameField` standing in for a row's or card's title. */
export const RENAME_INPUT_CLASS = 'w-full bg-transparent outline-none selectable';
