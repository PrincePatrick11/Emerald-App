import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { ToolbarBtn, ToolbarDivider, ToolbarGroup } from '../editors/shared/toolbarParts';
import type { BlockSettingDef, BlockSettingValue } from '../../lib/blocks/blockType';
import IconSwitchGroup from './IconSwitchGroup';

type ToggleDef = Extract<BlockSettingDef, { kind: 'toggle' }>;
type SelectDef = Extract<BlockSettingDef, { kind: 'select' }>;

/** The groups in the order of the settings: each choice alone, switches side by side. */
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

type OnChange = (def: BlockSettingDef, value: BlockSettingValue) => void;

/**
 * A block's settings under its row in the properties' block list (a block
 * whose type offers where it shows): grouped as below, with the formatting
 * bar's parts on its surface (`.editor-toolbar`). In the text, a block's
 * settings are in its settings field instead (`BlockSettingsField`).
 * The panel is narrow and wraps them, so its stylesheet drops the dividers
 * for a gap.
 */
export default function BlockSettingsRow({ defs, values, onChange }: {
  defs: readonly BlockSettingDef[];
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('blocks.settings')} className="editor-toolbar block-settings-bar">
      <SettingGroups defs={defs} values={values} onChange={onChange} />
    </div>
  );
}

/** Settings as groups, apart by dividers. */
function SettingGroups({ defs, values, onChange }: {
  defs: readonly BlockSettingDef[];
  values: Record<string, BlockSettingValue>;
  onChange: OnChange;
}) {
  return (
    <>
      {groupSettings(defs).map((group, i) => (
        <Fragment key={group.kind === 'select' ? group.def.key : group.defs[0].key}>
          {i > 0 && <ToolbarDivider />}
          {group.kind === 'select'
            ? <ChoiceGroup def={group.def} value={values[group.def.key]} onChange={onChange} />
            : <SwitchGroup defs={group.defs} values={values} onChange={onChange} />}
        </Fragment>
      ))}
    </>
  );
}

/** A choice: one button per option, the chosen one active; named after the setting. An option with an icon shows it, its label as tooltip. */
function ChoiceGroup({ def, value, onChange }: {
  def: SelectDef;
  value: BlockSettingValue | undefined;
  onChange: OnChange;
}) {
  const { t } = useTranslation();
  return (
    // Names the choice for assistive tech; `ToolbarGroup` takes no label.
    <div role="group" aria-label={t(def.labelKey)} className="contents">
      <ToolbarGroup>
        {def.options.map((option) => {
          const label = t(option.labelKey);
          const Icon = option.icon;
          return (
            <ToolbarBtn
              key={option.value}
              toggle
              active={value === option.value}
              title={Icon ? label : undefined}
              ariaLabel={Icon ? label : undefined}
              onClick={() => onChange(def, option.value)}
            >
              {Icon ? <Icon size={14} /> : <span className="editor-toolbar-btn-label">{label}</span>}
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
  onChange: OnChange;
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
