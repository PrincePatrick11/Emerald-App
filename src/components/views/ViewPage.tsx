import { useTranslation } from 'react-i18next';
import { useNewItemArea, useOwnView } from '../layout/areas/AreaContext';
import { viewOrStart, useViewStore } from '../../store/viewStore';
import { createEntryIn } from '../../lib/createItem';
import { isCompositePage, mainSection, showsEverything, viewLabel } from '../../lib/views';
import { DEFAULT_VIEW_ICON } from '../../lib/modules';
import ViewEntryList from './ViewEntryList';
import SectionPage from './SectionPage';
import { useValueCatalog } from './SectionValueRules';

/**
 * The list of a view by ID (`{ type: 'view', id }`; without an ID the
 * start view). A view that is gone — deleted in another tab — shows the
 * start view instead. An entry opens on the entry page
 * inside this view; a view of several sections shows them below each other (`SectionPage`). `listOf` overrides the view's ID: the entry page
 * shows its view's list for an entry that no longer exists.
 */
export default function ViewPage({ listOf }: { listOf?: string } = {}) {
  const { t } = useTranslation();
  const ownId = useOwnView().id;
  const id = listOf ?? ownId;
  const savedView = useViewStore((s) => viewOrStart(s.savedViews, id));
  // A view without a filter is empty only while the vault is.
  const { offers } = useValueCatalog();
  const isAll = !!savedView && showsEverything(mainSection(savedView), offers);
  const newItemArea = useNewItemArea();

  const onNew = (categoryId?: string, sectionId?: string) => {
    if (!savedView) return;
    createEntryIn(savedView.id, { categoryId, sectionId, areaId: newItemArea() }).catch((e: unknown) => console.error('[ViewPage] creating failed:', e));
  };

  // Several sections, or a collection alone: below each other, each in its own look.
  if (savedView && isCompositePage(savedView)) {
    return <SectionPage key={savedView.id} savedView={savedView} newLabel={t('views.newEntry')} onNew={onNew} />;
  }

  return (
    <ViewEntryList
      // Keyed: the toolbar's rename and context menu belong to one view.
      key={savedView?.id}
      savedView={savedView}
      title={savedView ? viewLabel(t, savedView) : t('views.view')}
      newLabel={t('views.newEntry')}
      onNew={onNew}
      emptyState={{
        icon: DEFAULT_VIEW_ICON,
        title: t(isAll ? 'emptyState.allEntries.title' : 'emptyState.view.title'),
        description: t(isAll ? 'emptyState.allEntries.description' : 'emptyState.view.description'),
      }}
    />
  );
}
