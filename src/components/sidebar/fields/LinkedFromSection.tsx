import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useShowHere } from '../../layout/areas/AreaContext';
import SidebarSection, { SidebarEmpty } from './SidebarSection';
import LinkItemRow from './LinkItemRow';
import { useLinkItems } from '../../../hooks/useLinkItems';
import { useLinkSources } from '../../../hooks/useLinkSources';
import { byCategory, linkItemKey, linkItemsByKey } from '../../../lib/linkItems';
import type { LinkEnd } from '../../../lib/linkDirectory';
import { viewOfLinkTarget } from '../../../store/entryViews';

/** Open/closed state of "Linked from" — one for an entry's and a task's properties. */
const OPEN_KEY = 'entry-sidebar-linked-from-open';

/**
 * Who links to an entry or a task, outside the trash — in a text, a link
 * field, a description, by hand or as the entry a task was created in (the link directory, `useLinkSources`) —,
 * sorted like "Linked entries", an entry with its category, a task with its tick (`LinkItemRow`). For an
 * entry only the entries: the tasks linking here have a section of their own
 * ("Tasks", `LinkedTasksSection`). Reading and editing show the same list; a
 * click shows the source.
 */
export default function LinkedFromSection({ target }: { target: LinkEnd }) {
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
        <LinkItemRow key={linkItemKey(item)} item={item} onClick={() => showHere(viewOfLinkTarget(item.targetKind, item.id))} />
      ))}
    </SidebarSection>
  );
}
