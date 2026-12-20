import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { BlockSettingDef, BlockSettingValue } from '../../lib/blocks/blockType';
import type { ContextMenuAction } from '../ui/ContextMenu';
import BlockCheckbox from './BlockCheckbox';
import SegmentedControl from '../ui/SegmentedControl';

type ToggleDef = Extract<BlockSettingDef, { kind: 'toggle' }>;
type SelectDef = Extract<BlockSettingDef, { kind: 'select' }>;

/** The field's sections in the order of the settings: a choice alone, switches together by their group. */
type Section = { kind: 'select'; def: SelectDef } | { kind: 'toggles'; labelKey?: string; defs: ToggleDef[] };

/** From this many switches in one section on, they stand in two columns. */
const TWO_COLUMNS_FROM = 6;

/** Consecutive switches with the same group (or none) share a section; every choice is a section of its own. */
function sectionsOf(defs: readonly BlockSettingDef[]): Section[] {
  const sections: Section[] = [];
  for (const def of defs) {
    if (def.kind === 'select') {
      sections.push({ kind: 'select', def });
      continue;
    }
    const last = sections[sections.length - 1];
    if (last?.kind === 'toggles' && last.labelKey === def.groupLabelKey) last.defs.push(def);
    else sections.push({ kind: 'toggles', labelKey: def.groupLabelKey, defs: [def] });
  }
  return sections;
}

type OnChange = (def: BlockSettingDef, value: BlockSettingValue) => void;

/**
 * The content of a block's settings field while editing — what its header's
 * "Settings" opens (`BlockFrame`), the same for every type and drawn by none.
 * Built from what the type reports alone: its settings
 * (`BlockTypeDef.settings`), then what it brings along
 * (`BLOCK_SIDEBAR_VIEWS`, passed in as `extra`), then the display
 * choices it offers (`display.ts`); last, apart, what is done to the block
 * as a whole — its type's actions, its title, Duplicate and "Remove block".
 *
 * A choice is its label as a heading over a `SegmentedControl` of its options
 * in words; switches are
 * `BlockCheckbox`es, a symbol before the label, those of one group under the
 * group's heading and, from six on, in two columns filled top to bottom. The
 * field only reports the new value; the stack writes it into the live block,
 * so Cancel rolls it back.
 */
export default function BlockSettingsField({ settingDefs, displayDefs, values, onChange, extra, actions }: {
  settingDefs: readonly BlockSettingDef[];
  displayDefs: readonly BlockSettingDef[];
  /** The values of both kinds of settings, by key. */
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
  extra?: ReactNode;
  /** At the end, apart: the type's actions, the title, Duplicate and Remove (`danger`), as in the block's menu. */
  actions: readonly ContextMenuAction[];
}) {
  const { t } = useTranslation();
  const renderSection = (section: Section) => (
    section.kind === 'select'
      ? <ChoiceSection key={section.def.key} def={section.def} value={values[section.def.key]} onChange={onChange} />
      : <SwitchSection key={section.defs[0].key} labelKey={section.labelKey} defs={section.defs} values={values} onChange={onChange} />
  );
  return (
    <div role="group" aria-label={t('blocks.settings')} className="block-settings-field">
      {sectionsOf(settingDefs).map(renderSection)}
      {extra && <div className="block-settings-field-section block-settings-field-extra">{extra}</div>}
      {sectionsOf(displayDefs).map(renderSection)}
      <div className="block-settings-field-end">
        {actions.map((action, i) => (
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

function SectionHeading({ label }: { label: string }) {
  return <div className="context-menu-label block-settings-field-heading" aria-hidden>{label}</div>;
}

/** A choice: its label over one segment per option, each named in words — the field has the room an icon would save. */
function ChoiceSection({ def, value, onChange }: { def: SelectDef; value: BlockSettingValue | undefined; onChange: OnChange }) {
  const { t } = useTranslation();
  const label = t(def.labelKey);
  return (
    <div className="block-settings-field-section">
      <SectionHeading label={label} />
      <SegmentedControl
        ariaLabel={label}
        size="small"
        className="block-settings-field-segments"
        value={typeof value === 'string' ? value : null}
        onChange={(next) => onChange(def, next)}
        options={def.options.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
      />
    </div>
  );
}

/** Switches of one group: a checkbox each, the symbol quiet before the label; many in two columns. */
function SwitchSection({ labelKey, defs, values, onChange }: {
  labelKey?: string;
  defs: readonly ToggleDef[];
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
}) {
  const { t } = useTranslation();
  const label = labelKey ? t(labelKey) : undefined;
  const twoColumns = defs.length >= TWO_COLUMNS_FROM;
  const style = twoColumns ? { '--rows': Math.ceil(defs.length / 2) } as CSSProperties : undefined;
  // Only some switches of a group with symbols: the others keep the column, so the labels line up.
  const withSymbols = defs.some((def) => def.symbol);
  return (
    <div role="group" aria-label={label} className="block-settings-field-section">
      {label && <SectionHeading label={label} />}
      <div className={twoColumns ? 'block-settings-field-switches block-settings-field-switches--two' : 'block-settings-field-switches'} style={style}>
        {defs.map((def) => (
          <BlockCheckbox
            key={def.key}
            checked={values[def.key] === true}
            onChange={(on) => onChange(def, on)}
            label={t(def.labelKey)}
            title={def.hintKey ? t(def.hintKey) : undefined}
            lead={withSymbols ? <span className="block-settings-field-symbol" aria-hidden="true">{def.symbol}</span> : undefined}
          />
        ))}
      </div>
    </div>
  );
}
