import { generateId, isRecord } from '../helpers';
import { fieldKindOf } from './fieldKinds';
import type { PrefillRemap } from './fieldKinds/fieldKind';
import {
  canUse, DEFAULT_DISPLAY, elementUses, FIELDS_BLOCK_TYPE, isReadableElement, parseDisplay, parseElements, parseFields, prefillStored, reportElementRefs,
  serializeFields, upgradedElement, withFieldStored, withFieldUse,
  type DisplayRules, type ElementDef, type FallbackText, type FieldsModel,
} from './fields';
import { remapIdsDeep } from './blockJson';
import { RefReporter, type BlockRefKind } from './toolkit';
import { BLOCK_ATTR, type BlockInstance } from './types';

/**
 * Custom blocks (blocks view, table `block_definitions`): a definition
 * is the template from which a field block with several elements is copied.
 *
 * The model is **copies, without any link**: an inserted block carries
 * elements, display rules, name and icon itself and notes where it came from
 * only quietly (`definition`). A change to the definition therefore changes no
 * existing entry by itself. The one exception is asked for: a changed "Filter
 * and sort" can be taken into the copies when the user agrees
 * (`changedValueUses`, `withCopyValueUses`, `store/definitionCopies.ts`).
 */

/** The display rules of a definition: those of the field block, copied into each block made from it. */
export type DefinitionDisplay = DisplayRules;

export const DEFAULT_DEFINITION_DISPLAY: DefinitionDisplay = { ...DEFAULT_DISPLAY };

/** The emoji of a new definition — also the column default in `schema.ts`. */
export const DEFAULT_DEFINITION_ICON = '🧩';

/**
 * A definition ID from a foreign source (backup, `.emerald`): only harmless
 * characters. One shared rule for both import paths.
 */
export function isDefinitionId(id: unknown): id is string {
  return typeof id === 'string' && /^[\w-]{1,100}$/.test(id);
}

export interface BlockDefinition {
  id: string;
  name: string;
  /** Emoji. */
  icon: string;
  elements: ElementDef[];
  display: DefinitionDisplay;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** The definition as a database row — `elements`/`display` as JSON text. */
export function definitionToRow(def: BlockDefinition) {
  return { ...def, elements: JSON.stringify(def.elements), display: JSON.stringify(def.display) };
}

/** The element as a copy carries it: without a default — that has already become a value there. */
function elementForCopy(element: ElementDef): ElementDef {
  const { defaultValue: _defaultValue, ...rest } = element;
  return rest;
}

function parseJsonText(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * The elements of a definition from its JSON column — validated like the copy
 * in the content.
 */
export function parseDefinitionElements(raw: unknown): ElementDef[] {
  return parseElements(parseJsonText(raw));
}

export function parseDefinitionDisplay(raw: unknown): DefinitionDisplay {
  return parseDisplay(parseJsonText(raw));
}

/**
 * The image files that a definition's defaults name. They appear in no
 * content until a copy is made — backup, `.emerald` and the image cleanup
 * therefore have to know them specifically. Each kind says what its prefill
 * points at.
 */
export function definitionImageRefs(elements: readonly ElementDef[]): string[] {
  return definitionRefs(elements, 'image');
}

/**
 * The categories a definition's elements name in their settings (a link
 * field's filter) — what an import brings along and points at the categories
 * there (`remapDefinitionCategories`), as for a copy in the content.
 */
export function definitionCategoryRefs(elements: readonly ElementDef[]): string[] {
  return definitionRefs(elements, 'category');
}

function definitionRefs(elements: readonly ElementDef[], kind: BlockRefKind): string[] {
  const report = new RefReporter();
  for (const element of elements) reportElementRefs(element, report);
  return report.refs.filter((ref) => ref.kind === kind).map((ref) => ref.target);
}

/**
 * The `elements` of a definition row with the categories its elements name
 * (`definitionCategoryRefs`) pointed at others (`category`; `undefined` keeps an
 * ID) — an import's at the ones here, a category merge's at the one that stays — only those IDs, in an
 * element's settings, as `remapBlock` does for a copy's config; its prefill
 * (`defaultValue`) is a value and stays. Unreadable input comes back unchanged.
 */
export function remapDefinitionCategories(rawElements: unknown, category: (id: string) => string | undefined): unknown {
  const given = new Set(definitionCategoryRefs(parseDefinitionElements(rawElements)));
  if (!given.size) return rawElements;
  const parsed = parseJsonText(rawElements);
  if (!Array.isArray(parsed)) return rawElements;
  const id = (value: string) => (given.has(value) ? category(value) : undefined);
  let changed = false;
  const remapped = parsed.map((el: unknown) => {
    if (!isRecord(el)) return el;
    const { defaultValue, ...settings } = el;
    const r = remapIdsDeep(settings, id);
    if (!r.changed) return el;
    changed = true;
    return defaultValue === undefined ? r.value : { ...(r.value as Record<string, unknown>), defaultValue };
  });
  if (!changed) return rawElements;
  return typeof rawElements === 'string' ? JSON.stringify(remapped) : remapped;
}

/** A link target as the import resolves it — `null` means: does not exist here. */
export type LinkDefaultResolver = PrefillRemap['link'];

/**
 * The `elements` of a definition row from a foreign source with rewritten
 * defaults, each as its kind maps it: image names via `image`, link targets
 * via `link` (merge import by the copies' fresh IDs, `.emerald` by the ID of
 * an entry of the same file). A prefill its kind drops (a link whose target is
 * not there) is taken out — otherwise every new copy would carry a chip
 * pointing nowhere. An element of an older data version is brought up first;
 * unreadable input, kinds this app does not know and an element of a newer
 * version come back unchanged; reading validates anyway.
 */
export function remapDefinitionDefaults(
  rawElements: unknown,
  image: (name: string) => string,
  link: LinkDefaultResolver = (target) => target,
): unknown {
  const parsed = parseJsonText(rawElements);
  if (!Array.isArray(parsed)) return rawElements;
  const remapped = parsed.map((el: unknown) => {
    if (!isRecord(el) || el.defaultValue === undefined || typeof el.kind !== 'string' || !isReadableElement(el)) return el;
    const remap = fieldKindOf(el.kind)?.prefill?.remap;
    if (!remap) return el;
    const up = upgradedElement(el, { value: undefined, slot: undefined }).raw as Record<string, unknown>;
    const value = remap(up.defaultValue, { image, link });
    if (value === undefined) {
      const { defaultValue: _dropped, ...rest } = up;
      return rest;
    }
    return { ...up, defaultValue: value };
  });
  return typeof rawElements === 'string' ? JSON.stringify(remapped) : remapped;
}

/**
 * The elements' prefills — what a new copy receives, each as its kind makes
 * a value or a slot of it (a checklist's items with IDs of their own).
 */
function withPrefills(model: FieldsModel, elements: readonly ElementDef[]): { model: FieldsModel; filled: boolean } {
  let filled = false;
  for (const element of elements) {
    const stored = prefillStored(element, true);
    if (stored === undefined) continue;
    model = withFieldStored(model, element, stored);
    filled = true;
  }
  return { model, filled };
}

/**
 * A new block as a copy of the definition, prefilled with the defaults. `text` writes the readable fallback of these
 * values so that search and export find them right away.
 */
export function instantiateDefinition(def: BlockDefinition, text: FallbackText): BlockInstance {
  const { elements } = def;
  const attrs: Record<string, string> = {
    [BLOCK_ATTR.config]: JSON.stringify({
      elements: elements.map(elementForCopy),
      display: def.display,
      name: def.name,
      icon: def.icon,
      // Where the copy came from — a note for the `.emerald` export, not a link.
      definition: def.id,
    }),
  };
  const block: BlockInstance = { id: generateId(), type: FIELDS_BLOCK_TYPE, html: '', attrs };
  const prefilled = withPrefills(parseFields(block), elements);
  return prefilled.filled ? serializeFields(block, prefilled.model, text) : block;
}

/**
 * The fields whose "Filter and sort" (`FieldUses.values`) a save of the
 * definition switched, by element ID, with the new state. Fields new in the
 * save are left out: no copy carries them.
 */
export function changedValueUses(before: readonly ElementDef[], after: readonly ElementDef[]): Map<string, boolean> {
  const old = new Map(before.map((e) => [e.id, elementUses(e).values]));
  const changed = new Map<string, boolean>();
  for (const element of after) {
    const was = old.get(element.id);
    const now = elementUses(element).values;
    if (was !== undefined && was !== now) changed.set(element.id, now);
  }
  return changed;
}

/**
 * A copy of definition `definitionId` with its fields' "Filter and sort" set
 * as `uses` says (element ID → on) — `null` when the block is no readable
 * copy of it or already says so everywhere. Only that switch changes; values,
 * names and the other uses stay as the copy has them.
 */
export function withCopyValueUses(
  block: BlockInstance, definitionId: string, uses: ReadonlyMap<string, boolean>, text: FallbackText,
): BlockInstance | null {
  if (block.type !== FIELDS_BLOCK_TYPE) return null;
  const model = parseFields(block);
  if (model.broken || model.definition !== definitionId) return null;
  let changed = false;
  const elements = model.elements.map((element) => {
    const on = uses.get(element.id);
    if (on === undefined || !canUse(element.kind, 'values') || elementUses(element).values === on) return element;
    changed = true;
    return withFieldUse(element, 'values', on);
  });
  return changed ? serializeFields(block, { ...model, elements }, text) : null;
}
