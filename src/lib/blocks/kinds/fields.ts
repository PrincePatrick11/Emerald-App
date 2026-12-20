import { SlidersHorizontal } from 'lucide-react';
import type {
  BlockExportPart, BlockExportValue, BlockFieldData, BlockFieldValue, BlockPreset, BlockPropertyRow, BlockTypeDef, BlockValue,
  BlockValueGroup, BlockValueKind, BlockValueOffer, BlockValueOption, ValueOfferContext,
} from '../blockType';
import { FIELD_VALUE_PREFIX, nameForm, valueLabel } from '../blockType';
import { fieldKinds } from '../fieldKinds';
import {
  createFieldsBlock, elementKind, elementUses, fieldFallbackText, fieldLabel, fieldRead, FIELDS_BLOCK_TYPE, isElementEmpty, isHiddenInRead,
  parseFields, reportElementRefs, serializeFields, withFieldStored,
  type ElementDef, type FieldUse, type FieldsModel,
} from '../fields';
import type { ListInfoPart } from '../listInfo';
import { htmlPlainText } from '../plainText';
import { blockTypeTextKey, type RefReporter } from '../toolkit';
import type { BlockInstance } from '../types';

/**
 * The fields block's interfaces. Each one asks the fields' kinds
 * (`FieldKindDef`, `fieldKinds.ts`) and names none of them.
 */

/** Every slot reports the link chips and pictures of its markup; each element what its kind says its prefill and settings point at. */
function fieldsRefs(block: BlockInstance, report: RefReporter): void {
  const model = parseFields(block);
  for (const html of Object.values(model.slots)) report.markup(html);
  report.icon(model.icon);
  for (const element of model.elements) reportElementRefs(element, report);
}

/**
 * The block without its link to `target`, as each field's kind takes it out
 * (a link field emptied, a chip in a text turned into its word). Text fields
 * with a mounted editor are reached through the editor first (the stack's
 * link requests); this is for the rest.
 */
function fieldsWithoutLink(block: BlockInstance, target: string, t: (key: string) => string): BlockInstance {
  let model = parseFields(block);
  let changed = false;
  for (const element of model.elements) {
    const slot = model.slots[element.id];
    const without = slot ? elementKind(element).withoutLink?.(slot, target) : undefined;
    if (without === undefined) continue;
    model = withFieldStored(model, element, without ?? undefined);
    changed = true;
  }
  return changed ? serializeFields(block, model, fieldFallbackText(t)) : block;
}

/** A field's value as the info line, the panel and the views take it — `null` for empty or none (its kind's `value`). */
function fieldValue(element: ElementDef, model: FieldsModel): BlockValue | null {
  return isElementEmpty(element, model) ? null : elementKind(element).value(fieldRead(element, model));
}

/** The key a field is filtered and sorted by: the same in every copy of one custom block. */
const fieldValueKey = (element: ElementDef) => `${FIELD_VALUE_PREFIX}${element.id}`;

/**
 * A short, stable code of a name — stored keys allow neither spaces nor
 * umlauts (`isValueKey`). Two FNV-1a runs, 64 bits: names that differ get
 * the same code practically never.
 */
function nameCode(name: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x811c9dc5) >>> 0;
  }
  // Fixed widths: two halves of varying length could otherwise join to the same code.
  return a.toString(36).padStart(7, '0') + b.toString(36).padStart(7, '0');
}

/**
 * The key of a field of no custom block (a single field, a block of a
 * template, one the converter wrote): its kind of value and its name — the
 * same for every field of that name and kind in every entry. A colon cannot
 * be in an element ID, so it never meets `fieldValueKey`.
 */
const namedValueKey = (kind: BlockValueKind, name: string) => `${FIELD_VALUE_PREFIX}name:${kind}:${nameCode(nameForm(name))}`;

/** A choice's option among fields of one name: by its words, as the user tells them apart. */
const namedOptionId = (label: string) => `n${nameCode(nameForm(label))}`;

/** Does the field take part in views — switched on ("Filter and sort") and of a kind that can be filtered by? */
const offersValue = (element: ElementDef) => !!elementKind(element).filter && elementUses(element).values;

/** A field's value as views test it — `null` for empty or none (its kind's `filter.value`). */
function fieldFilterValue(element: ElementDef, model: FieldsModel): BlockFieldData | null {
  const filter = elementKind(element).filter;
  return !filter || isElementEmpty(element, model) ? null : filter.value(fieldRead(element, model));
}

/** A field's offer in the catalog, if it is switched on for views and its kind can be filtered by. */
function fieldOffer(element: ElementDef): BlockValueOffer | null {
  const filter = elementKind(element).filter;
  if (!filter || !offersValue(element)) return null;
  return {
    key: fieldValueKey(element),
    ...fieldLabel(element),
    kind: filter.kind,
    ...(filter.options ? { options: filter.options(element) } : {}),
    sortable: filter.sortable,
  };
}

/**
 * A field of no custom block as views take it: under its name and kind of
 * value (`namedValueKey`), with its own offer, so that the entries holding
 * fields of that name offer it (`BlockFieldValue.offer`). A choice compares
 * by its options' words, since each such field has options of its own.
 * `null` for a field without a name of its own: nothing ties it to another.
 */
function namedField(element: ElementDef, value: BlockFieldData | null): Pick<BlockFieldValue, 'key' | 'value' | 'offer'> | null {
  const filter = elementKind(element).filter;
  const name = element.label.trim();
  if (!filter || !name) return null;
  const key = namedValueKey(filter.kind, name);
  const own = filter.options?.(element) ?? [];
  // A field's options carry the user's own words (`label`), no text key.
  const words = (option: BlockValueOption) => valueLabel(option, String);
  const chosen = value?.kind === 'choice' ? own.find((o) => o.id === value.option) : undefined;
  // Only the option chosen: the offer's options are those the entries hold now (`openOptions`).
  const options = chosen ? [{ id: namedOptionId(words(chosen)), label: words(chosen) }] : [];
  return {
    key,
    value: value?.kind === 'choice' ? (chosen ? { kind: 'choice', option: namedOptionId(words(chosen)) } : null) : value,
    offer: { key, label: name, kind: filter.kind, ...(filter.options ? { options } : {}), sortable: filter.sortable },
  };
}

/**
 * A copy's field as the entries offer it, for when the vault lacks its custom
 * block (imported without it, or deleted since): the copy carries the field,
 * so a view can still filter by it. Of a choice only the option chosen, as
 * for fields of no custom block. The custom block's own offer, where it is
 * here, comes first (`valueCatalogOf`).
 */
function copyOffer(element: ElementDef, value: BlockFieldData | null): BlockValueOffer | undefined {
  const offer = fieldOffer(element);
  if (!offer?.options) return offer ?? undefined;
  return { ...offer, options: offer.options.filter((o) => value?.kind === 'choice' && o.id === value.option) };
}

/**
 * The catalog of the fields block: one group per custom block, with the
 * fields its definition switches on for views ("Filter and sort"). A copy
 * carries its own switches (copies, no link): one made before a field was
 * switched on gives no value for it until changed there too. Fields of no
 * custom block have an ID of their own in every entry: they are offered by
 * name, by the entries that hold them (`namedField`).
 */
function fieldOffers(ctx: ValueOfferContext): BlockValueGroup[] {
  return ctx.definitions.flatMap((def) => {
    const offers = (def.elements as ElementDef[]).flatMap((element) => fieldOffer(element) ?? []);
    return offers.length
      ? [{ id: def.id, name: def.name.trim() ? { label: def.name.trim() } : { labelKey: 'blocks.library.untitled' }, glyph: def.icon || SlidersHorizontal, custom: true, offers }]
      : [];
  });
}

/**
 * The fields of a readable block used so, in block order, each with its key
 * and value. The key is the element's ID: every copy of one custom block
 * carries the same IDs, so its field has the same key in every entry. An
 * empty field ranks after a filled one, so that of two copies in an entry
 * the filled one speaks.
 */
function usedFields(block: BlockInstance, use: FieldUse) {
  const model = parseFields(block);
  return model.elements
    .filter((element) => elementUses(element)[use])
    .map((element) => {
      const value = fieldValue(element, model);
      return { key: fieldValueKey(element), ...fieldLabel(element), value, rank: value === null ? 1 : 0, element };
    });
}

/** The type's marker in the raw content — the cheap pre-check of lists. */
const mayHold = (content: string) => content.includes(FIELDS_BLOCK_TYPE);

/** A field's value as the export shows it — `null` for empty (a dash): its kind's `exportValue` (markup, a picture), else its `value`. */
function fieldExportValue(element: ElementDef, model: FieldsModel): BlockExportValue | null {
  if (isElementEmpty(element, model)) return null;
  const kind = elementKind(element);
  const field = fieldRead(element, model);
  return kind.exportValue ? kind.exportValue(field) : kind.value(field);
}

/** What read mode shows: a row per field it shows (empty ones missing as the display rule says). */
function fieldsExport(block: BlockInstance): BlockExportPart[] {
  const model = parseFields(block);
  return model.elements
    .filter((element) => !isHiddenInRead(element, model))
    .map((element): BlockExportPart => ({ kind: 'row', ...fieldLabel(element), value: fieldExportValue(element, model) }));
}

/** "Add block" offers a single field of each kind that says where (no text field: one inserts the text block). */
const FIELD_PRESETS: readonly BlockPreset[] = fieldKinds().flatMap((kind) => (kind.presetGroup
  ? [{
      id: `field.${kind.id}`,
      labelKey: kind.labelKey,
      icon: kind.icon,
      group: kind.presetGroup,
      create: () => createFieldsBlock(kind.id),
    }]
  : []));

/** The fields block: user-built blocks and single fields. */
export const fieldsBlockType: BlockTypeDef = {
  id: FIELDS_BLOCK_TYPE,
  origin: 'core',
  icon: SlidersHorizontal,
  labelKey: blockTypeTextKey(FIELDS_BLOCK_TYPE, 'label'),
  descriptionKey: blockTypeTextKey(FIELDS_BLOCK_TYPE, 'description'),
  group: 'fields',
  dataVersion: 1,
  presets: FIELD_PRESETS,
  isBroken: (block) => parseFields(block).broken,
  // Its fields whose kind is a text editor are editors of the stack's, under the element's ID.
  textEditors: (block) => parseFields(block).elements.filter((el) => elementKind(el).textEditor).map((el) => el.id),
  // Each field as its settings say (`FieldUses`): the short info line shows the value alone, the long one and the panel "Field: value".
  listInfo: {
    mayContribute: mayHold,
    parts: (block) => usedFields(block, 'info').map(({ element: _element, ...field }): ListInfoPart => field),
  },
  properties: {
    mayContribute: mayHold,
    rows: (block) => usedFields(block, 'panel')
      .flatMap(({ element: _element, rank: _rank, value, ...field }): BlockPropertyRow[] => (value ? [{ ...field, value }] : [])),
    overridable: { icon: true, cover: true },
    // A copy of a custom block carries its name and emoji; a single field is named and iconed after its label or kind.
    name: (block) => {
      const model = parseFields(block);
      const single = model.elements.length === 1 ? model.elements[0] : null;
      return {
        name: model.name.trim() ? { label: model.name.trim() } : single ? fieldLabel(single) : undefined,
        glyph: model.icon || (single ? elementKind(single).icon : undefined),
      };
    },
  },
  values: {
    offers: fieldOffers,
    // A field its custom block switched off for views: a copy still switched on does not bring it back.
    withheld: (ctx) => ctx.definitions.flatMap((def) => (def.elements as ElementDef[]).filter((element) => !fieldOffer(element)).map(fieldValueKey)),
    mayContribute: mayHold,
    read: (block) => {
      const model = parseFields(block);
      return model.elements
        .filter(offersValue)
        .flatMap((element): BlockFieldValue[] => {
          const value = fieldFilterValue(element, model);
          const rank = value === null ? 1 : 0;
          if (model.definition) return [{ key: fieldValueKey(element), value, rank, offer: copyOffer(element, value) }];
          const named = namedField(element, value);
          return named ? [{ ...named, rank }] : [];
        });
    },
  },
  // The readable fallback (`<dl>`) is what there is to find.
  searchText: (block) => htmlPlainText(block.html),
  export: fieldsExport,
  refs: fieldsRefs,
  withoutLink: fieldsWithoutLink,
};
