import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { SettingDef } from '../../../lib/settings/define';
import { useSettingValue } from '../../../hooks/useSettingValue';
import type { FontChoice } from '../../../themes/theme';
import FieldDropdown from '../../ui/FieldDropdown';
import FontPicker from '../../ui/FontPicker';
import SegmentedControl from '../../ui/SegmentedControl';
import { Switch } from '../../ui/Switch';
import { SettingsRow } from './SettingsSection';
import { LIST_VIEWS } from './settingViews';

/**
 * One setting's row (`SettingsRow`), drawn from its description alone: icon,
 * name and "?" on the left, the control its kind asks for on the right — a
 * switch, a segmented choice, a number, a font — or a list's own editor below.
 * An `own` setting has no row; its section draws it.
 */
export default function SettingRow({ def }: { def: SettingDef }) {
  const { t } = useTranslation();
  const [value, setValue] = useSettingValue(def);
  const label = t(def.labelKey);
  const id = `setting-${def.key.replace(/\./g, '-')}`;

  if (def.kind === 'own') return null;

  let control: ReactNode;
  switch (def.kind) {
    case 'switch':
      control = <Switch id={id} checked={value === true} onChange={setValue} />;
      break;
    case 'choice':
      control = def.display === 'menu' ? (
        <ChoiceMenu def={def} value={value} label={label} onChange={setValue} />
      ) : (
        <SegmentedControl
          ariaLabel={label}
          // Segments carry an index: an option's value may be `null` or a boolean.
          options={def.options.map((o, index) => ({ value: index, label: o.label(t), title: o.title?.(t) }))}
          value={def.options.findIndex((o) => o.value === value)}
          onChange={(index) => setValue(def.options[index].value)}
          className="flex-wrap justify-end"
        />
      );
      break;
    case 'number':
      control = <NumberField id={id} def={def} value={value} onChange={setValue} />;
      break;
    case 'font':
      control = (
        <div className="w-56">
          <FontPicker
            id={id}
            value={value as FontChoice}
            onChange={setValue}
            fallback={def.fallback}
            triggerClassName="input-field settings-field"
          />
        </div>
      );
      break;
    case 'list': {
      const View = LIST_VIEWS[def.view];
      control = <View value={value} onChange={setValue} />;
      break;
    }
  }

  return (
    <SettingsRow
      setting={def.key}
      icon={def.icon}
      label={label}
      help={def.helpKey ? t(def.helpKey) : undefined}
      // A click on the name toggles a switch, as in `SwitchRow`; a choice or a list has no one control to name.
      htmlFor={def.kind === 'choice' || def.kind === 'list' ? undefined : id}
      wide={def.kind === 'list'}
    >
      {def.kind === 'choice' && def.sample ? (
        <span className="flex items-center gap-3">
          <span className="settings-row-sample">{def.sample(value, t)}</span>
          {control}
        </span>
      ) : control}
    </SettingsRow>
  );
}

/** A choice as a menu to open, for options too many or too long for segments. */
function ChoiceMenu({ def, value, label, onChange }: {
  def: Extract<SettingDef, { kind: 'choice' }>;
  value: unknown;
  label: string;
  onChange: (value: unknown) => void;
}) {
  const { t } = useTranslation();
  // Options by index: a value may be `null`, a number or a boolean. Each with
  // its sample, where the setting has one: what it would look like, chosen.
  const options = def.options.map((o, index) => ({
    value: String(index), label: o.label(t), title: o.title?.(t), hint: def.sample?.(o.value, t),
  }));
  const current = String(def.options.findIndex((o) => o.value === value));
  return (
    <div className="w-56">
      <FieldDropdown
        variant="settings"
        value={current}
        options={options}
        onChange={(index) => onChange(def.options[Number(index)].value)}
        align="right"
        ariaLabel={label}
      />
    </div>
  );
}

/**
 * A number typed in: what the field shows is local while typing, so a value on
 * the way ("1" towards "15") is not thrown back; it is saved on leaving the
 * field or Enter when the description accepts it, otherwise the field shows
 * the stored value again.
 */
function NumberField({ id, def, value, onChange }: {
  id: string;
  def: Extract<SettingDef, { kind: 'number' }>;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const { t } = useTranslation();
  const stored = typeof value === 'number' ? value : def.default;
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const typed = Number(draft);
    if (draft.trim() !== '' && def.normalize(typed, {}) === typed) onChange(typed);
    setDraft(null);
  };
  return (
    <span className="flex items-center gap-2 text-xs text-muted">
      <input
        id={id}
        type="number"
        className="input-field settings-field w-24 tabular-nums"
        min={def.min}
        max={def.max}
        step={def.step ?? 1}
        value={draft ?? String(stored)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
      />
      {def.unitKey && t(def.unitKey)}
    </span>
  );
}
