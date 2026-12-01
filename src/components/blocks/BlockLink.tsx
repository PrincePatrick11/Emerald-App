import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import LinkedEntryPicker, { LinkItemIcon, LinkTarget } from '../sidebar/fields/LinkedEntryPicker';
import { useLinkItems } from '../../hooks/useLinkItems';
import { useCategoryStore } from '../../store/categoryStore';
import { linkFromSlot, normalizeLinkCategoryFilter, passesLinkCategoryFilter, type LinkCategoryFilter } from '../../lib/blocks/toolkit';
import { internalLinkChipHtml, toInternalLinkChip } from '../../lib/internalLinkHtml';
import { linkItemKey, type SuggestionItem } from '../../lib/linkItems';

/**
 * A reference to an entry inside a block, stored as
 * a real link chip in the markup (slot), so that the link table, backlinks and
 * merge import see it. Shared by the field block's link field and the
 * sigil's charging technique.
 */

/** This many suggestions the search shows, like the sidebar's links field. */
const LINK_RESULT_LIMIT = 50;

/**
 * Editing: the chosen entry with "×", otherwise the search. `onChange(null)`
 * removes it.
 */
export function LinkEditor({ slot, onChange, filter }: {
  slot: string | undefined;
  onChange: (html: string | null) => void;
  /** Only targets of these categories are offered; a target already set stays. */
  filter?: LinkCategoryFilter;
}) {
  const { t } = useTranslation();
  const items = useLinkItems();
  const [query, setQuery] = useState('');
  const current = linkFromSlot(slot);
  const categories = useCategoryStore((s) => s.categories);
  // Ignore categories that are gone; a filter with nothing left is no filter.
  const activeFilter = useMemo(
    () => normalizeLinkCategoryFilter(filter, new Set(categories.map((c) => c.id))),
    [filter, categories],
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((i) => passesLinkCategoryFilter(activeFilter, i.categoryId) && i.label.toLowerCase().includes(q))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
      .slice(0, LINK_RESULT_LIMIT);
  }, [items, query, activeFilter]);

  if (current) return <LinkTarget target={current} onRemove={() => onChange(null)} />;
  return (
    <LinkedEntryPicker<SuggestionItem>
      results={results}
      resultKey={linkItemKey}
      onSelect={(item) => onChange(internalLinkChipHtml(toInternalLinkChip(item)))}
      query={query}
      onQueryChange={setQuery}
      placeholder={t('linkPicker.searchPlaceholder')}
      renderResult={(item) => (
        <>
          <LinkItemIcon item={item} />
          <span className="flex-1 truncate">{item.label}</span>
        </>
      )}
    />
  );
}

// The chip of a chosen link lives beside the other link chips; re-exported for the block side.
export { LinkTarget };
