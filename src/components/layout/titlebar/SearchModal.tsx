import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { openInNewTab, setActiveView } from '../../../store/tabStore';
import { useGlobalSearch } from '../../../hooks/useGlobalSearch';
import {
  readSearchGrouping, viewForSearchHit, writeSearchGrouping, type SearchGrouping, type SearchHit,
} from '../../../lib/globalSearch';
import { stepRow } from '../../../lib/menuKeys';
import Modal from '../../ui/Modal';
import SearchResultList, { KIND_LABEL_KEY, searchOptionId, type HitGroup } from './SearchResultList';
import SearchField from '../../ui/SearchField';
import SegmentedControl from '../../ui/SegmentedControl';
import { useCategoryStore } from '../../../store/categoryStore';
import { categoryLabel } from '../../../lib/categories';

/** The list and its rows need stable ids so that `aria-controls` and
 *  `aria-activedescendant` can point at them. */
const LISTBOX_ID = 'global-search-results';

/** How many rows the list shows before it offers the rest — and by
 *  how many it grows afterwards. A pure view size: the search covers
 *  the whole data set anyway, `lib/globalSearch` does not know the number. */
const PAGE_SIZE = 50;

/**
 * The app's global search, as a modal behind the magnifier in the title bar
 * and the *Open search* shortcut.
 *
 * Through `lib/globalSearch` it searches titles, tags and content of all modules
 * and lists the hits under the `SearchField`; the entry list searches in a
 * borderless field on the frame and only shares `sidebar-search-input`.
 *
 * Together with the hit list it forms a combobox pattern: focus stays
 * in the field, the arrow keys move a selection in the list below, and
 * `aria-activedescendant` is the only thing that reports this selection to a
 * screen reader. Escape closes via `Modal` itself.
 */
export default function SearchModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const [groupBy, setGroupBy] = useState<SearchGrouping>(readSearchGrouping);
  const categories = useCategoryStore((s) => s.categories);

  // Grouped, the hook hands over every hit and the page is cut here, after the
  // grouping: a page is then still the beginning of the same list, so "show
  // more" and the keyboard selection work as without groups.
  const { results: found, query: effectiveQuery, pending } = useGlobalSearch(
    query, groupBy === 'none' ? limit : Number.MAX_SAFE_INTEGER,
  );

  // The groups appear in the order in which their first hit does, and inside
  // a group the ranking stays. `hits` is the reordered list, so the arrow keys
  // simply walk through the groups. A group is told apart by its key, not by
  // its heading: two categories may carry the same name.
  const { results, groupOf } = useMemo(() => {
    if (groupBy === 'none') return { results: found, groupOf: () => null };
    const groupOf = (hit: SearchHit): HitGroup => {
      if (groupBy === 'kind') return { key: KIND_LABEL_KEY[hit.kind], label: t(KIND_LABEL_KEY[hit.kind]) };
      // A category's own hit belongs to that category.
      const id = hit.kind === 'category' ? hit.id : hit.categoryId;
      const category = categories.find((c) => c.id === id);
      return category
        ? { key: category.id, label: categoryLabel(t, category) }
        : { key: '', label: t('categories.uncategorized') };
    };
    const groups = new Map<string, SearchHit[]>();
    for (const hit of found.hits) {
      const { key } = groupOf(hit);
      const group = groups.get(key);
      if (group) group.push(hit);
      else groups.set(key, [hit]);
    }
    return {
      results: { ...found, hits: [...groups.values()].flat().slice(0, limit) },
      groupOf,
    };
  }, [found, groupBy, categories, limit, t]);
  const { hits, total } = results;
  const hasMore = total > hits.length;

  const showMore = () => setLimit((current) => current + PAGE_SIZE);

  /**
   * The selection is clamped on *read*, not pulled along by an effect.
   *
   * `hits` is always the beginning of the same sorted list, so `activeIndex`
   * normally points into the target. But if the data set shrinks between two
   * renders — autosave, deleted entry, vault switch — the index would lie
   * beyond it, and that fails silently: no row marked, nothing to
   * scroll, and the next ArrowDown lands somewhere. An effect on `hits`
   * would be the wrong tool, see below.
   */
  const selectedIndex = hits.length ? Math.min(activeIndex, hits.length - 1) : 0;

  // A new hit list starts at the top, and on page one again (the grouping switch resets the highlight itself). Hung on
  // the query and not on `hits`: the array is a new one on every
  // store mutation, and an autosave in the middle of an
  // arrow-key selection would otherwise throw the highlight back to the top.
  useEffect(() => { setActiveIndex(0); setLimit(PAGE_SIZE); }, [effectiveQuery]);

  const openHit = (hit: SearchHit, inNewTab: boolean) => {
    const view = viewForSearchHit(hit);
    if (!view) return;
    if (inNewTab) openInNewTab(view);
    else setActiveView(view);
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (hits.length === 0) return;

    // The exception first: at the end of the list it carries on instead of
    // wrapping, as long as something is still held back. Otherwise the footer
    // would be the only element of the list that can only be operated with the
    // mouse — focus stays in the field, so nobody reaches its place in the
    // tab order. `hits.length` is the first newly released row, because
    // the longer list begins with the shorter one.
    if (e.key === 'ArrowDown' && hasMore && selectedIndex === hits.length - 1) {
      e.preventDefault();
      showMore();
      setActiveIndex(hits.length);
      return;
    }
    // Then the rule.
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(stepRow(e.key, selectedIndex, hits.length) ?? selectedIndex);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const hit = hits[selectedIndex];
      if (hit) openHit(hit, e.ctrlKey || e.metaKey);
    }
  };

  return (
    <Modal
      title={t('titlebar.search')}
      onClose={onClose}
      widthClassName="w-[560px]"
      bodyClassName="flex-1 flex flex-col overflow-hidden"
      // Fixed instead of maximum height, as with the LinkPicker: the modal is
      // vertically centred and would otherwise jump with the hit count on every keystroke.
      className="overflow-hidden h-[70vh]"
    >
      <div className="modal-rule px-3.5 py-3 border-b flex-shrink-0">
        <SearchField
          inputRef={inputRef}
          type="text"
          value={query}
          onValueChange={setQuery}
          onKeyDown={onKeyDown}
          placeholder={t('search.globalPlaceholder')}
          aria-label={t('titlebar.search')}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={hits.length > 0}
          aria-controls={hits.length ? LISTBOX_ID : undefined}
          // Focus never leaves the field; without this pointer the arrow
          // keys move a selection that only sighted users learn about.
          aria-activedescendant={hits[selectedIndex] ? searchOptionId(LISTBOX_ID, selectedIndex) : undefined}
        />
        <div className="flex items-center gap-2 mt-2.5">
          <span className="search-group-caption">{t('search.groupBy')}</span>
          <SegmentedControl
            size="small"
            ariaLabel={t('search.groupBy')}
            value={groupBy}
            onChange={(value) => {
              setGroupBy(value);
              writeSearchGrouping(value);
              // A new order starts at the top, and the keys keep working.
              setActiveIndex(0);
              inputRef.current?.focus();
            }}
            options={[
              { value: 'none', label: t('search.groupNone') },
              { value: 'category', label: t('search.groupCategory') },
              { value: 'kind', label: t('search.groupKind') },
            ]}
          />
        </div>
      </div>

      <SearchResultList
        results={results}
        groupOf={groupOf}
        showKind={groupBy !== 'kind'}
        pending={pending}
        query={effectiveQuery}
        activeIndex={selectedIndex}
        listboxId={LISTBOX_ID}
        onActiveIndexChange={setActiveIndex}
        onSelect={openHit}
        onShowMore={showMore}
      />
    </Modal>
  );
}
