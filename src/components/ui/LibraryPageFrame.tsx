import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettingsStore } from '../../store/settingsStore';
import { EditActionButtons, EditButton } from './EditActions';
import PropertiesFrame, { type PropertiesSectionDef } from './PropertiesFrame';
import { ENTRY_TITLE_HEADING_CLASSES, ENTRY_TITLE_INPUT_CLASSES, EntryHeaderRow, EntryStatus } from './EntryDetailFrame';

/**
 * The furnishings of a page that only saves with "Done": the status
 * ("Unsaved" or "Editing…") and Done/Delete/Cancel in the row above the title.
 * They belong together and presuppose `useDraftPage`; a page in its read view
 * passes `read` instead.
 */
interface LibraryPageDraft {
  dirty: boolean;
  busy: boolean;
  onDone: () => void;
  onCancel: () => void;
  onDelete: () => void;
  /**
   * The status above the title is "Editing…"; by default it turns into
   * "Unsaved" once something changed (blocks, templates — always editing).
   * `false` (a language, which also has a read view) keeps "Editing…"
   * throughout, like an entry.
   */
  markUnsaved?: boolean;
}

/** The read view of a page that also has one (a language): heading instead of the title field, "Edit" in the head. */
interface LibraryPageRead {
  onEdit: () => void;
  /** Top right above the title, usually the date. */
  meta?: ReactNode;
}

interface Props {
  /** The way back to the list (asks about a draft with changes): the link in the row above the title. */
  backLabel: string;
  onBack: () => void;
  name: string;
  nameLabel: string;
  namePlaceholder: string;
  /** Only while editing; the read view shows the name as a heading. */
  onNameChange?: (name: string) => void;
  /** The draft mode, or `read` instead of it, see `LibraryPageDraft`. */
  draft?: LibraryPageDraft;
  /** The read view; the title is then a heading and the head carries "Edit". */
  read?: LibraryPageRead;
  /**
   * A page that saves every change at once (a view) passes neither `draft`
   * nor `read`, and its own buttons here (Open, a ⋯ menu).
   */
  actions?: ReactNode;
  /** Left of the title, e.g. the page's icon in a frame. */
  titleIcon?: ReactNode;
  /** The sections of the floating properties window, one icon each in the strip of a narrow area. */
  sections: PropertiesSectionDef[];
  /** The scrolling body of the page. */
  children: ReactNode;
}

/**
 * The frame of the library pages: a custom block, a template, a
 * language of the lexicon, a view. Built like `EntryDetailFrame`: the name
 * as title, above it back link, status and the actions, below it the
 * scrolling body, and beside it the floating properties window
 * (`PropertiesFrame`) with the sections the page passes.
 *
 * Which actions are there is up to the page: draft pages pass in
 * `draft` and get Done/Delete/Cancel along with their status; a page with
 * a read view (a language) passes `read` there and gets "Edit", like an
 * entry; a page that saves every change at once (a view) passes neither
 * and brings its own buttons in `actions`, its icon in `titleIcon`. The
 * frame itself (back link, title, scrolling, the window) is the same for all. Title and body stand in the entry page's column
 * (`.entry-column`), so the setting "Readable line length" applies here too.
 */
export default function LibraryPageFrame({
  backLabel, onBack, name, nameLabel, namePlaceholder, onNameChange,
  draft, read, actions, titleIcon, sections, children,
}: Props) {
  const { t } = useTranslation();

  const readable = useSettingsStore((s) => s.settings.editor.readableLineLength);

  const showUnsaved = !!draft && draft.markUnsaved !== false && draft.dirty;

  return (
    <PropertiesFrame sections={sections}>
      <div className="entry-page h-full flex flex-col" data-readable={readable || undefined}>
        <EntryHeaderRow
          back={{ label: backLabel, onClick: onBack }}
          meta={!draft
            ? read?.meta
            : showUnsaved
              ? <EntryStatus tone="warning">{t('editor.unsaved')}</EntryStatus>
              : <EntryStatus tone="accent">{t('editor.editing')}</EntryStatus>}
          actions={(
            <>
              {actions}
              {draft
                ? <EditActionButtons onDone={draft.onDone} onDelete={draft.onDelete} onCancel={draft.onCancel} busy={draft.busy} />
                : read && <EditButton onEdit={read.onEdit} />}
            </>
          )}
        />

        <div className={`page-inset entry-column pt-4 pb-4 flex-shrink-0${titleIcon ? ' flex items-center gap-3' : ''}`}>
          {titleIcon}
          {read ? (
            <h1 className={ENTRY_TITLE_HEADING_CLASSES}>{name.trim() || namePlaceholder}</h1>
          ) : (
            <input
              className={ENTRY_TITLE_INPUT_CLASSES}
              value={name}
              placeholder={namePlaceholder}
              aria-label={nameLabel}
              onChange={(e) => onNameChange?.(e.target.value)}
            />
          )}
        </div>

        {/* The scroll area spans the whole area, so its scrollbar stays at the area's edge; the column keeps clear of the properties inside it. */}
        <div className="entry-page-scroll flex-1 overflow-y-auto">
          <div className="page-inset entry-column pb-8">{children}</div>
        </div>
      </div>
    </PropertiesFrame>
  );
}

