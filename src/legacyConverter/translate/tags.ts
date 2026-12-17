/**
 * Tags. 0.1.x rows name their tags (a JSON array of names); today
 * they hold IDs. A name is found case-insensitively; a name without a tag row
 * becomes a new tag. A tag in the trash stays there — and since 0.1.x took a
 * trashed tag off its rows (remembering them in `affected_ids`) while today a
 * trashed tag keeps its links, those rows get it back.
 */
import type { ModelTag } from '../types';
import { str, strOrNull, stringList, type OldData } from './old';

/** The colour 0.1.x gave a new tag. */
const DEFAULT_TAG_COLOR = '#8347ff';

/**
 * The altar block's storage tag (`blocks/kinds/canvas.ts`): the pictures of
 * the old altar library go under it. Copied, not imported: that module brings
 * the type's icons and components, which the Node check (`check.mjs`) cannot
 * load.
 */
export const ALTAR_LIBRARY_TAG = { id: 'altar-library', name: 'Altar Library' } as const;

export interface Tags {
  rows: ModelTag[];
  /** The IDs of a row's tag column (names), plus those of trashed tags that held the row; each once, in order. */
  forRow(rowId: string, names: unknown): string[];
  /** The ID of the tag of this name, made if there is none. */
  named(name: string): string;
}

const keyOf = (name: string) => name.trim().toLowerCase();

export function buildTags(old: OldData, newId: () => string): Tags {
  const rows: ModelTag[] = [];
  const byKey = new Map<string, ModelTag>();
  const restored = new Map<string, string[]>();

  for (const row of old.tags) {
    const name = str(row.name).trim();
    const key = keyOf(name);
    if (!name || byKey.has(key)) continue;
    const tag: ModelTag = {
      id: str(row.id) || newId(),
      name,
      color: str(row.color) || DEFAULT_TAG_COLOR,
      deleted_at: strOrNull(row.deleted_at),
    };
    rows.push(tag);
    byKey.set(key, tag);
    if (tag.deleted_at) {
      for (const id of stringList(row.affected_ids)) {
        const list = restored.get(id) ?? [];
        list.push(tag.id);
        restored.set(id, list);
      }
    }
  }

  const named = (raw: string): string => {
    const name = raw.trim();
    const key = keyOf(name);
    let tag = byKey.get(key);
    if (!tag) {
      tag = { id: key === keyOf(ALTAR_LIBRARY_TAG.name) ? ALTAR_LIBRARY_TAG.id : newId(), name, color: DEFAULT_TAG_COLOR, deleted_at: null };
      rows.push(tag);
      byKey.set(key, tag);
    }
    return tag.id;
  };

  return {
    rows,
    named,
    forRow(rowId, names) {
      const ids = stringList(names).filter((n) => n.trim()).map(named);
      ids.push(...(restored.get(rowId) ?? []));
      return [...new Set(ids)];
    },
  };
}
