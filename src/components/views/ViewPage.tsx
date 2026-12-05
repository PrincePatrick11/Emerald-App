import { useTranslation } from 'react-i18next';
import { useNewItemArea, useOwnView } from '../layout/areas/AreaContext';
import { viewOrAll, useViewStore } from '../../store/viewStore';
import { createEntryIn } from '../../lib/createItem';
import { viewLabel } from '../../lib/views';
import { ALL_ENTRIES_ICON, DEFAULT_VIEW_ICON } from '../../lib/modules';
import ViewEntryList from './ViewEntryList';

/**
 * The list of a view by ID (`{ type: 'view', id }`): "All entries",
 * the built-ins and the user's own. A view that is gone — deleted in
 * another tab — shows "All entries" instead. An entry opens on the entry page
 * inside this view. `listOf` overrides the view's ID: the entry page
 * shows its view's list for an entry that no longer exists.
 */
export default function ViewPage({ listOf }: { listOf?: string } = {}) {
  const { t } = useTranslation();
  const ownId = useOwnView().id;
  const id = listOf ?? ownId ?? 'all';
  const savedView = useViewStore((s) => viewOrAll(s.savedViews, id));
  const isAll = savedView?.builtin === 'all';
  const newItemArea = useNewItemArea();

  const onNew = (categoryId?: string) => {
    if (!savedView) return;
    createEntryIn(savedView.id, { categoryId, areaId: newItemArea() }).catch((e: unknown) => console.error('[ViewPage] creating failed:', e));
  };

  return (
    <ViewEntryList
      // Keyed: the toolbar's rename and context menu belong to one view.
      key={savedView?.id}
      savedView={savedView}
      title={savedView ? viewLabel(t, savedView) : t('nav.allEntries')}
      newLabel={t('views.newEntry')}
      onNew={onNew}
      emptyState={{
        icon: isAll ? ALL_ENTRIES_ICON : DEFAULT_VIEW_ICON,
        title: t(isAll ? 'emptyState.allEntries.title' : 'emptyState.view.title'),
        description: t(isAll ? 'emptyState.allEntries.description' : 'emptyState.view.description'),
      }}
    />
  );
}
