/**
 * What the chosen entries of a vault or a backup need of the other kinds —
 * the hint on the packing list's entries card ("needs categories · tags ·
 * images") and the amber edge of a card left out. Without React; the export
 * menu and the import window share it.
 */
import { endOfDay, isValid, parseISO, startOfDay } from 'date-fns';
import type { EntryFact, EntrySelection, KindSelection } from './dbBackup';

/** The kinds an entry can need. */
export const NEEDED_KINDS = ['includeCategories', 'includeTags', 'includeImages'] as const;
export type NeededKind = (typeof NEEDED_KINDS)[number];

export interface Need {
  kind: NeededKind;
  /** Left out, and some chosen entries lose it. */
  missing: boolean;
  /** Left out, but the vault has what they need (found by ID, a category on a merge also by name). */
  here: boolean;
  /** How many chosen entries lose it. */
  losing: number;
}

/** Whether the vault has a category or tag the file names. */
export interface NeedContext {
  categoryHere?: (id: string) => boolean;
  tagHere?: (id: string) => boolean;
}

/** The entries a selection takes: by category, and on export by the trash and the period. */
export function chosenFacts(
  facts: readonly EntryFact[],
  selection: EntrySelection,
  limits: { includeDeleted?: boolean; dateFrom?: string; dateTo?: string } = { includeDeleted: true },
): EntryFact[] {
  const day = (s: string | undefined) => (s && isValid(parseISO(s)) ? parseISO(s) : null);
  let [from, to] = [day(limits.dateFrom), day(limits.dateTo)];
  if (from && to && from > to) [from, to] = [to, from];
  const fromIso = from ? startOfDay(from).toISOString() : null;
  const toIso = to ? endOfDay(to).toISOString() : null;
  return facts.filter((fact) => {
    if (fact.deleted && !limits.includeDeleted) return false;
    if (fromIso && fact.created < fromIso) return false;
    if (toIso && fact.created > toIso) return false;
    if (fact.category === null) return selection.includeUncategorized;
    return selection.categoryIds === null || selection.categoryIds.includes(fact.category);
  });
}

/** What the chosen entries need, in the order of the cards; a kind none of them needs is left out. */
export function entryNeeds(chosen: readonly EntryFact[], kinds: KindSelection, context: NeedContext = {}): Need[] {
  const out: Need[] = [];
  for (const kind of NEEDED_KINDS) {
    const needing = chosen.filter((fact) => (
      kind === 'includeCategories' ? fact.category !== null : kind === 'includeTags' ? fact.tags.length > 0 : fact.images
    ));
    if (!needing.length) continue;
    if (kinds[kind]) {
      out.push({ kind, missing: false, here: false, losing: 0 });
      continue;
    }
    // What the vault has already (`context`) takes them.
    const losing = needing.filter((fact) => (
      kind === 'includeCategories' ? !context.categoryHere?.(fact.category!)
        : kind === 'includeTags' ? fact.tags.some((id) => !context.tagHere?.(id))
        : true
    )).length;
    out.push({ kind, missing: losing > 0, here: losing === 0, losing });
  }
  return out;
}
