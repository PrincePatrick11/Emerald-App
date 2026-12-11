import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useShowHere } from '../../layout/areas/AreaContext';
import SidebarSection, { SidebarEmpty, SidebarItemRow } from './SidebarSection';
import { LinkItemIcon } from './LinkedEntryPicker';
import { useLinkItems } from '../../../hooks/useLinkItems';
import { useLinkSources } from '../../../hooks/useLinkSources';
import { byCategory, linkItemKey, linkItemsByKey } from '../../../lib/linkItems';
import { viewOfLinkTarget } from '../../../store/entryViews';
import { TARGET_KIND_LABEL_KEYS } from '../../editors/text/SuggestionList';

/**
 * The entries outside the trash that link to an entry — in its text, a link
 * field or any other block (the link directory, `useLinkSources`). The tasks
 * linking here have a section of their own ("Tasks", `LinkedTasksSection`).
 * Reading and editing show the same list; a click shows the linking entry.
 */
export default function LinkedFromSection({ entryId }: { entryId: string }) {
  const { t } = useTranslation();
  const sources = useLinkSources('entry', entryId);
  const byKey = linkItemsByKey(useLinkItems());
  const showHere = useShowHere();
  const rows = useMemo(() => sources
    .filter((s) => s.kind === 'entry')
    .flatMap((s) => byKey.get(linkItemKey({ id: s.id, targetKind: s.kind })) ?? [])
    .sort(byCategory), [sources, byKey]);

  return (
    <SidebarSection storageKey="entry-sidebar-linked-from-open" label={t('properties.linkedFrom')} count={rows.length}>
      {rows.length === 0 && <SidebarEmpty>{t('properties.noLinkedFrom')}</SidebarEmpty>}
      {rows.map((item) => (
        <SidebarItemRow
          key={linkItemKey(item)}
          icon={<LinkItemIcon item={item} />}
          label={item.label}
          title={item.label}
          meta={item.categoryLabel || t(TARGET_KIND_LABEL_KEYS[item.targetKind])}
          onClick={() => showHere(viewOfLinkTarget(item.targetKind, item.id))}
        />
      ))}
    </SidebarSection>
  );
}
