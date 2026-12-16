/**
 * The one way a custom block's definition reaches its copies: a changed
 * "Filter and sort", taken into the copies in entries and templates when the
 * user agrees on the block's page (`BlockDefinitionEditor`). Otherwise copies
 * stay copies (`lib/blocks/definitions.ts`). Part of the Block builder, so it
 * names the fields block (see the exceptions in `architecture/blocks.md`).
 */
import i18n from '../i18n';
import { getDb } from '../lib/db';
import { nowIso } from '../lib/helpers';
import { readContents, rewriteBlocksOfType, type BlockOwner } from '../lib/blockStore';
import { FIELDS_BLOCK_TYPE, fieldFallbackText } from '../lib/blocks/fields';
import { withCopyValueUses } from '../lib/blocks/definitions';
import type { BlockInstance } from '../lib/blocks/types';
import { useEntryStore } from './entryStore';
import { useTemplateStore } from './templateStore';
import { useTemplateDraftStore } from './draftStore';
import { guardKey, useLeaveGuardStore } from './leaveGuardStore';
import { isInEdit, useTabStore } from './tabStore';
import { baselineOf } from './entryEdit';

/** How many copies would change, and how many of those are left alone because their entry or template is being edited. */
export interface CopiesToUpdate {
  count: number;
  busy: number;
}

function rewriteFor(definitionId: string, uses: ReadonlyMap<string, boolean>) {
  const text = fieldFallbackText((key) => i18n.t(key));
  return (block: BlockInstance) => withCopyValueUses(block, definitionId, uses, text);
}

/**
 * Is the owner being edited — open in an area, an entry in edit mode in any
 * tab (changed or not: its edit baseline, which Cancel puts back, holds the
 * old copy), a template with a draft? Its editor holds its own blocks and
 * would write the old switch back, so its copies are left alone.
 */
function beingEdited(): (owner: BlockOwner) => boolean {
  const open = new Set(Object.values(useLeaveGuardStore.getState().guards).map((g) => g.key));
  const tabs = useTabStore.getState();
  const templateDrafts = useTemplateDraftStore.getState().drafts;
  return (owner) => (owner.kind === 'template'
    ? open.has(guardKey('templates', owner.id)) || owner.id in templateDrafts
    : open.has(guardKey('entry', owner.id)) || isInEdit(tabs, 'entry', owner.id) || baselineOf(owner.id) !== undefined);
}

/** The copies of the definition that still say otherwise than `uses` (element ID → "Filter and sort" on). */
export async function copiesWithOtherValueUses(definitionId: string, uses: ReadonlyMap<string, boolean>): Promise<CopiesToUpdate> {
  if (!uses.size) return { count: 0, busy: 0 };
  const db = await getDb();
  const { blocks, skipped } = await rewriteBlocksOfType(db, FIELDS_BLOCK_TYPE, rewriteFor(definitionId, uses), { dryRun: true, skip: beingEdited() });
  return { count: blocks, busy: skipped };
}

/**
 * Sets "Filter and sort" in every copy of the definition as `uses` says —
 * except where the entry or template is being edited — and the content the
 * stores hold for the owners it changed, read anew from the rows. Returns how
 * many copies changed.
 */
export async function applyValueUsesToCopies(definitionId: string, uses: ReadonlyMap<string, boolean>): Promise<number> {
  if (!uses.size) return 0;
  const db = await getDb();
  const { blocks, owners } = await rewriteBlocksOfType(db, FIELDS_BLOCK_TYPE, rewriteFor(definitionId, uses), { now: nowIso(), skip: beingEdited() });
  await refreshStores(owners);
  return blocks;
}

async function contentsOf(kind: BlockOwner['kind'], ids: readonly string[]): Promise<Map<string, string>> {
  return ids.length ? readContents(await getDb(), kind, ids) : new Map();
}

async function refreshStores(owners: readonly BlockOwner[]): Promise<void> {
  if (!owners.length) return;
  const entryIds = owners.filter((o) => o.kind === 'entry').map((o) => o.id);
  const [entries, templates] = await Promise.all([contentsOf('entry', entryIds), contentsOf('template', owners.filter((o) => o.kind === 'template').map((o) => o.id))]);
  useEntryStore.setState((s) => ({
    entries: s.entries.map((e) => {
      const content = entries.get(e.id);
      return content !== undefined && !s.pendingContent?.has(e.id) ? { ...e, content } : e;
    }),
  }));
  useTemplateStore.setState((s) => ({
    templates: s.templates.map((tpl) => {
      const content = templates.get(tpl.id);
      return content !== undefined ? { ...tpl, content } : tpl;
    }),
  }));
  // An entry whose content is still loading may have been read before the
  // rewrite: once it has arrived, it is read again from the rows.
  const pending = entryIds.filter((id) => useEntryStore.getState().pendingContent?.has(id));
  if (pending.length) whenLoaded(pending, () => void reloadEntries(pending));
}

/**
 * Runs `then` once none of `ids` is still waiting for its content — given up
 * when the list of entries is loaded anew (a vault switch, a restore), which
 * reads every row again anyway.
 */
function whenLoaded(ids: readonly string[], then: () => void): void {
  const waiting = () => ids.some((id) => useEntryStore.getState().pendingContent?.has(id));
  const list = useEntryStore.getState().entries;
  const stop = useEntryStore.subscribe((s) => {
    if (s.entries.length !== list.length && !s.pendingContent) {
      stop();
      return;
    }
    if (waiting()) return;
    stop();
    then();
  });
}

async function reloadEntries(ids: readonly string[]): Promise<void> {
  try {
    const fresh = await contentsOf('entry', ids);
    useEntryStore.setState((s) => ({
      entries: s.entries.map((e) => {
        const content = fresh.get(e.id);
        return content !== undefined ? { ...e, content } : e;
      }),
    }));
  } catch (e: unknown) {
    console.error('[definitionCopies] reloading entries failed:', e);
  }
}
