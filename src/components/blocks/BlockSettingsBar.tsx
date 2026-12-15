import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { ToolbarBtn, ToolbarDivider, ToolbarGroup } from '../editors/shared/toolbarParts';
import type { BlockSettingDef, BlockSettingValue } from '../../lib/blocks/blockType';
import IconSwitchGroup from './IconSwitchGroup';

type ToggleDef = Extract<BlockSettingDef, { kind: 'toggle' }>;
type SelectDef = Extract<BlockSettingDef, { kind: 'select' }>;

/** The bar's groups in the order of the settings: each choice alone, switches side by side. */
type SettingGroup = { kind: 'toggles'; defs: ToggleDef[] } | { kind: 'select'; def: SelectDef };

/** How a switch shows: its icon, its symbol or its label. */
const switchLook = (def: ToggleDef) => (def.icon ? 'icon' : def.symbol ? 'symbol' : 'word');

/**
 * Consecutive switches share one group; runs of switches with icons, with
 * symbols and with words are groups of their own, so the looks do not mix.
 */
function groupSettings(defs: readonly BlockSettingDef[]): SettingGroup[] {
  const groups: SettingGroup[] = [];
  for (const def of defs) {
    if (def.kind === 'select') {
      groups.push({ kind: 'select', def });
      continue;
    }
    const last = groups[groups.length - 1];
    if (last?.kind === 'toggles' && switchLook(last.defs[0]) === switchLook(def)) last.defs.push(def);
    else groups.push({ kind: 'toggles', defs: [def] });
  }
  return groups;
}

/**
 * The settings of a block (`BlockTypeDef.settings`) as a bar at the top of
 * the block, while editing only (`BlockFrame`), in the look of the text
 * editor's formatting bar and built from its parts (`toolbarParts.tsx`):
 * groups apart by a divider, a switch a button that is active while on — its
 * `symbol` if it has one, with the label as tooltip and accessible name,
 * otherwise the label —, switches with an `icon` the icon switches of a
 * field's uses in the builder (`IconSwitchGroup`), a choice a group with one
 * button per option. The
 * same for every type. The bar only reports the new value; the stack writes
 * it into the live block, so Cancel rolls it back like any change.
 */
export default function BlockSettingsBar({ defs, values, onChange }: {
  defs: readonly BlockSettingDef[];
  values: Record<string, BlockSettingValue>;
  onChange: (def: BlockSettingDef, value: BlockSettingValue) => void;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('blocks.settings')} className="editor-toolbar block-settings-bar">
      {groupSettings(defs).map((group, i) => (
        <Fragment key={group.kind === 'select' ? group.def.key : group.defs[0].key}>
          {i > 0 && <ToolbarDivider />}
          {group.kind === 'select'
            ? <ChoiceGroup def={group.def} value={values[group.def.key]} onChange={onChange} />
            : <SwitchGroup defs={group.defs} values={values} onChange={onChange} />}
        </Fragment>
      ))}
    </div>
  );
}

/** A choice: one button per option, the chosen one active; named after the setting. */
function ChoiceGroup({ def, value, onChange }: {
  def: SelectDef;
  value: BlockSettingValue | undefined;
  onChange: (def: BlockSettingDef, value: BlockSettingValue) => void;
}) {
  const { t } = useTranslation();
  return (
    // Names the choice for assistive tech; `ToolbarGroup` takes no label.
    <div role="group" aria-label={t(def.labelKey)} className="contents">
      <ToolbarGroup>
        {def.options.map((option) => {
          const label = t(option.labelKey);
          return (
            <ToolbarBtn key={option.value} toggle active={value === option.value} onClick={() => onChange(def, option.value)}>
              <span className="editor-toolbar-btn-label">{label}</span>
            </ToolbarBtn>
          );
        })}
      </ToolbarGroup>
    </div>
  );
}

/** Switches side by side, each active while on: its icon, its symbol (label as tooltip and name) or its label. */
function SwitchGroup({ defs, values, onChange }: {
  defs: readonly ToggleDef[];
  values: Record<string, BlockSettingValue>;
  onChange: (def: BlockSettingDef, value: BlockSettingValue) => void;
}) {
  const { t } = useTranslation();
  if (defs[0].icon) {
    return (
      <IconSwitchGroup
        label={t('blocks.settings')}
        switches={defs.map((def) => ({
          key: def.key,
          icon: def.icon!,
          title: def.hintKey ? `${t(def.labelKey)} — ${t(def.hintKey)}` : t(def.labelKey),
          on: values[def.key] === true,
        }))}
        onToggle={(key, on) => {
          const def = defs.find((d) => d.key === key);
          if (def) onChange(def, on);
        }}
      />
    );
  }
  return (
    <ToolbarGroup>
      {defs.map((def) => {
        const label = t(def.labelKey);
        const on = values[def.key] === true;
        const { symbol } = def;
        return (
          <ToolbarBtn
            key={def.key}
            toggle
            active={on}
            title={symbol ? label : undefined}
            ariaLabel={symbol ? label : undefined}
            onClick={() => onChange(def, !on)}
          >
            {symbol
              ? <span className="block-settings-symbol" aria-hidden="true">{symbol}</span>
              : <span className="editor-toolbar-btn-label">{label}</span>}
          </ToolbarBtn>
        );
      })}
    </ToolbarGroup>
  );
}
