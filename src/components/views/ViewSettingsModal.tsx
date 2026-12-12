import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import EditDialogFooter from '../ui/EditDialogFooter';
import TagInput, { commitDraftTags, type DraftTag } from '../ui/TagInput';
import FilterList from '../ui/FilterList';
import SegmentedControl from '../ui/SegmentedControl';
import Favicon from '../sidebar/fields/Favicon';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import { useShrunkIcon } from '../../hooks/useShrunkIcon';
import { DEFAULT_CATEGORY_EMOJI, categoryLabel } from '../../lib/categories';
import { viewLabel, ruleAlive } from '../../lib/views';
import { useTagStore } from '../../store/tagStore';
import { useViewStore, viewById } from '../../store/viewStore';
import { closeViewSettings, useViewSettingsStore } from '../../store/viewSettingsStore';
import { deleteViewWithUndo } from '../../store/viewActions';
import { CATEGORY_NAME_TAKEN, useCategoryStore } from '../../store/categoryStore';
import type { View } from '../../types';
import { useDiscardGuard } from '../../hooks/useDiscardGuard';

/** The one settings dialog of the app's views — mounted once, by `AppShell`. */
export function ViewSettingsHost() {
  const openId = useViewSettingsStore((s) => s.openId);
  const savedView = useViewStore((s) => viewById(s.savedViews, openId ?? undefined));
  if (!savedView) return null;
  // Keyed: another view starts with its own state.
  return <ViewSettingsModal key={savedView.id} savedView={savedView} onClose={closeViewSettings} />;
}

/**
 * Name, icon, info line and filter of a view: which categories and tags
 * it shows, and whether its rows and cards show what the blocks add in the
 * short or the long form (the left list always shows the short one).
 * Everything deselected shows every entry. Saved on "Save"; a category
 * created here exists at once and is ticked in the filter, so it shows up in
 * this view. "All entries" has no filter and cannot be deleted. Cancel, the
 * X and Escape ask before unsaved changes are let go of (`useDiscardGuard`).
 */
function ViewSettingsModal({ savedView, onClose }: { savedView: View; onClose: () => void }) {
  const { t } = useTranslation();
  const updateView = useViewStore((s) => s.updateView);
  const categories = useCategoryStore((s) => s.categories);
  const addCategory = useCategoryStore((s) => s.addCategory);
  const isAll = savedView.builtin === 'all';

  // A built-in without a name of its own shows the translated one — as the placeholder, so the field stays empty.
  const [name, setName] = useState(savedView.name);
  const [icon, setIcon] = useState(savedView.icon);
  const [info, setInfo] = useState(savedView.display.info);
  // An uploaded picture becomes a 128px file in `icons/`; the row only names it. Save waits for it.
  const shrinkIcon = useShrunkIcon(setIcon, 'ViewSettingsModal');
  const pendingIcon = useRef<Promise<void>>(Promise.resolve());
  const chooseIcon = (value: string) => { pendingIcon.current = shrinkIcon(value); };
  const liveTags = useTagStore((s) => s.tags);
  const [categoryIds, setCategoryIds] = useState<string[]>(savedView.filter.categories ?? []);
  const [tags, setTags] = useState<string[]>(savedView.filter.tags ?? []);
  // A rule that names only categories or tags that are gone shows nothing — until the user changes that rule.
  const [categoriesTouched, setCategoriesTouched] = useState(false);
  const [tagsTouched, setTagsTouched] = useState(false);
  const categoriesGone = !categoriesTouched && !ruleAlive(savedView.filter.categories, new Set(categories.map((c) => c.id)));
  const tagsGone = !tagsTouched && !ruleAlive(savedView.filter.tags, new Set(liveTags.map((tag) => tag.id)));
  // Tags typed here are created on saving, not before.
  const [draftTags, setDraftTags] = useState<DraftTag[]>([]);
  // A tag name typed but not confirmed: it touches the tag rule; Save takes it where Enter would.
  const [pendingTag, setPendingTag] = useState('');
  const hasPendingTag = !!pendingTag.trim();
  const tagRuleTouched = tagsTouched || hasPendingTag;
  const [newCategory, setNewCategory] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const sameIds = (a: string[], b: string[] | undefined) => a.length === (b ?? []).length && a.every((id, i) => id === (b ?? [])[i]);
  const dirty = name !== savedView.name || icon !== savedView.icon || info !== savedView.display.info
    || (categoriesTouched && !sameIds(categoryIds, savedView.filter.categories))
    || hasPendingTag
    || (tagsTouched && !sameIds(tags, savedView.filter.tags));
  const { close, question } = useDiscardGuard(dirty, onClose);

  const save = async () => {
    await pendingIcon.current;
    // A view of the user's own needs a name; a built-in falls back to its translated one.
    const nextName = name.trim() || (savedView.builtin ? '' : viewLabel(t, savedView));
    const finalTags = await commitDraftTags(tags, draftTags, pendingTag);
    // A rule the user did not touch stays as it is — even an emptied one, which shows nothing: saving a new name must not turn it into "all". A touched, empty rule is no rule.
    const kept = (touched: boolean, ids: string[], stored: string[] | undefined) => (touched ? (ids.length ? ids : undefined) : stored);
    const categoriesRule = kept(categoriesTouched, categoryIds, savedView.filter.categories);
    const tagsRule = kept(tagRuleTouched, finalTags, savedView.filter.tags);
    await updateView(savedView.id, {
      name: nextName,
      icon,
      ...(info !== savedView.display.info ? { display: { ...savedView.display, info } } : {}),
      ...(categoriesTouched || tagRuleTouched
        ? { filter: { ...(categoriesRule && { categories: categoriesRule }), ...(tagsRule && { tags: tagsRule }) } }
        : {}),
    });
    onClose();
  };

  const changeCategories = (next: (prev: string[]) => string[]) => {
    setCategoryIds(next);
    setCategoriesTouched(true);
  };

  const toggleCategory = (id: string) =>
    changeCategories((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));

  const createCategory = async () => {
    const trimmed = newCategory.trim();
    if (!trimmed) return;
    try {
      const created = await addCategory(trimmed, DEFAULT_CATEGORY_EMOJI);
      changeCategories((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
      setNewCategory('');
      setCategoryError(null);
    } catch (err) {
      if (err instanceof Error && err.message === CATEGORY_NAME_TAKEN) setCategoryError(t('categories.nameTaken'));
      else console.error('[ViewSettingsModal] creating the category failed:', err);
    }
  };

  const remove = async () => {
    onClose();
    await deleteViewWithUndo(savedView.id);
  };

  return (
    <Modal
      title={t('views.settings')}
      onClose={close}
      widthClassName="w-full max-w-md"
      bodyClassName="modal-body space-y-3"
      footer={(
        <EditDialogFooter onDelete={isAll ? undefined : () => void remove()} onCancel={close} onSave={() => void save()} discard={question} />
      )}
    >
      <p className="label-xs -mb-2">{t('views.name')}</p>
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
        placeholder={viewLabel(t, { name: '', builtin: savedView.builtin })}
        className={`${OP_PROP_SELECT_CLASSES} selectable w-full`}
      />
      <div>
        <p className="label-xs mb-2">{t('properties.icon')}</p>
        <Favicon symbols value={icon} onChange={chooseIcon} onRemove={() => chooseIcon('')} />
      </div>
      <div>
        <p className="label-xs mb-1">{t('views.infoLine')}</p>
        <p className="text-xs text-subtle mb-2">{t('views.infoLineHint')}</p>
        <SegmentedControl
          className="w-fit"
          options={[
            { value: 'short', label: t('views.infoShort') },
            { value: 'long', label: t('views.infoLong') },
          ]}
          value={info}
          onChange={setInfo}
          ariaLabel={t('views.infoLine')}
        />
      </div>
      {isAll ? (
        <p className="text-xs text-subtle">{t('views.allHasNoFilter')}</p>
      ) : (
        <>
          <div>
            <p className="label-xs mb-1">{t('views.filterCategories')}</p>
            <p className="text-xs text-subtle mb-2">{t('views.filterCategoriesHint')}</p>
            {categoriesGone && <p className="text-xs text-danger mb-2" role="alert">{t('views.categoriesGone')}</p>}
            <div className="max-h-56 overflow-y-auto">
              <FilterList
                chips={categories.map((c) => ({ value: c.id, label: categoryLabel(t, c), emoji: c.emoji }))}
                selected={categoryIds}
                onToggle={toggleCategory}
                onAll={() => changeCategories(() => [])}
                allActive={categoriesGone ? false : undefined}
              />
            </div>
            <div className="flex items-center gap-2 mt-2">
              <input
                value={newCategory}
                onChange={(e) => { setNewCategory(e.target.value); setCategoryError(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void createCategory(); } }}
                placeholder={t('views.newCategory')}
                aria-label={t('views.newCategory')}
                className={`${OP_PROP_SELECT_CLASSES} selectable flex-1`}
              />
              <Button tone="jade" small onClick={() => void createCategory()} disabled={!newCategory.trim()}>
                <Plus size={12} /> {t('views.addCategory')}
              </Button>
            </div>
            {categoryError && <p className="text-xs text-danger mt-1">{categoryError}</p>}
          </div>
          <div>
            <p className="label-xs mb-1">{t('views.filterTags')}</p>
            <p className="text-xs text-subtle mb-2">{t('views.filterTagsHint')}</p>
            {tagsGone && (
              <div className="mb-2">
                <p className="text-xs text-danger mb-1.5" role="alert">{t('views.tagsGone')}</p>
                <Button small onClick={() => { setTags([]); setTagsTouched(true); }}>{t('views.removeTagFilter')}</Button>
              </div>
            )}
            <TagInput
              tags={tags}
              onChange={(next) => { setTags(next); setTagsTouched(true); }}
              drafts={draftTags}
              onDraftsChange={(next) => { setDraftTags(next); setTagsTouched(true); }}
              pending={pendingTag}
              onPendingChange={setPendingTag}
              flush
            />
          </div>
        </>
      )}
    </Modal>
  );
}
