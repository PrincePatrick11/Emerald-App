import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useShowHere } from '../../layout/areas/AreaContext';
import SidebarSection, { SidebarEmpty, SidebarItemRow } from './SidebarSection';
import { LinkItemIcon } from './LinkedEntryPicker';
import { useLinkItems } from '../../../hooks/useLinkItems';
import { useLinkSources } from '../../../hooks/useLinkSources';
import { byCategory, linkItemKey, linkItemsByKey, type SuggestionItem } from '../../../lib/linkItems';
import type { LinkEnd } from '../../../lib/linkDirectory';
import { viewOfLinkTarget } from '../../../store/entryViews';
import { TARGET_KIND_LABEL_KEYS } from '../../editors/text/SuggestionList';

/** Open/closed state of "Linked from" — one for an entry's properties and the task window. */
const OPEN_KEY = 'entry-sidebar-linked-from-open';

/**
 * Who links to an entry or a task, outside the trash — in a text, a link
 * field, a description or by hand (the link directory, `useLinkSources`) —,
 * sorted like "Linked entries", each row with its category (or kind). For an
 * entry only the entries: the tasks linking here have a section of their own
 * ("Tasks", `LinkedTasksSection`). Reading and editing show the same list; a
 * click shows the source, or goes to `onOpen` where the place has its own way
 * (the task window asks first about unsaved changes).
 */
export default function LinkedFromSection({ target, onOpen }: {
  target: LinkEnd;
  onOpen?: (item: SuggestionItem) => void;
}) {
  const { t } = useTranslation();
  const sources = useLinkSources(target.kind, target.id);
  const byKey = linkItemsByKey(useLinkItems());
  const showHere = useShowHere();
  const rows = useMemo(() => sources
    .filter((s) => target.kind !== 'entry' || s.kind === 'entry')
    .flatMap((s) => byKey.get(linkItemKey({ id: s.id, targetKind: s.kind })) ?? [])
    .sort(byCategory), [sources, byKey, target.kind]);

  return (
    <SidebarSection storageKey={OPEN_KEY} label={t('properties.linkedFrom')} count={rows.length}>
      {rows.length === 0 && <SidebarEmpty>{t('properties.noLinkedFrom')}</SidebarEmpty>}
      {rows.map((item) => (
        <SidebarItemRow
          key={linkItemKey(item)}
          icon={<LinkItemIcon item={item} />}
          label={item.label}
          title={item.label}
          meta={item.categoryLabel || t(TARGET_KIND_LABEL_KEYS[item.targetKind])}
          onClick={() => (onOpen ? onOpen(item) : showHere(viewOfLinkTarget(item.targetKind, item.id)))}
        />
      ))}
    </SidebarSection>
  );
}
