import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react';
import { useShowHere } from '../layout/areas/AreaContext';
import { displayTitle } from '../../lib/entryTitle';
import { viewLabel } from '../../lib/views';
import type { View } from '../../types';
import TagInput from './TagInput';
import PropertiesFrame, { PropertiesToggle } from './PropertiesFrame';
import { EntryEditActions } from './EditActions';
import EntryPropertiesPanel from '../sidebar/panels/EntryPropertiesPanel';
import BlockSidebarArea, { BlockAddActions } from '../blocks/BlockSidebarArea';

/** The page title as a heading: entries and views
 *  (`View`) are deliberately the same size. One class chain. */
export const ENTRY_TITLE_HEADING_CLASSES = 'entry-view-title text-2xl font-semibold text-primary';

/** The title line as an input: entries when editing and the libraries' pages (`LibraryPageFrame`). */
export const ENTRY_TITLE_INPUT_CLASSES =
  `${ENTRY_TITLE_HEADING_CLASSES} w-full bg-transparent placeholder:text-subtle outline-none selectable`;

/**
 * The head of a page, above the title: on the left the way back to the
 * overview (chevron and view name), on the right the date, or when
 * editing the status (`EntryStatus`) instead, and after it the page's actions
 * — Edit, or Done/Delete/Cancel, and the button that brings the folded
 * properties window back. Shared by `EntryDetailFrame` and `LibraryPageFrame`.
 */
export function EntryHeaderRow({ back, meta, actions }: {
  back: { label: string; onClick: () => void };
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    // Wraps in a narrow area (two entries side by side): the buttons go to a further line, at the right.
    <div className="entry-header-row px-8 pt-4 flex flex-wrap items-center gap-x-3 gap-y-2 flex-shrink-0 min-w-0">
      <button type="button" onClick={back.onClick} className="entry-back-link">
        <ChevronLeft size={14} className="flex-shrink-0" />
        <span className="truncate">{back.label}</span>
      </button>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2 min-w-0">
        {meta && <div className="entry-header-meta flex-shrink-0 flex items-center gap-1.5">{meta}</div>}
        {actions && <div className="flex items-center gap-1.5 flex-shrink-0">{actions}</div>}
      </div>
    </div>
  );
}

/** A status in the row above the title: dot and text. `warning` for unsaved changes. */
export function EntryStatus({ tone, children }: { tone: 'accent' | 'warning'; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      {/* Spelled-out classes: Tailwind generates rules from `@layer components`
          only for names that appear literally in the source. */}
      <span
        className={`entry-status-dot flex-shrink-0 ${tone === 'warning' ? 'entry-status-dot-warning' : 'entry-status-dot-accent'}`}
        aria-hidden
      />
      {children}
    </span>
  );
}

interface EntryDetailFrameProps {
  /** The view the entry is shown in — back target and label; `undefined` = "All entries". */
  savedView: Pick<View, 'id' | 'name' | 'builtin'> | undefined;
  isEditing: boolean;
  /** Top right above the title when reading, usually the date. When editing, the status is there. */
  meta?: ReactNode;
  /** Edit mode: local title state; view mode: saved title. */
  title: string;
  onTitleChange: (value: string) => void;
  /** Before the title block (the cover). */
  aboveTitle?: ReactNode;
  /** Omit = no tag row. Always readOnly; editing happens in the properties panel. */
  tags?: string[];
  /** The body scrolls within the frame; the BlockStack's sticky toolbar needs the scroll area here, not in the editor. */
  children: ReactNode;
}

/**
 * The frame of the entry page (`EntryView`): title block (input ↔ h1),
 * optional tag row, body container. Above it the header row
 * (`EntryHeaderRow`): back to the view's list, on the right the date
 * (`meta`) or, when editing, the status, and the editing buttons. Beside it
 * the floating properties window (`PropertiesFrame`): the blocks to add while
 * editing, the properties and the blocks' outline. `useEntryEditor`,
 * `setEditActions` and the `editorEpoch` key stay in the view; the frame only
 * shows.
 */
export default function EntryDetailFrame({
  savedView, isEditing, meta,
  title, onTitleChange, aboveTitle, tags, children,
}: EntryDetailFrameProps) {
  const { t } = useTranslation();
  const setActiveView = useShowHere();

  return (
    <PropertiesFrame panel={ENTRY_PANEL}>
      <div className="h-full flex flex-col">
        <EntryHeaderRow
          back={{
            label: savedView ? viewLabel(t, savedView) : t('nav.allEntries'),
            onClick: () => setActiveView({ type: 'view', id: savedView?.id ?? 'all' }),
          }}
          meta={isEditing ? <EntryStatus tone="accent">{t('editor.editing')}</EntryStatus> : meta}
          actions={ENTRY_ACTIONS}
        />

        {aboveTitle}

        {/* Title */}
        <div className="px-8 pt-4 pb-4 flex-shrink-0">
          {isEditing ? (
            <input
              autoFocus
              type="text"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder={t('entries.untitled')}
              className={ENTRY_TITLE_INPUT_CLASSES}
            />
          ) : (
            <h1 className={ENTRY_TITLE_HEADING_CLASSES}>
              {displayTitle(t, 'entry', title)}
            </h1>
          )}
        </div>

        {tags && (
          <div className="px-8 pb-3 flex-shrink-0">
            <TagInput tags={tags} onChange={() => {}} readOnly={true} />
          </div>
        )}

        {/* Wide blocks (the altar's scene) reach half the side margin further out. */}
        <div className="flex-1 overflow-y-auto px-8 pb-8" style={BODY_STYLE}>{children}</div>
      </div>
    </PropertiesFrame>
  );
}

/** How far a wide block passes the body's `px-8` (`.block-stack-item--wide`): 16px from the area's edge. */
const BODY_STYLE = { '--block-bleed': '1rem' } as CSSProperties;

/** Without props, made once: each part reads the open entry itself. */
const ENTRY_ACTIONS = (
  <>
    <PropertiesToggle />
    <EntryEditActions />
  </>
);

const ENTRY_PANEL = (
  <>
    <BlockAddActions />
    <EntryPropertiesPanel />
    <BlockSidebarArea />
  </>
);
