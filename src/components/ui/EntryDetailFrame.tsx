import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react';
import { useShowHere } from '../layout/areas/AreaContext';
import { useSettingsStore } from '../../store/settingsStore';
import { displayTitle } from '../../lib/entryTitle';
import { viewLabel } from '../../lib/views';
import type { View } from '../../types';
import TagInput from './TagInput';
import PropertiesFrame from './PropertiesFrame';
import { EntryEditActions } from './EditActions';
import { useEntryPropertiesSections } from '../sidebar/panels/EntryPropertiesPanel';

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
 * — Edit, or Done/Delete/Cancel. Shared by `EntryDetailFrame` and `LibraryPageFrame`.
 */
export function EntryHeaderRow({ back, meta, actions }: {
  back: { label: string; onClick: () => void };
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    // Wraps in a narrow area (two entries side by side): the buttons go to a further line, at the right.
    <div className="entry-header-row page-inset pt-4 flex flex-wrap items-center gap-x-3 gap-y-2 flex-shrink-0 min-w-0">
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
  /** The view the entry is shown in — back target and label; `undefined` = the start view, before the views are loaded. */
  savedView: Pick<View, 'id' | 'name'> | undefined;
  isEditing: boolean;
  /** Top right above the title when reading, usually the date. When editing, the status is there. */
  meta?: ReactNode;
  /** Edit mode: local title state; view mode: saved title. */
  title: string;
  onTitleChange: (value: string) => void;
  /** Before the title block (the cover), in the page's column. */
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
 * the floating properties window (`PropertiesFrame`), in a narrow area its
 * strip: the entry's properties and its blocks. `useEntryEditor`,
 * `setEditActions` and the `editorEpoch` key stay in the view; the frame only
 * shows.
 *
 * Cover, title, tags and body stand in one column (`.entry-column`, clear of
 * the properties by `.page-inset`): with the
 * setting "Readable line length" on, centred at a readable width, else the
 * area's full width. The header row keeps the full width either way, and the
 * body scrolls across the whole area, margins included.
 */
export default function EntryDetailFrame({
  savedView, isEditing, meta,
  title, onTitleChange, aboveTitle, tags, children,
}: EntryDetailFrameProps) {
  const { t } = useTranslation();
  const setActiveView = useShowHere();
  const sections = useEntryPropertiesSections();
  const readable = useSettingsStore((s) => s.settings.editor.readableLineLength);

  return (
    <PropertiesFrame sections={sections}>
      <div className="entry-page h-full flex flex-col" data-readable={readable || undefined}>
        <EntryHeaderRow
          back={{
            label: savedView ? viewLabel(t, savedView) : t('views.view'),
            onClick: () => setActiveView(savedView ? { type: 'view', id: savedView.id } : { type: 'view' }),
          }}
          meta={isEditing ? <EntryStatus tone="accent">{t('editor.editing')}</EntryStatus> : meta}
          actions={ENTRY_ACTIONS}
        />

        {aboveTitle && <div className="page-inset entry-column pt-5 flex-shrink-0">{aboveTitle}</div>}

        {/* Title */}
        <div className="page-inset entry-column pt-4 pb-4 flex-shrink-0">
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
          <div className="page-inset entry-column pb-3 flex-shrink-0">
            <TagInput tags={tags} onChange={() => {}} readOnly={true} />
          </div>
        )}

        {/* The scroll area spans the whole area, so its scrollbar stays at the area's edge; the column keeps clear of the properties inside it. */}
        <div className="entry-page-scroll flex-1 overflow-y-auto">
          <div className="page-inset entry-column pb-8">{children}</div>
        </div>
      </div>
    </PropertiesFrame>
  );
}

/** Without props, made once: each part reads the open entry itself. */
const ENTRY_ACTIONS = <EntryEditActions />;
