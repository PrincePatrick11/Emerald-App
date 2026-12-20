import type { BlockFieldData, BlockValueKind, BlockValueOffer } from './blockType';
import { linkValueTitle, type LinkTitleOf } from './blockValue';
import { asRecord } from '../helpers';

/**
 * Conditions on block values — the comparisons a view's section filters by,
 * and the order it sorts by. They hang on the kind of value
 * (`BlockValueKind`), never on a block type: a type declares its values
 * (`BlockValues.offers`), and every value of the same kind is compared the
 * same way. Pure, so the checks run it under Node.
 *
 * A condition names a value by its key, a comparison and — where the
 * comparison needs one — an argument. One that lacks its argument is
 * incomplete: it is shown, but does not filter (`conditionComplete`).
 */

/** Every comparison, by its stored name. */
export type ConditionOp =
  | 'lastDays' | 'nextDays' | 'before' | 'after'
  | 'eq' | 'gt' | 'lt'
  | 'is' | 'isNot'
  | 'linksTo'
  | 'contains'
  | 'empty';

/** The comparisons each kind offers, in the menu's order; the first is a new condition's. */
export const CONDITION_OPS: Readonly<Record<BlockValueKind, readonly ConditionOp[]>> = {
  date: ['lastDays', 'nextDays', 'before', 'after', 'empty'],
  number: ['eq', 'gt', 'lt', 'empty'],
  choice: ['is', 'isNot', 'empty'],
  bool: ['is'],
  link: ['linksTo', 'empty'],
  text: ['contains', 'empty'],
};

const ALL_OPS = new Set<string>(Object.values(CONDITION_OPS).flat());

/** The target of "links to": an entry or task, with its title when chosen (shown once the target is gone). */
export interface ConditionLink {
  id: string;
  targetKind: string;
  label: string;
}

export type ConditionArg = number | string | boolean | ConditionLink;

/** One condition of a section: the value (`key`), the comparison and its argument. */
export interface ValueCondition {
  key: string;
  op: ConditionOp;
  arg?: ConditionArg;
}

/**
 * What a comparison's argument is — and so the control the row shows for
 * it: a number of days, a day, a number, an option of the choice, yes/no, an
 * entry or task, a text; `null` for none ("is empty").
 */
export type ConditionArgKind = 'days' | 'date' | 'number' | 'option' | 'bool' | 'link' | 'text' | null;

export function conditionArgKind(kind: BlockValueKind, op: ConditionOp): ConditionArgKind {
  switch (op) {
    case 'lastDays': case 'nextDays': return 'days';
    case 'before': case 'after': return 'date';
    case 'eq': case 'gt': case 'lt': return 'number';
    case 'is': return kind === 'bool' ? 'bool' : 'option';
    case 'isNot': return 'option';
    case 'linksTo': return 'link';
    case 'contains': return 'text';
    case 'empty': return null;
  }
}

/** The most days "in the last / next N days" takes (a hundred years). */
export const MAX_DAYS = 36500;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 200;

/** Does the argument fit what the comparison needs? `options`: the choice's option IDs, where known. */
function argFits(argKind: ConditionArgKind, arg: unknown, options?: readonly string[]): boolean {
  switch (argKind) {
    case null: return arg === undefined;
    case 'days': return typeof arg === 'number' && Number.isInteger(arg) && arg >= 0 && arg <= MAX_DAYS;
    case 'date': return typeof arg === 'string' && ISO_DAY.test(arg);
    case 'number': return typeof arg === 'number' && Number.isFinite(arg);
    case 'option': return typeof arg === 'string' && arg !== '' && (!options || options.includes(arg));
    case 'bool': return typeof arg === 'boolean';
    case 'link': return typeof arg === 'object' && arg !== null && typeof (arg as ConditionLink).id === 'string' && (arg as ConditionLink).id !== '';
    case 'text': return typeof arg === 'string' && arg.trim() !== '';
  }
}

/**
 * Does the condition filter? Only with a comparison of its value's kind and
 * the argument that comparison needs — an option that no longer exists is
 * none. An incomplete condition is drawn dashed ("only works with a value")
 * and counts nowhere: not in the list, not as an active filter.
 */
export function conditionComplete(condition: ValueCondition, offer: BlockValueOffer | undefined): boolean {
  if (!offer) return conditionWellFormed(condition);
  if (!CONDITION_OPS[offer.kind].includes(condition.op)) return false;
  // Open options (gathered from entries) name only what is held now: another one still counts, and matches nothing.
  return argFits(conditionArgKind(offer.kind, condition.op), condition.arg, offer.openOptions ? undefined : offer.options?.map((o) => o.id));
}

/**
 * Does the condition name an option its value no longer lists? Only an offer
 * gathered from entries (`openOptions`) keeps such a condition (it is
 * complete: "is" matches nothing, "is not" every entry with a value): its option went with the last entry that
 * held it. The views say so in red.
 */
export function isOptionGone(offer: BlockValueOffer, condition: ValueCondition): boolean {
  return !!offer.openOptions && conditionArgKind(offer.kind, condition.op) === 'option'
    && typeof condition.arg === 'string' && condition.arg !== ''
    && !(offer.options ?? []).some((o) => o.id === condition.arg);
}

/**
 * Complete as far as can be told without the value's offer (the value is no
 * longer offered: no entry holds it any more, or its field switched off). Such a
 * condition still counts — and matches nothing, as a rule on categories that
 * are all gone does.
 */
function conditionWellFormed(condition: ValueCondition): boolean {
  const kinds = (Object.keys(CONDITION_OPS) as BlockValueKind[]).filter((kind) => CONDITION_OPS[kind].includes(condition.op));
  return kinds.some((kind) => argFits(conditionArgKind(kind, condition.op), condition.arg));
}

/** The local day `days` after `day` (`yyyy-MM-dd`), negative for before. */
export function shiftDay(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d + days, 12);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * Does an entry's value pass a complete condition? `value` is the entry's
 * value under the key by the info line's rule (`entryBlockValue`): `null`
 * when no block holds it or it is empty. "Is empty" passes exactly then;
 * every other comparison needs a value of its kind — "is not" too, so that
 * "Status is not done" shows the entries that have a status, not every
 * entry without the block.
 */
export function testCondition(value: BlockFieldData | null, condition: ValueCondition, today: string): boolean {
  const { op, arg } = condition;
  if (op === 'empty') return value === null;
  if (value === null) return false;
  switch (value.kind) {
    case 'date': {
      const day = value.iso.slice(0, 10);
      if (op === 'lastDays') return day <= today && day >= shiftDay(today, -(arg as number));
      if (op === 'nextDays') return day >= today && day <= shiftDay(today, arg as number);
      if (op === 'before') return day < (arg as string);
      if (op === 'after') return day > (arg as string);
      return false;
    }
    case 'number':
      if (op === 'eq') return value.value === arg;
      if (op === 'gt') return value.value > (arg as number);
      if (op === 'lt') return value.value < (arg as number);
      return false;
    case 'choice':
      if (op === 'is') return value.option === arg;
      if (op === 'isNot') return value.option !== arg;
      return false;
    case 'bool':
      return op === 'is' && value.value === arg;
    case 'link':
      return op === 'linksTo' && (value.ids ?? [value.id]).includes((arg as ConditionLink).id);
    case 'text':
      return op === 'contains' && value.text.toLocaleLowerCase().includes((arg as string).trim().toLocaleLowerCase());
  }
}

/* ---------------- Stored form ---------------- */

/** More conditions than a section needs; a longer list from a file is cut. */
export const MAX_CONDITIONS = 50;

/** The shape of a stored value key (`BlockValueOffer.key`) — conditions and sorts check the same. */
export function isValueKey(key: unknown): key is string {
  return typeof key === 'string' && /^[\w.:-]{1,120}$/.test(key);
}

function parseArg(raw: unknown): ConditionArg | undefined {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
  if (typeof raw === 'string') return raw.slice(0, MAX_TEXT);
  if (typeof raw === 'boolean') return raw;
  const link = asRecord(raw);
  if (typeof link.id === 'string' && /^[\w-]{1,100}$/.test(link.id)) {
    return {
      id: link.id,
      targetKind: link.targetKind === 'task' ? 'task' : 'entry',
      label: typeof link.label === 'string' ? link.label.slice(0, MAX_TEXT) : '',
    };
  }
  return undefined;
}

/**
 * A condition from JSON (row, backup, file): an unknown comparison or a key
 * of a foreign shape drops it; an argument that does not fit is kept as it
 * is, and the condition is simply incomplete — so a half-made one survives.
 */
export function parseCondition(raw: unknown): ValueCondition | undefined {
  const row = asRecord(raw);
  if (!isValueKey(row.key) || typeof row.op !== 'string' || !ALL_OPS.has(row.op)) return undefined;
  const arg = parseArg(row.arg);
  return arg === undefined ? { key: row.key, op: row.op as ConditionOp } : { key: row.key, op: row.op as ConditionOp, arg };
}

/** One condition from JSON while the budget lasts — the one count across the top level and the groups. */
function takeCondition(raw: unknown, budget: { left: number }): ValueCondition | undefined {
  if (budget.left <= 0) return undefined;
  const condition = parseCondition(raw);
  if (condition) budget.left -= 1;
  return condition;
}

/* ---------------- Combination ---------------- */

/** How the conditions of a level combine: all must hold, or one is enough. */
export type ConditionMode = 'and' | 'or';

/** A group of conditions with a mode of its own — one level only, no groups in groups. */
export interface ConditionGroup {
  mode: ConditionMode;
  items: ValueCondition[];
}

export type ConditionItem = ValueCondition | ConditionGroup;

/**
 * A section's conditions on block values (`ViewFilter.blocks`): the top
 * level's mode and its items, each a condition or a group. Stored as it is.
 */
export interface ConditionTree {
  mode: ConditionMode;
  items: ConditionItem[];
}

/** More groups than a section needs; the rest of a longer list from a file is cut. */
export const MAX_GROUPS = 20;

export function isConditionGroup(item: ConditionItem): item is ConditionGroup {
  return 'items' in item;
}

function parseMode(raw: unknown): ConditionMode {
  return raw === 'or' ? 'or' : 'and';
}

/**
 * The conditions from JSON (row, backup, file). Only the tree's own form is
 * read: anything else is no tree. A group inside a group, an unknown
 * condition and what lies beyond `MAX_CONDITIONS` conditions or `MAX_GROUPS`
 * groups drop out; an empty group stays — it is shown, and filters nothing.
 */
export function parseConditionTree(raw: unknown): ConditionTree | undefined {
  const row = asRecord(raw);
  if (!Array.isArray(row.items)) return undefined;
  const budget = { left: MAX_CONDITIONS };
  let groups = 0;
  const items: ConditionItem[] = [];
  for (const item of row.items) {
    const record = asRecord(item);
    if (Array.isArray(record.items)) {
      if (groups >= MAX_GROUPS) continue;
      groups += 1;
      items.push({ mode: parseMode(record.mode), items: record.items.flatMap((c) => takeCondition(c, budget) ?? []) });
    } else {
      const condition = takeCondition(item, budget);
      if (condition) items.push(condition);
    }
  }
  return items.length ? { mode: parseMode(row.mode), items } : undefined;
}

/** Every condition of the tree, the groups' included, in order. */
export function treeConditions(tree: ConditionTree | undefined): ValueCondition[] {
  return (tree?.items ?? []).flatMap((item) => (isConditionGroup(item) ? item.items : [item]));
}

/** The tree with every condition passed through `map` (the merge points links at their copies). */
export function mapTreeConditions(tree: ConditionTree, map: (c: ValueCondition) => ValueCondition): ConditionTree {
  return {
    mode: tree.mode,
    items: tree.items.map((item) => (isConditionGroup(item) ? { mode: item.mode, items: item.items.map(map) } : map(item))),
  };
}

/**
 * The tree as it filters: only the conditions `keep` lets through (the
 * complete ones), only the groups with one of them left. `undefined` when
 * nothing filters.
 */
export function pruneTree(tree: ConditionTree | undefined, keep: (c: ValueCondition) => boolean): ConditionTree | undefined {
  if (!tree) return undefined;
  const items = tree.items.flatMap((item): ConditionItem[] => {
    if (!isConditionGroup(item)) return keep(item) ? [item] : [];
    const kept = item.items.filter(keep);
    return kept.length ? [{ mode: item.mode, items: kept }] : [];
  });
  return items.length ? { mode: tree.mode, items } : undefined;
}

/** "And": `one` holds for every item; "or": for one — stopping as soon as the answer is known. */
function holds<T>(mode: ConditionMode, items: readonly T[], one: (item: T) => boolean): boolean {
  return mode === 'and' ? items.every(one) : items.some(one);
}

/** Does the tree hold with `test` for each condition? A group is one item with its own mode. */
export function evaluateTree(tree: ConditionTree, test: (c: ValueCondition) => boolean): boolean {
  return holds(tree.mode, tree.items, (item) => (isConditionGroup(item) ? holds(item.mode, item.items, test) : test(item)));
}

/* ---------------- Order ---------------- */

/**
 * The name of a choice's option to order by: its own label, else its text
 * key (built-in choices are not offered to sort by, so this only orders
 * custom ones by what the user named them).
 */
function optionName(offer: BlockValueOffer | undefined, id: string): string {
  const option = offer?.options?.find((o) => o.id === id);
  return (option?.label ?? option?.labelKey ?? id).toLocaleLowerCase();
}

function orderKey(value: BlockFieldData, offer: BlockValueOffer | undefined, titleOf?: LinkTitleOf): string | number {
  switch (value.kind) {
    case 'date': return value.iso.slice(0, 10);
    case 'number': return value.value;
    case 'bool': return value.value ? 1 : 0;
    case 'choice': return optionName(offer, value.option);
    case 'link': return linkValueTitle(value, titleOf).toLocaleLowerCase();
    case 'text': return value.text.toLocaleLowerCase();
  }
}

/**
 * The order of two entries' values under the same key, ascending: a date by
 * its day, a number by size, no before yes, a choice and a text
 * alphabetically, a link by its target's current title. Values of different
 * kinds keep their order. Missing values are left to the caller (they go
 * last in either direction).
 */
export function compareFieldData(a: BlockFieldData, b: BlockFieldData, offer?: BlockValueOffer, titleOf?: LinkTitleOf): number {
  if (a.kind !== b.kind) return 0;
  const x = orderKey(a, offer, titleOf);
  const y = orderKey(b, offer, titleOf);
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  return String(x).localeCompare(String(y));
}
