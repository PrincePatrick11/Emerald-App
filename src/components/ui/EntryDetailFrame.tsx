import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from '../../lib/emeraldIconSet';
import { useShowHere } from '../layout/areas/AreaContext';
import { useSettingsStore } from '../../store/settingsStore';
import { viewLabel } from '../../lib/views';
import type { View } from '../../types';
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
 * The row of buttons above a page: on the left the way back to the overview
 * (chevron and view name), on the right `meta` — a library page's status
 * (`EntryStatus`); an entry shows none — and after it the page's actions —
 * Edit, or Done/Delete/Cancel. Shared by `EntryDetailFrame` and `LibraryPageFrame`.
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
  /** The entry's head (`EntryHead`): icon, title, date and category, tags, tasks. */
  head: ReactNode;
  /** The body; it scrolls with the head within the frame, and the BlockStack's sticky toolbar needs that scroll area. */
  children: ReactNode;
}

/**
 * The frame of the entry page (`EntryView`): above, the row of buttons
 * (`EntryHeaderRow`): back to the view's list, and Edit — or Done, Delete and
 * Cancel. It alone stays put; below it the head (`EntryHead`) and the body
 * scroll together. Beside it the floating properties window
 * (`PropertiesFrame`), in a narrow area its strip: the entry's properties and
 * its blocks. `useEntryEditor`, `setEditActions` and the `editorEpoch` key
 * stay in the view; the frame only shows.
 *
 * Head and body stand in one column (`.entry-column`, clear of the
 * properties by `.page-inset`): with the setting "Readable line length" on,
 * centred at a readable width, else the area's full width. The row of buttons
 * keeps the full width either way, and the scroll area spans the whole area,
 * margins included.
 */
export default function EntryDetailFrame({ savedView, head, children }: EntryDetailFrameProps) {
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
          actions={ENTRY_ACTIONS}
        />

        {/* The scroll area spans the whole area, so its scrollbar stays at the area's edge; the column keeps clear of the properties inside it. */}
        <div className="entry-page-scroll flex-1 overflow-y-auto">
          <div className="page-inset entry-column pt-5 pb-8">
            {head}
            {children}
          </div>
        </div>
      </div>
    </PropertiesFrame>
  );
}

/** Without props, made once: each part reads the open entry itself. */
const ENTRY_ACTIONS = <EntryEditActions />;
