import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useAreaId, useShowHere } from '../../layout/areas/AreaContext';
import SidebarSection, { SidebarEmpty, SidebarItemRow } from './SidebarSection';
import { useLinkItems } from '../../../hooks/useLinkItems';
import { LinkItemIcon } from './LinkedEntryPicker';
import { requestEntryLinkReveal } from '../../../lib/links';
import { extractInternalLinks } from '../../../lib/internalLinkHtml';
import { linkedIdsOf } from '../../../lib/blocks/blockRefs';
import { viewOfLinkTarget } from '../../../store/entryViews';
import {
  byCategory, linkItemKey as itemKey, linkItemsByKey, resolveLink, type ResolvedLink as LinkedRow,
} from '../../../lib/linkItems';
import { TARGET_KIND_LABEL_KEYS, type SuggestionItem } from '../../editors/text/SuggestionList';

interface Props {
  /** The stored HTML content of the entry, the source of the list. */
  content: string;
}

/** Open/closed state of the links. */
const OPEN_KEY = 'entry-sidebar-links-open';

/**
 * The links of an entry, sorted by category: what its blocks report as
 * linked (`linkedIdsOf` — what the link directory holds for its blocks, but
 * from the content being edited), each shown with what its chip stored (title, kind).
 *
 * A target in the trash or deleted for good keeps its row, with the title the
 * chip stored, at the end of the list — like the chip in the text it stays
 * until it is removed, and comes back to life when the target is restored.
 */
function useLinkedEntries(content: string): LinkedRow[] {
  const { t } = useTranslation();
  // Cached per list (`linkItemsByKey`), so the memo below only reruns on a change.
  const byKey = linkItemsByKey(useLinkItems());
  return useMemo(() => {
    const seen = new Set<string>();
    const live: SuggestionItem[] = [];
    const gone: SuggestionItem[] = [];
    // Which entries: what the blocks report as shown links (not a prefill, not
    // a drawing's pictures); the chip supplies title and kind for each.
    const linked = linkedIdsOf(content);
    const chips = extractInternalLinks(content).filter((link) => linked.has(link.id));
    for (const link of chips) {
      const key = itemKey(link);
      if (seen.has(key)) continue;
      seen.add(key);
      const row = resolveLink(byKey, link, t);
      (row.gone ? gone : live).push(row.item);
    }
    // Sorted by category, not in text order: links of the same kind
    // thus stand together, regardless of when they got into the
    // entry.
    return [
      ...live.sort(byCategory).map((item) => ({ item, gone: false })),
      ...gone.sort((a, b) => a.label.localeCompare(b.label)).map((item) => ({ item, gone: true })),
    ];
  }, [content, byKey, t]);
}

/** Assignment on the right of a row: the category, else entry/task — or that it is gone. */
function rowMeta(t: TFunction, { item, gone }: LinkedRow): string {
  if (gone) return t('properties.linkGone');
  return item.categoryLabel || t(TARGET_KIND_LABEL_KEYS[item.targetKind]);
}

/**
 * A click shows the place in the entry where the link stands. Only if the
 * editor does not find it does it go to the linked entry itself.
 */
function useRevealLink() {
  const areaId = useAreaId();
  const showHere = useShowHere();
  return ({ item, gone }: LinkedRow) => {
    if (requestEntryLinkReveal(item, areaId)) return;
    // A gone target has no view to open.
    if (!gone) showHere(viewOfLinkTarget(item.targetKind, item.id));
  };
}

/**
 * The links in the read view: a section with a counter, one row per link:
 * icon, title, and on the right the category (entry/task if there is none).
 */
export function LinkedEntriesSection({ content }: Props) {
  const { t } = useTranslation();
  const linked = useLinkedEntries(content);
  const reveal = useRevealLink();
  return (
    <SidebarSection storageKey={OPEN_KEY} label={t('properties.linkedEntries')} count={linked.length}>
      {linked.length === 0 && <SidebarEmpty>{t('properties.noLinkedEntries')}</SidebarEmpty>}
      {linked.map((row) => (
        <SidebarItemRow
          key={itemKey(row.item)}
          icon={<LinkItemIcon item={row.item} />}
          label={row.item.label}
          meta={rowMeta(t, row)}
          gone={row.gone}
          onClick={() => reveal(row)}
        />
      ))}
    </SidebarSection>
  );
}
