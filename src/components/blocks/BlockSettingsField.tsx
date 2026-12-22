import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight, type LucideIcon } from '../../lib/emeraldIconSet';
import type { BlockSettingDef, BlockSettingValue } from '../../lib/blocks/blockType';
import type { ContextMenuAction } from '../ui/ContextMenu';
import FieldDropdown from '../ui/FieldDropdown';
import SegmentedControl from '../ui/SegmentedControl';
import SettingsSection, { SettingsCardBody, SettingsRow, SettingsSwitchRow } from '../layout/settings/SettingsSection';

type ToggleDef = Extract<BlockSettingDef, { kind: 'toggle' }>;
type SelectDef = Extract<BlockSettingDef, { kind: 'select' }>;

/** One card of the field: the settings that follow each other under the same group (or none). */
interface Card {
  labelKey?: string;
  defs: BlockSettingDef[];
}

/** Consecutive settings with the same group (or none) share a card. */
function cardsOf(defs: readonly BlockSettingDef[]): Card[] {
  const cards: Card[] = [];
  for (const def of defs) {
    const last = cards[cards.length - 1];
    if (last && last.labelKey === def.groupLabelKey) last.defs.push(def);
    else cards.push({ labelKey: def.groupLabelKey, defs: [def] });
  }
  return cards;
}

/** A card of switches that all carry a symbol and no icon: drawn as a row of symbols. */
function isSymbolCard(defs: readonly BlockSettingDef[]): defs is ToggleDef[] {
  return defs.every((def) => def.kind === 'toggle' && def.symbol && !def.icon);
}

type OnChange = (def: BlockSettingDef, value: BlockSettingValue) => void;

/** A type's action as a row of the field: its icon and name, a button at the right saying what is set or what it does. */
export interface BlockSettingsActionRow {
  /** The action's ID, stable across languages. */
  id: string;
  icon: LucideIcon;
  name: string;
  button: string;
  onClick: () => void;
}

/**
 * The content of a block's settings field while editing — what its header's
 * "Settings" opens (`BlockFrame`), the same for every type and drawn by none.
 * Built like the app's settings page (`SettingsSection`, `SettingsRow`), from
 * what the type reports alone: its settings (`BlockTypeDef.settings`) on
 * cards, then what it brings along (`BLOCK_SIDEBAR_VIEWS`, passed in as
 * `extra`, itself cards), then one card of how it is shown — its actions as
 * rows (`BlockTypeDef.actions`: "Background" with what it is now) and its
 * display choices (`display.ts`); last, apart, the title, Duplicate and
 * "Remove block".
 *
 * Every setting is a row: icon, name, "?" with its hint, the control at the
 * right — a switch, segments of short choices in words, a menu for a long
 * choice. A card of switches with symbols is a row of symbols to switch
 * (the planets). The field only reports the new value; the stack writes it
 * into the live block, so Cancel rolls it back.
 */
export default function BlockSettingsField({ settingDefs, displayDefs, values, onChange, extra, typeActions, endActions }: {
  settingDefs: readonly BlockSettingDef[];
  displayDefs: readonly BlockSettingDef[];
  /** The values of both kinds of settings, by key. */
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
  extra?: ReactNode;
  /** The type's actions, as rows on the card of how the block is shown. */
  typeActions: readonly BlockSettingsActionRow[];
  /** At the end, apart: the title, Duplicate and Remove (`danger`), as in the block's menu. */
  endActions: readonly ContextMenuAction[];
}) {
  const { t } = useTranslation();
  const hasDisplayCard = typeActions.length > 0 || displayDefs.length > 0;
  return (
    <div role="group" aria-label={t('blocks.settings')} className="block-settings-field">
      {(settingDefs.length > 0 || extra || hasDisplayCard) && (
        <div className="block-settings-field-cards">
          {cardsOf(settingDefs).map((card) => (
            <SettingsCard key={card.defs[0].key} card={card} values={values} onChange={onChange} />
          ))}
          {extra}
          {hasDisplayCard && (
            <SettingsSection>
              {typeActions.map((row) => <ActionRow key={row.id} row={row} />)}
              {displayDefs.map((def) => <SettingDefRow key={def.key} def={def} value={values[def.key]} onChange={onChange} />)}
            </SettingsSection>
          )}
        </div>
      )}
      <div className="block-settings-field-end">
        {endActions.map((action, i) => (
          <button
            key={i}
            type="button"
            className={`context-menu-item block-settings-field-action${action.danger ? ' context-menu-item-danger' : ''}`}
            disabled={action.disabled}
            onClick={action.onClick}
          >
            {action.icon}
            <span>{action.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function SettingsCard({ card, values, onChange }: { card: Card; values: Record<string, BlockSettingValue>; onChange: OnChange }) {
  const { t } = useTranslation();
  const title = card.labelKey ? t(card.labelKey) : undefined;
  if (isSymbolCard(card.defs)) {
    return (
      <SettingsSection title={title}>
        <SettingsCardBody>
          <SymbolSwitches defs={card.defs} values={values} onChange={onChange} label={title} />
        </SettingsCardBody>
      </SettingsSection>
    );
  }
  return (
    <SettingsSection title={title}>
      {card.defs.map((def) => <SettingDefRow key={def.key} def={def} value={values[def.key]} onChange={onChange} />)}
    </SettingsSection>
  );
}

/** One setting as a row: a switch, segments, or a menu at the right. */
function SettingDefRow({ def, value, onChange }: { def: BlockSettingDef; value: BlockSettingValue | undefined; onChange: OnChange }) {
  const { t } = useTranslation();
  const label = t(def.labelKey);
  const help = def.hintKey ? t(def.hintKey) : undefined;
  if (def.kind === 'toggle') {
    return <SettingsSwitchRow icon={def.icon} label={label} help={help} checked={value === true} onChange={(on) => onChange(def, on)} />;
  }
  return (
    <SettingsRow icon={def.icon} label={label} help={help}>
      <Choice def={def} value={typeof value === 'string' ? value : def.initial} label={label} onChange={onChange} />
    </SettingsRow>
  );
}

/** A choice: its options in words side by side, or — too long for that (`menu`) — a menu to open. */
function Choice({ def, value, label, onChange }: { def: SelectDef; value: string; label: string; onChange: OnChange }) {
  const { t } = useTranslation();
  const options = def.options.map((option) => ({ value: option.value, label: t(option.labelKey) }));
  if (def.menu) {
    return (
      <div className="block-settings-field-menu">
        <FieldDropdown
          variant="settings"
          value={value}
          options={options}
          onChange={(next) => onChange(def, next)}
          align="right"
          ariaLabel={label}
        />
      </div>
    );
  }
  return (
    <SegmentedControl
      ariaLabel={label}
      size="small"
      value={value}
      onChange={(next) => onChange(def, next)}
      options={options}
    />
  );
}

/**
 * Switches with symbols (the planets) as a row of symbols, each named by its
 * tooltip, lit while on — the look of the default emojis on the settings page
 * with the choice's jade for "on", as the design asks; not `IconSwitchGroup`,
 * whose framed, stone-lit icon switches read as a toolbar, not a set to pick from.
 */
function SymbolSwitches({ defs, values, onChange, label }: {
  defs: readonly ToggleDef[];
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
  label?: string;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={label} className="block-settings-symbols" style={{ '--columns': defs.length } as CSSProperties}>
      {defs.map((def) => {
        const on = values[def.key] === true;
        const name = t(def.labelKey);
        return (
          <button
            key={def.key}
            type="button"
            className={`block-settings-symbol${on ? ' block-settings-symbol--on' : ''}`}
            aria-pressed={on}
            aria-label={name}
            title={name}
            onClick={() => onChange(def, !on)}
          >
            {def.symbol}
          </button>
        );
      })}
    </div>
  );
}

/** A type's action as a row: what is set now (or the deed) on a button that opens it. */
function ActionRow({ row }: { row: BlockSettingsActionRow }) {
  return (
    <SettingsRow icon={row.icon} label={row.name}>
      <button type="button" className="input-field settings-field block-settings-field-open" onClick={row.onClick}>
        <span className="flex-1 min-w-0 truncate text-left">{row.button}</span>
        <ChevronRight size={14} className="flex-shrink-0 opacity-60" />
      </button>
    </SettingsRow>
  );
}
