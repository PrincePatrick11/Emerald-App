import { useState, type ReactNode } from 'react';
import AnchoredPopover from './AnchoredPopover';
import SearchField from './SearchField';

// Every picker prefers this many cells per row, shrinking down to MIN_COLUMNS when the
// viewport is too narrow, regardless of trigger width or cell count.
const COLUMNS = 5;
const MIN_COLUMNS = 3;

/** One choice of the grid. */
export interface GlyphCell {
  key: string;
  content: ReactNode;
  active: boolean;
  onPick: () => void;
  /** Tooltip and accessible name — for a glyph that does not speak for itself. */
  label?: string;
}

export interface GlyphPickerProps {
  /** The cells for a search (`''` before one); `null` while the search is still loading. */
  cells: (query: string) => GlyphCell[] | null;
  /** Told whenever the popover opens or closes — for data only an open picker needs. */
  onOpenChange?: (open: boolean) => void;
  searchPlaceholder: string;
  emptyText: string;
  /** Renders the trigger button; receives the current open state and a toggle handler. */
  trigger: (args: { open: boolean; toggle: () => void }) => ReactNode;
  /** Popover horizontal anchor edge, relative to the trigger. */
  align?: 'left' | 'right';
  /** Cell size and the glyph size of the cells' text. */
  size?: 'sm' | 'lg';
  /** Classes for the wrapper div. Layout only — the popover is portalled out. */
  wrapperClassName?: string;
}

/**
 * The popover behind `EmojiPicker` and `ViewSymbolPicker`: an
 * `AnchoredPopover` with a search above a grid of cells, the chosen cell in
 * jade. The pickers only bring their cells. The `emoji-picker-*`
 * classes are the emoji picker's by history and style every cell alike.
 */
export default function GlyphPicker({
  cells,
  onOpenChange,
  searchPlaceholder,
  emptyText,
  trigger,
  align = 'left',
  size = 'sm',
  wrapperClassName = 'relative flex-shrink-0',
}: GlyphPickerProps) {
  return (
    <AnchoredPopover
      trigger={trigger}
      align={align}
      wrapperClassName={wrapperClassName}
      onOpenChange={onOpenChange}
      className="p-2 flex flex-col gap-2"
    >
      {(close) => (
        <GlyphGrid cells={cells} searchPlaceholder={searchPlaceholder} emptyText={emptyText} size={size} onPicked={close} />
      )}
    </AnchoredPopover>
  );
}

/** The open popover's content. Mounted only while open, so the search starts empty every time. */
function GlyphGrid({ cells, searchPlaceholder, emptyText, size, onPicked }: {
  cells: GlyphPickerProps['cells'];
  searchPlaceholder: string;
  emptyText: string;
  size: 'sm' | 'lg';
  onPicked: () => void;
}) {
  const [query, setQuery] = useState('');
  const textSizeClass = size === 'lg' ? 'text-xl' : 'text-base';
  const cell = size === 'lg' ? '2.25rem' : '1.75rem';
  const gap = '0.25rem';
  // Sized on the grid itself (not the padded/bordered popover box) so the column math is exact —
  // computing this against the outer box's border-box width previously rounded-md 5 columns down to 4.
  const colsWidth = (n: number) => `calc(${cell} * ${n} + ${gap} * ${n - 1})`;
  // Space reserved on the right for the macOS overlay scrollbar. The scroll container (and the
  // search input) remain at colsWidth(COLUMNS); the grid is narrowed by this amount so the
  // overlay scrollbar appears in the gap between the grid's right edge and the container's right
  // edge instead of on top of the last column.
  const SCROLLBAR_GUTTER = '0.5rem';
  // Applied to the search input — sets the popover width via flex-col's stretch behaviour.
  const sizeStyle = {
    width: colsWidth(COLUMNS),
    minWidth: colsWidth(MIN_COLUMNS),
    maxWidth: 'calc(100vw - 3rem)',
  };
  // Grid is slightly narrower so the scrollbar has room to the right without overlapping cells.
  // repeat(COLUMNS, minmax(0, 1fr)) forces exactly COLUMNS equal columns at any container width.
  const gridStyle = {
    width: `calc(${colsWidth(COLUMNS)} - ${SCROLLBAR_GUTTER})`,
    minWidth: `calc(${colsWidth(MIN_COLUMNS)} - ${SCROLLBAR_GUTTER})`,
    maxWidth: `calc(100vw - 3rem - ${SCROLLBAR_GUTTER})`,
    gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))`,
  };

  const shown = cells(query.trim().toLowerCase());

  return (
    <>
      <SearchField
        data-autofocus
        value={query}
        onValueChange={setQuery}
        placeholder={searchPlaceholder}
        aria-label={searchPlaceholder}
        style={sizeStyle}
      />
      {/* overflow-x-hidden prevents a horizontal scrollbar on macOS when
          space-taking (non-overlay) scrollbars are in use. The grid is
          intentionally narrower than the container (gridStyle vs sizeStyle)
          so the overlay scrollbar has room at the right without covering the
          last column. */}
      <div className="max-h-56 overflow-y-auto overflow-x-hidden">
        <div className="grid gap-1" style={gridStyle}>
          {shown === null ? null : shown.length === 0 ? (
            <p className="col-span-full py-2 text-center text-xs text-muted">{emptyText}</p>
          ) : (
            shown.map((c) => (
              <button
                key={c.key}
                onClick={() => { c.onPick(); onPicked(); }}
                title={c.label}
                aria-label={c.label}
                className={`emoji-picker-item ${textSizeClass} aspect-square flex items-center justify-center rounded-md transition-colors ${c.active ? 'emoji-picker-item-active' : 'emoji-picker-item-idle'}`}
              >
                {c.content}
              </button>
            ))
          )}
        </div>
      </div>
    </>
  );
}
