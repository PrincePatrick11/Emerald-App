import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AreaContext } from '../../layout/areas/AreaContext';
import { LinkedEntriesRows, useLinkedEntries } from '../../sidebar/fields/LinkedEntriesField';
import { SidebarEmpty, SidebarItemRow } from '../../sidebar/fields/SidebarSection';
import { LinkItemIcon } from '../../sidebar/fields/LinkedEntryPicker';
import { TARGET_KIND_LABEL_KEYS } from '../../editors/text/SuggestionList';
import { displayTitle } from '../../../lib/entryTitle';
import { entryLinkedIds } from '../../../lib/blocks/entrySummary';
import { linkItemKey, linkItemsByKey } from '../../../lib/linkItems';
import { sortLinkedTasks, tasksLinkingTo } from '../../../lib/tasks';
import { useLinkItems } from '../../../hooks/useLinkItems';
import { entryDate } from '../../../lib/blocks/toolkit';
import { MOON_PHASE_SYMBOLS, moonPhaseOfDay } from '../../../lib/moonPhase';
import { formatEntryDateLong } from '../../../lib/formatDate';
import type { ContextKind } from '../../../lib/viewStacks';
import { findEntry, useEntryStore } from '../../../store/entryStore';
import { viewOfLinkTarget } from '../../../store/entryViews';
import { useLayoutStore } from '../../../store/layoutStore';
import { linkOf } from '../../../lib/areaLayout';
import { openLinkFrom, selectAreaView, selectContextSource, useTabStore } from '../../../store/tabStore';
import { useTaskStore } from '../../../store/taskStore';
import type { Entry } from '../../../types';

/**
 * A context view: something of the entry another area shows — its links,
 * what links to it, its moon phase. It follows that entry: the one of the
 * area this one is linked to, else of the area worked in last that shows an
 * entry (`selectContextSource`). What its rows open, opens from the entry's
 * area — drawn inside that area's context, so a link's place is shown in that
 * entry's editor, and a locked area sends it on as its links go.
 */
export default function ContextView({ kind, areaId }: { kind: ContextKind; areaId: string }) {
  const { t } = useTranslation();
  const layout = useLayoutStore((s) => s.layout);
  const source = useTabStore((s) => selectContextSource(s, layout, areaId));
  const entryId = useTabStore((s) => {
    const view = source ? selectAreaView(s, source) : null;
    return view?.type === 'entry' ? view.id ?? null : null;
  });
  const entry = useEntryStore((s) => (entryId ? findEntry(s.entries, entryId) : undefined));
  const pending = useEntryStore((s) => !!entryId && !!s.pendingContent?.has(entryId));

  // Its content may still be on the way (the second stage of the load).
  useEffect(() => {
    if (entryId && pending) void useEntryStore.getState().ensureEntryContent(entryId);
  }, [entryId, pending]);

  if (!source || !entry) {
    const linked = !!source && source === linkOf(layout, areaId);
    return <SidebarEmpty>{t(linked ? 'stacks.noEntryLinked' : 'stacks.noEntry')}</SidebarEmpty>;
  }

  return (
    <AreaContext.Provider value={source}>
      <p className="context-view-subject truncate" title={displayTitle(t, 'entry', entry.title)}>
        {displayTitle(t, 'entry', entry.title)}
      </p>
      {kind === 'links' && <LinksContext entry={entry} />}
      {kind === 'backlinks' && <BacklinksContext entry={entry} source={source} />}
      {kind === 'moon' && <MoonContext entry={entry} />}
    </AreaContext.Provider>
  );
}

/** "Linked entries": the rows of the properties window, for the followed entry. */
function LinksContext({ entry }: { entry: Entry }) {
  const linked = useLinkedEntries(entry.content);
  return <div className="flex flex-col gap-px"><LinkedEntriesRows linked={linked} /></div>;
}

/**
 * "Linked here": the entries whose blocks show a link to the entry — the
 * same links "Linked entries" lists for them —, then the tasks that link to
 * it, by hand or in their description, as the entry's Tasks section finds them.
 * An entry whose content is still loading joins once it is there.
 */
function BacklinksContext({ entry, source }: { entry: Entry; source: string }) {
  const { t } = useTranslation();
  const entries = useEntryStore((s) => s.entries);
  const tasks = useTaskStore((s) => s.tasks);
  const taskLinks = useTaskStore((s) => s.links);
  const byKey = linkItemsByKey(useLinkItems());

  const rows = useMemo(() => {
    const items = (kind: 'entry' | 'task', ids: string[]) => ids.flatMap((id) => {
      const item = byKey.get(linkItemKey({ id, targetKind: kind }));
      return item ? [item] : [];
    });
    const fromEntries = entries.filter((other) => other.id !== entry.id && entryLinkedIds(other).has(entry.id)).map((e) => e.id);
    const fromTasks = sortLinkedTasks(tasksLinkingTo(tasks, taskLinks, entry.id)).map((task) => task.id);
    return [
      ...items('entry', fromEntries).sort((a, b) => a.label.localeCompare(b.label)),
      ...items('task', fromTasks),
    ];
  }, [entries, tasks, taskLinks, byKey, entry.id]);

  if (!rows.length) return <SidebarEmpty>{t('stacks.noBacklinks')}</SidebarEmpty>;

  return (
    <div className="flex flex-col gap-px">
      {rows.map((item) => (
        <SidebarItemRow
          key={linkItemKey(item)}
          icon={<LinkItemIcon item={item} />}
          label={item.label}
          meta={item.categoryLabel || t(TARGET_KIND_LABEL_KEYS[item.targetKind])}
          onClick={() => openLinkFrom(viewOfLinkTarget(item.targetKind, item.id), source)}
        />
      ))}
    </div>
  );
}

/**
 * "Moon phase": the phase on the entry's day, large, with its name and the
 * day — the day it was created, the one the entry's own moon block shows
 * unless that one is set to a moment of its own.
 */
function MoonContext({ entry }: { entry: Entry }) {
  const { t } = useTranslation();
  const phase = moonPhaseOfDay(entryDate(entry));
  if (!phase) return null;
  return (
    <div className="context-moon">
      <span className="context-moon-symbol" aria-hidden>{MOON_PHASE_SYMBOLS[phase]}</span>
      <span className="context-moon-name">{t(`moonPhase.${phase}`)}</span>
      <span className="context-moon-day">{formatEntryDateLong(entry.created_at)}</span>
    </div>
  );
}
