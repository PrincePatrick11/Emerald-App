/**
 * The field blocks the conversion writes: an operation's status as a copy of
 * the custom block "Status" (after the history's `legacyStatus.ts`), and
 * what the old sidebar showed of an entry — journal fields, notes, custom
 * properties — as one field block in the text.
 */
import { createNamedFieldsBlock, elementUses, fieldFallbackText, parseFields, serializeFields, type FieldValue } from '../../lib/blocks/fields';
import '../../lib/blocks/fieldKinds';
import { instantiateDefinition, type BlockDefinition } from '../../lib/blocks/definitions';
import type { ElementDef } from '../../lib/blocks/fieldKinds/fieldKind';
import type { BlockInstance } from '../../lib/blocks/types';
import { flag, str, type OldRow } from './old';
import { fallbackT, type LegacyStrings } from './strings';

/** The definition's fixed ID: every converted vault names the same one. */
export const STATUS_DEFINITION_ID = 'core-status';

/** The definition's uses: in the properties, to filter and sort by. */
const STATUS_USES = { info: false, panel: true, values: true } as const;

/**
 * The converted blocks' fields: in the text only, not again in the properties (decided, F210).
 * With each kind's own `initialUses` this comes to `singleFieldUses` (`lib/blocks/fields.ts`), the switches of a single field added by hand.
 */
const NOT_IN_PROPERTIES = { info: false, panel: false } as const;

/** The two options of a yes/no the old app showed with words of its own. */
const YES = 'yes';
const NO = 'no';

export function statusDefinition(strings: LegacyStrings, now: string): BlockDefinition {
  return {
    id: STATUS_DEFINITION_ID,
    name: strings.status.name,
    icon: '📌',
    elements: [
      // A choice, not a yes/no: the old sidebar said "Active"/"Inactive".
      {
        id: 'active', kind: 'select', label: strings.status.active, uses: { ...STATUS_USES },
        options: [{ id: YES, label: strings.status.active }, { id: NO, label: strings.status.inactive }],
      } as ElementDef,
      { id: 'end-date', kind: 'date', label: strings.status.endDate, uses: { ...STATUS_USES } },
      { id: 'version', kind: 'shorttext', label: strings.status.version, uses: { ...STATUS_USES } },
    ],
    display: { readHideEmpty: true, readOnly: false },
    sort_order: 0,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

/** Was the operation active? Without the column (older rows) it was. */
function isActive(row: OldRow): boolean {
  return row.is_active == null ? true : Number(row.is_active) !== 0;
}

/** Had the operation set any status? "Active" without end date and version was the normal state. */
export function hasStatus(row: OldRow): boolean {
  return !isActive(row) || !!str(row.end_date).trim() || !!str(row.version).trim();
}

/** A date as the date field stores it (`YYYY-MM-DD`); an unreadable one stays as it is. */
function isoDate(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function statusBlock(row: OldRow, def: BlockDefinition, strings: LegacyStrings): BlockInstance {
  const text = fieldFallbackText(fallbackT(strings));
  const block = instantiateDefinition(def, text);
  const model = parseFields(block);
  const values: Record<string, FieldValue> = { active: isActive(row) ? YES : NO };
  if (str(row.end_date).trim()) values['end-date'] = isoDate(str(row.end_date));
  if (str(row.version).trim()) values.version = str(row.version).trim();
  // The copy in the text only; the definition stays as any "Status" block, for blocks added later.
  const elements = model.elements.map((e) => ({ ...e, uses: { ...elementUses(e), ...NOT_IN_PROPERTIES } }));
  return serializeFields(block, { ...model, elements, values: { ...model.values, ...values } }, text);
}

/**
 * One field the conversion writes: its kind, its name, and its content — a
 * value (`value`), the markup of a text or link (`slot`), or for a choice
 * its options' words and the one chosen (`options`, `chosen`).
 */
export interface FieldSpec {
  kind: 'shorttext' | 'text' | 'number' | 'date' | 'toggle' | 'select' | 'link';
  label: string;
  value?: FieldValue;
  slot?: string;
  options?: readonly string[];
  chosen?: number;
}

/** A choice of fixed words, `chosen` the index of the one set. */
export function choiceField(label: string, options: readonly string[], chosen: number | undefined): FieldSpec {
  return { kind: 'select', label, options, chosen };
}

/** The old meta of a yes/no property: its own words for on and off. */
function toggleWords(meta: unknown): { on: string; off: string } {
  try {
    const parsed: unknown = typeof meta === 'string' && meta.trim() ? JSON.parse(meta) : null;
    if (parsed && typeof parsed === 'object') {
      const m = parsed as Record<string, unknown>;
      return { on: typeof m.trueLabel === 'string' ? m.trueLabel.trim() : '', off: typeof m.falseLabel === 'string' ? m.falseLabel.trim() : '' };
    }
  } catch { /* unreadable meta: the old app's words */ }
  return { on: '', off: '' };
}

/**
 * A custom property of 0.1.x as a field: text → short text, number → number,
 * date → date, toggle → a choice of the words the old sidebar showed (its
 * own, or "Active"/"Inactive"), checkbox → yes/no. A number or date that
 * does not read as one stays as text, so that nothing is lost.
 */
function propertyField(row: OldRow, strings: LegacyStrings): FieldSpec {
  const label = str(row.name).trim();
  const raw = row.value == null ? '' : str(row.value);
  const text = (): FieldSpec => ({ kind: 'shorttext', label, value: raw.trim() ? raw : undefined });
  const on = raw === 'true' || raw === '1' || flag(raw);
  switch (str(row.type)) {
    case 'number': {
      if (!raw.trim()) return { kind: 'number', label };
      const n = Number(raw);
      return Number.isFinite(n) ? { kind: 'number', label, value: n } : text();
    }
    case 'date':
      if (!raw.trim()) return { kind: 'date', label };
      return /^\d{4}-\d{2}-\d{2}/.test(raw.trim()) ? { kind: 'date', label, value: raw.trim().slice(0, 10) } : text();
    case 'toggle': {
      const words = toggleWords(row.meta);
      return choiceField(label, [words.on || strings.status.active, words.off || strings.status.inactive], on ? 0 : 1);
    }
    case 'checkbox':
      return { kind: 'toggle', label, value: on };
    default:
      return text();
  }
}

/** The custom properties of one entry as fields, in their order. */
export function propertyFields(rows: readonly OldRow[], strings: LegacyStrings): FieldSpec[] {
  return rows.map((row) => propertyField(row, strings));
}

/**
 * Fields as one field block in the text, not in the properties; `null` for
 * none. Its fields have no definition: views offer them by name and kind,
 * as any field added by hand (`namedField` in `lib/blocks/kinds/fields.ts`).
 */
export function fieldsBlock(fields: readonly FieldSpec[], strings: LegacyStrings): BlockInstance | null {
  if (fields.length === 0) return null;
  const block = createNamedFieldsBlock(fields.map(({ kind, label }) => ({ kind, label })));
  const model = parseFields(block);
  const values: Record<string, FieldValue> = {};
  const slots: Record<string, string> = {};
  const elements = model.elements.map((element, i) => {
    const field = fields[i];
    if (field.slot) slots[element.id] = field.slot;
    if (field.value !== undefined) values[element.id] = field.value;
    const inText: ElementDef = { ...element, uses: { ...elementUses(element), ...NOT_IN_PROPERTIES } };
    if (!field.options) return inText;
    const options = field.options.map((label, n) => ({ id: `o${n + 1}`, label }));
    if (field.chosen !== undefined && options[field.chosen]) values[element.id] = options[field.chosen].id;
    return { ...inText, options } as ElementDef;
  });
  return serializeFields(block, { ...model, elements, values, slots }, fieldFallbackText(fallbackT(strings)));
}
