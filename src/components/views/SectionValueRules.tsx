import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Calendar, ChevronsUpDown, Hash, Link2, Plus, TextCursorInput, ToggleLeft, Trash2, type LucideIcon } from '../../lib/emeraldIconSet';
import { useBlockDefinitionStore } from '../../store/blockDefinitionStore';
import { useEntryStore } from '../../store/entryStore';
import { valueCatalogOf, type ValueCatalog } from '../../store/entryViews';
import { nameForm, valueLabel, type BlockValueGroup, type BlockValueKind, type BlockValueOffer } from '../../lib/blocks/blockType';
import {
  CONDITION_OPS, MAX_CONDITIONS, MAX_DAYS, MAX_GROUPS, conditionArgKind, conditionComplete, isConditionGroup, isOptionGone, treeConditions,
  type ConditionArg, type ConditionGroup, type ConditionItem, type ConditionLink, type ConditionMode, type ConditionOp,
  type ConditionTree, type ValueCondition,
} from '../../lib/blocks/valueConditions';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import { internalLinkChipHtml } from '../../lib/internalLinkHtml';
import { linkFromSlot } from '../../lib/blocks/toolkit';
import { isImageIcon } from '../../lib/helpers';
import FieldDropdown from '../ui/FieldDropdown';
import Dropdown, { type DropdownOption } from '../ui/Dropdown';
import SegmentedControl from '../ui/SegmentedControl';
import DateField from '../ui/DateField';
import { LinkEditor } from '../blocks/BlockLink';
import { SidebarRowRemove } from '../sidebar/fields/SidebarSection';
import type { ViewSort } from '../../types';

/**
 * The parts of a view's section that work on block values: the conditions
 * (a row of value › comparison › value per condition, combined with "and"
 * or "or", in groups one level deep)
 * and the sorts by a block value. What a value is and how
 * it compares come from the block types (`blockValueCatalog`) and the kinds
 * (`valueConditions.ts`); nothing here knows a block type.
 */

/** The icon of each kind of value, in the "+ Condition" menu. */
const KIND_ICONS: Record<BlockValueKind, LucideIcon> = {
  date: Calendar,
  number: Hash,
  bool: ToggleLeft,
  choice: ChevronsUpDown,
  link: Link2,
  text: TextCursorInput,
};

/** The catalog of values views can filter and sort by — the same object until the custom blocks or what the entries offer change. */
export function useValueCatalog(): ValueCatalog {
  const definitions = useBlockDefinitionStore((s) => s.definitions);
  const entries = useEntryStore((s) => s.entries);
  return valueCatalogOf(definitions, entries);
}

/** An offer with the block that offers it. */
interface OfferRef {
  group: BlockValueGroup;
  offer: BlockValueOffer;
}

/**
 * "Sigil › Loaded": the block, then the value — with its kind where the block
 * has another value of the same name ("Fields › Duration · Number"), as the
 * menu shows it beside each.
 */
function offerName(t: TFunction, { group, offer }: OfferRef): string {
  const name = valueLabel(offer, t);
  const twin = group.offers.some((other) => other.key !== offer.key && nameForm(valueLabel(other, t)) === nameForm(name));
  return `${valueLabel(group.name, t)} › ${name}${twin ? ` · ${t(`views.conditions.kinds.${offer.kind}`)}` : ''}`;
}

/** A group's heading in a menu: its emoji, its name — and that it is one of the user's own blocks. */
function groupHeading(t: TFunction, group: BlockValueGroup): string {
  const emoji = typeof group.glyph === 'string' && !isImageIcon(group.glyph) ? `${group.glyph} ` : '';
  const name = `${emoji}${valueLabel(group.name, t)}`;
  return group.custom ? `${name} · ${t('views.conditions.custom')}` : name;
}

/* ---------------- Sort ---------------- */

/** The entry's own sorts, in the menu's order. */
const ENTRY_SORTS: readonly ViewSort[] = [
  { by: 'created', dir: 'desc' },
  { by: 'created', dir: 'asc' },
  { by: 'updated', dir: 'desc' },
  { by: 'updated', dir: 'asc' },
  { by: 'title', dir: 'asc' },
  { by: 'title', dir: 'desc' },
];

const sortKey = (sort: ViewSort) => (sort.by === 'block' ? `block:${sort.dir}:${sort.key}` : `${sort.by}:${sort.dir}`);

/** How a kind's sort reads: choices, links and texts alphabetically, the others by their own words. */
const sortWords = (kind: BlockValueKind) => (kind === 'choice' || kind === 'link' || kind === 'text' ? 'alpha' : kind);

/** The direction that reads first: the next date, the highest number, "yes", A → Z. */
const firstDirection = (kind: BlockValueKind): 'asc' | 'desc' => (kind === 'date' || sortWords(kind) === 'alpha' ? 'asc' : 'desc');

/** The direction of a block sort in words, by kind: "soonest first", "highest first", "A → Z" … */
function blockSortDirection(t: TFunction, kind: BlockValueKind, dir: 'asc' | 'desc'): string {
  return t(`views.sortBlock.${sortWords(kind)}.${dir}`);
}

/** The words of a sort: as the toolbar's sort menu has them, or the block value and its direction. */
export function useSortLabel(): (sort: ViewSort) => string {
  const { t } = useTranslation();
  const { refs } = useValueCatalog();
  return (sort) => {
    if (sort.by === 'block') {
      const ref = refs.get(sort.key);
      return ref ? `${offerName(t, ref)} · ${blockSortDirection(t, ref.offer.kind, sort.dir)}` : t('views.conditions.gone');
    }
    if (sort.by === 'title') return t(sort.dir === 'asc' ? 'listView.sortAlphaAsc' : 'listView.sortAlphaDesc');
    const field = t(sort.by === 'created' ? 'listView.dateCreated' : 'listView.dateUpdated');
    return t(sort.dir === 'desc' ? 'listView.sortNewest' : 'listView.sortOldest', { field });
  };
}

/**
 * The words of a view's sort in its list's sort menu when it is by a block
 * value, which none of the toolbar's modes is ("By building block: Sigil ›
 * Target date · soonest first"); `undefined` for any other sort.
 */
export function useBlockSortLabel(sort: ViewSort | undefined): string | undefined {
  const { t } = useTranslation();
  const label = useSortLabel();
  return sort?.by === 'block' ? t('views.sortByBlock', { sort: label(sort) }) : undefined;
}

/** The sort of a section: the entry's dates and title, then — "Blocks" — every value that has an order, both ways. */
export function SectionSortSelect({ sort, onChange }: { sort: ViewSort; onChange: (sort: ViewSort) => void }) {
  const { t } = useTranslation();
  const { groups } = useValueCatalog();
  const label = useSortLabel();
  const entryGroup = t('views.sortEntry');
  const blockGroup = t('views.filterBlocks');
  const sorts: ViewSort[] = [
    ...ENTRY_SORTS,
    ...groups.flatMap((group) => group.offers
      .filter((offer) => offer.sortable)
      .flatMap((offer): ViewSort[] => {
        const first = firstDirection(offer.kind);
        return [{ by: 'block', key: offer.key, dir: first }, { by: 'block', key: offer.key, dir: first === 'asc' ? 'desc' : 'asc' }];
      })),
  ];
  const options: DropdownOption<string>[] = sorts.map((s) => ({ value: sortKey(s), label: label(s), group: s.by === 'block' ? blockGroup : entryGroup }));
  return (
    <FieldDropdown
      value={sortKey(sort)}
      options={options}
      triggerText={label(sort)}
      onChange={(key) => onChange(sorts.find((s) => sortKey(s) === key) ?? sort)}
      ariaLabel={t('listView.sort')}
      tall
    />
  );
}

/* ---------------- Conditions ---------------- */

/** The words of the search over the values (the menu of "+ Condition", a condition's value). */
function useValueSearch() {
  const { t } = useTranslation();
  return { placeholder: t('views.conditions.searchValue'), empty: t('views.conditions.noValueMatch') };
}

/** The menu of values to filter by, by block, each with the name of its kind. */
function valueOptions(t: TFunction, groups: readonly BlockValueGroup[]): DropdownOption<string>[] {
  return groups.flatMap((group) => group.offers.map((offer) => {
    const Icon = KIND_ICONS[offer.kind];
    return {
      value: offer.key,
      label: valueLabel(offer, t),
      icon: <Icon size={14} className="flex-shrink-0 text-subtle" />,
      hint: t(`views.conditions.kinds.${offer.kind}`),
      group: groupHeading(t, group),
      // Two blocks of one name stay two groups.
      groupKey: group.id,
    };
  }));
}

/** A new condition on a value: its kind's first comparison, no argument yet. */
function newCondition(offer: BlockValueOffer): ValueCondition {
  return { key: offer.key, op: CONDITION_OPS[offer.kind][0] };
}

/** A new group: "one is enough" — what a group is usually made for. */
const newGroup = (): ConditionGroup => ({ mode: 'or', items: [] });

/** "All conditions apply / One is enough" — at the top in full, in a group in short words and small. */
function ModeSwitch({ mode, onChange, inGroup }: { mode: ConditionMode; onChange: (mode: ConditionMode) => void; inGroup?: boolean }) {
  const { t } = useTranslation();
  const words = inGroup ? 'group' : 'top';
  return (
    <SegmentedControl<ConditionMode>
      options={[
        { value: 'and', label: t(`views.conditions.mode.${words}.and`) },
        { value: 'or', label: t(`views.conditions.mode.${words}.or`) },
      ]}
      value={mode}
      onChange={onChange}
      ariaLabel={t('views.conditions.mode.label')}
      size={inGroup ? 'small' : undefined}
      className="view-condition-mode"
    />
  );
}

/** The quiet "and" / "or" between two items of a level. */
function Connector({ mode }: { mode: ConditionMode }) {
  const { t } = useTranslation();
  return <span className="view-condition-connector">{t(`views.conditions.connector.${mode}`)}</span>;
}

/** "+ Condition": the menu of values; picking one adds a new condition on it. */
function AddCondition({ options, refs, onAdd }: {
  options: DropdownOption<string>[];
  refs: ReadonlyMap<string, OfferRef>;
  onAdd: (condition: ValueCondition) => void;
}) {
  const { t } = useTranslation();
  const search = useValueSearch();
  return (
    // As wide as its words: the menu opens at least that wide, not across the card.
    <div className="w-max">
      <Dropdown
        value=""
        options={options}
        onChange={(key) => { const ref = refs.get(key); if (ref) onAdd(newCondition(ref.offer)); }}
        portal
        tall
        search={search}
        trigger={({ open, toggle }) => (
          <button type="button" className="view-condition-add" onClick={toggle} aria-haspopup="listbox" aria-expanded={open}>
            <Plus size={12} />
            {t('views.conditions.add')}
          </button>
        )}
      />
    </div>
  );
}

/**
 * The conditions of a section on block values (`ConditionTree`): from two
 * items on the switch "All conditions apply / One is enough" at the top; a
 * row per condition and a group — one level, on an inset surface, with a
 * mode of its own — per group, "and" / "or" between them; "+ Condition",
 * "+ Group" and how many entries the section shows now below. An incomplete
 * condition is dashed, an empty group says so; neither counts anywhere.
 * The add buttons stop where the stored form does (`MAX_CONDITIONS`,
 * `MAX_GROUPS`), so nothing made here is cut on the next load.
 */
export function SectionConditions({ tree, onChange, matchCount, compact }: {
  tree: ConditionTree | undefined;
  /**
   * In a narrow place (the Entries collection's filter menu): the comparison
   * and the value picker keep fixed widths; the argument takes the rest.
   */
  compact?: boolean;
  /** `undefined` once the last item is gone. */
  onChange: (tree: ConditionTree | undefined) => void;
  /** The entries the section shows with everything it filters by. */
  matchCount: number;
}) {
  const { t } = useTranslation();
  const { groups, refs } = useValueCatalog();
  const mode = tree?.mode ?? 'and';
  const items = tree?.items ?? [];
  const options = valueOptions(t, groups);
  const setItems = (next: ConditionItem[]) => onChange(next.length ? { mode, items: next } : undefined);
  const setItem = (i: number, next: ConditionItem) => setItems(items.map((item, j) => (j === i ? next : item)));
  const removeItem = (i: number) => setItems(items.filter((_, j) => j !== i));
  const canAddCondition = treeConditions(tree).length < MAX_CONDITIONS;
  const canAddGroup = canAddCondition && items.filter(isConditionGroup).length < MAX_GROUPS;

  return (
    <div className={`view-conditions${compact ? ' view-conditions--compact' : ''}`}>
      {items.length > 1 && <ModeSwitch mode={mode} onChange={(next) => onChange({ mode: next, items })} />}
      {items.map((item, i) => (
        // The position is an item's identity: they have no ID, and only one moves at a time.
        <Fragment key={i}>
          {i > 0 && <Connector mode={mode} />}
          {isConditionGroup(item) ? (
            <ConditionGroupBox
              group={item}
              refs={refs}
              options={options}
              canAdd={canAddCondition}
              onChange={(next) => setItem(i, next)}
              onRemove={() => removeItem(i)}
            />
          ) : (
            <ConditionRow condition={item} refs={refs} options={options} onChange={(next) => setItem(i, next)} onRemove={() => removeItem(i)} />
          )}
        </Fragment>
      ))}
      {options.length === 0 ? (
        <p className="view-condition-hint">{t('views.conditions.noneOffered')}</p>
      ) : canAddCondition ? (
        <div className="view-condition-actions">
          <AddCondition options={options} refs={refs} onAdd={(c) => setItems([...items, c])} />
          {canAddGroup && (
            <button type="button" className="view-condition-add" onClick={() => setItems([...items, newGroup()])}>
              <Plus size={12} />
              {t('views.conditions.addGroup')}
            </button>
          )}
        </div>
      ) : (
        <p className="view-condition-hint">{t('views.conditions.limit', { count: MAX_CONDITIONS })}</p>
      )}
      <p className="view-condition-hint">{t('views.conditions.matches', { count: matchCount })}</p>
    </div>
  );
}

/** A group: its own mode and a bin at the top, its rows, its own "+ Condition". */
function ConditionGroupBox({ group, refs, options, canAdd, onChange, onRemove }: {
  group: ConditionGroup;
  refs: ReadonlyMap<string, OfferRef>;
  options: DropdownOption<string>[];
  /** Whether the section takes another condition. */
  canAdd: boolean;
  onChange: (next: ConditionGroup) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const setItems = (items: ValueCondition[]) => onChange({ mode: group.mode, items });
  return (
    <div className="view-condition-group" role="group" aria-label={t('views.conditions.group')}>
      <div className="view-condition-group-head">
        <ModeSwitch mode={group.mode} onChange={(mode) => onChange({ mode, items: group.items })} inGroup />
        <SidebarRowRemove title={t('views.conditions.removeGroup')} onClick={onRemove} icon={<Trash2 size={14} />} />
      </div>
      {group.items.length === 0 && <p className="view-condition-note">{t('views.conditions.emptyGroup')}</p>}
      {group.items.map((condition, i) => (
        <Fragment key={i}>
          {i > 0 && <Connector mode={group.mode} />}
          <ConditionRow
            condition={condition}
            refs={refs}
            options={options}
            onChange={(next) => setItems(group.items.map((c, j) => (j === i ? next : c)))}
            onRemove={() => setItems(group.items.filter((_, j) => j !== i))}
          />
        </Fragment>
      ))}
      {options.length > 0 && canAdd && <AddCondition options={options} refs={refs} onAdd={(c) => setItems([...group.items, c])} />}
    </div>
  );
}

/** One part of a condition row; `empty` draws it dashed, as a part still waiting for its value. */
function Part({ children, empty, wide, op }: { children: ReactNode; empty?: boolean; wide?: boolean; op?: boolean }) {
  const size = wide ? ' view-condition-part--wide' : op ? ' view-condition-part--op' : '';
  return <div className={`view-condition-part${size}${empty ? ' view-condition-part--empty' : ''}`}>{children}</div>;
}

function ConditionRow({ condition, refs, options, onChange, onRemove }: {
  condition: ValueCondition;
  refs: ReadonlyMap<string, OfferRef>;
  options: DropdownOption<string>[];
  onChange: (next: ValueCondition) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const search = useValueSearch();
  const refOf = refs.get(condition.key);
  const offer = refOf?.offer;
  const complete = conditionComplete(condition, offer);
  const optionGone = !!offer && complete && isOptionGone(offer, condition);

  // Another value starts the condition anew: its comparisons are its kind's.
  const pickValue = (key: string) => {
    const next = refs.get(key);
    if (next && key !== condition.key) onChange(newCondition(next.offer));
  };

  return (
    <div className={`view-condition${complete ? '' : ' view-condition--pending'}`}>
      <div className="view-condition-line">
        <Part wide>
          <FieldDropdown
            value={condition.key}
            options={options}
            triggerText={refOf ? offerName(t, refOf) : t('views.conditions.gone')}
            onChange={pickValue}
            ariaLabel={t('views.conditions.value')}
            tall
            search={search}
          />
        </Part>
        {offer && (
          <>
            <Part op>
              <FieldDropdown<ConditionOp>
                value={condition.op}
                options={CONDITION_OPS[offer.kind].map((op) => ({ value: op, label: t(`views.conditions.ops.${op}`) }))}
                onChange={(op) => {
                  if (op === condition.op) return;
                  // The argument stays where the new comparison takes the same kind of one ("last" → "next 30 days").
                  const same = conditionArgKind(offer.kind, op) === conditionArgKind(offer.kind, condition.op);
                  onChange(same && condition.arg !== undefined ? { ...condition, op } : { key: condition.key, op });
                }}
                ariaLabel={t('views.conditions.comparison')}
              />
            </Part>
            <ConditionArgInput
              offer={offer}
              condition={condition}
              optionGone={optionGone}
              onArg={(arg) => onChange(arg === undefined ? { key: condition.key, op: condition.op } : { ...condition, arg })}
            />
          </>
        )}
        <SidebarRowRemove title={t('views.conditions.remove')} onClick={onRemove} />
      </div>
      {!complete && offer && <span className="view-condition-note">{t('views.conditions.pending')}</span>}
      {!offer && <p className="view-section-gone" role="alert">{t('views.conditions.goneHint')}</p>}
      {optionGone && <p className="view-section-gone" role="alert">{t('views.conditions.optionGoneHint')}</p>}
    </div>
  );
}

/** The control for a comparison's argument, by what it takes (`conditionArgKind`); nothing for "is empty". */
function ConditionArgInput({ offer, condition, optionGone, onArg }: {
  offer: BlockValueOffer;
  condition: ValueCondition;
  /** The chosen option is one no entry holds any more (`isOptionGone`). */
  optionGone: boolean;
  onArg: (arg: ConditionArg | undefined) => void;
}) {
  const { t } = useTranslation();
  const argKind = conditionArgKind(offer.kind, condition.op);
  const { arg } = condition;
  switch (argKind) {
    case null:
      return null;
    case 'days':
      return (
        <Part empty={typeof arg !== 'number'}>
          <NumberField
            value={typeof arg === 'number' ? arg : undefined}
            onCommit={(n) => onArg(n === undefined ? undefined : Math.max(0, Math.min(MAX_DAYS, Math.round(n))))}
            unit={t('views.conditions.days')}
            ariaLabel={t('views.conditions.argument')}
            min={0}
          />
        </Part>
      );
    case 'number':
      return (
        <Part empty={typeof arg !== 'number'}>
          <NumberField value={typeof arg === 'number' ? arg : undefined} onCommit={onArg} ariaLabel={t('views.conditions.argument')} />
        </Part>
      );
    case 'date':
      return (
        <Part empty={typeof arg !== 'string'}>
          <DateField
            value={typeof arg === 'string' ? arg : null}
            onChange={(iso) => onArg(iso || undefined)}
            ariaLabel={t('views.conditions.argument')}
            className={OP_PROP_SELECT_CLASSES}
          />
        </Part>
      );
    case 'option': {
      const options = (offer.options ?? []).map((o) => ({
        value: o.id,
        label: `${o.symbol ? `${o.symbol} ` : ''}${valueLabel(o, t) || '…'}`,
      }));
      const chosen = options.find((o) => o.value === arg);
      // An option no entry holds any more still counts (it matches nothing): named as gone, not as waiting.
      return (
        <Part empty={!chosen && !optionGone}>
          <FieldDropdown
            value={chosen?.value ?? ''}
            options={options}
            triggerText={chosen?.label ?? t(optionGone ? 'views.conditions.optionGone' : 'views.conditions.pickValue')}
            onChange={(id) => onArg(id)}
            ariaLabel={t('views.conditions.argument')}
            tall
          />
        </Part>
      );
    }
    case 'bool': {
      const value = typeof arg === 'boolean' ? (arg ? 'yes' : 'no') : '';
      return (
        <Part empty={value === ''}>
          <FieldDropdown
            value={value}
            options={[{ value: 'yes', label: t('blocks.fields.yes') }, { value: 'no', label: t('blocks.fields.no') }]}
            triggerText={value ? undefined : t('views.conditions.pickValue')}
            onChange={(v) => onArg(v === 'yes')}
            ariaLabel={t('views.conditions.argument')}
          />
        </Part>
      );
    }
    case 'link': {
      const link = typeof arg === 'object' ? arg as ConditionLink : undefined;
      return (
        <Part empty={!link} wide>
          <LinkEditor
            slot={link ? internalLinkChipHtml({ id: link.id, targetKind: link.targetKind === 'task' ? 'task' : 'entry', label: link.label }) : undefined}
            onChange={(html) => {
              const target = html ? linkFromSlot(html) : null;
              onArg(target ? { id: target.id, targetKind: target.targetKind, label: target.label } : undefined);
            }}
          />
        </Part>
      );
    }
    case 'text':
      return (
        <Part empty={typeof arg !== 'string' || !arg.trim()}>
          <TextField value={typeof arg === 'string' ? arg : ''} onCommit={(text) => onArg(text.trim() ? text : undefined)} />
        </Part>
      );
  }
}

/** A number typed in, written when it is a number — on every change, an empty field takes the value away. */
function NumberField({ value, onCommit, unit, ariaLabel, min }: {
  value: number | undefined;
  onCommit: (n: number | undefined) => void;
  unit?: string;
  ariaLabel: string;
  min?: number;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  // A value from outside replaces the text — unless the text already says it ("3." while typing "3.5").
  useEffect(() => {
    setText((cur) => {
      if (cur !== '' && Number(cur) === value) return cur;
      return value === undefined ? '' : String(value);
    });
  }, [value]);
  return (
    <div className={`${OP_PROP_SELECT_CLASSES} view-condition-field`}>
      <input
        type="number"
        inputMode="decimal"
        min={min}
        value={text}
        placeholder="…"
        onChange={(e) => {
          setText(e.target.value);
          const n = e.target.value === '' ? undefined : Number(e.target.value);
          onCommit(n === undefined || Number.isFinite(n) ? n : undefined);
        }}
        aria-label={ariaLabel}
      />
      {unit && <span className="view-condition-unit">{unit}</span>}
    </div>
  );
}

/** A text typed in, written when the field is left or Enter is pressed — not on every key. */
function TextField({ value, onCommit }: { value: string; onCommit: (text: string) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => { if (text !== value) onCommit(text); };
  return (
    <input
      type="text"
      className={OP_PROP_SELECT_CLASSES}
      value={text}
      placeholder="…"
      maxLength={200}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
      aria-label={t('views.conditions.argument')}
    />
  );
}
