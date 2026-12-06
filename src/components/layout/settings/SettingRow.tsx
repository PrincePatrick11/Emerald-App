import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SettingDef } from '../../../lib/settings/define';
import { useSettingValue } from '../../../hooks/useSettingValue';
import type { FontChoice } from '../../../themes/theme';
import FontPicker from '../../ui/FontPicker';
import SegmentedControl from '../../ui/SegmentedControl';
import { Switch } from '../../ui/Switch';
import HelpTip from './HelpTip';
import { LIST_VIEWS } from './settingViews';

/**
 * One setting's row, drawn from its description alone: icon, name and "?" on
 * the left, the control its kind asks for on the right — a switch, a
 * segmented choice, a number, a font — or a list's own editor below. An
 * `own` setting has no row; its section draws it.
 */
export default function SettingRow({ def }: { def: SettingDef }) {
  const { t } = useTranslation();
  const [value, setValue] = useSettingValue(def);
  const label = t(def.labelKey);
  const help = def.helpKey ? <HelpTip text={t(def.helpKey)} label={label} /> : null;
  const Icon = def.icon;
  const id = `setting-${def.key.replace(/\./g, '-')}`;

  if (def.kind === 'own') return null;

  const name = (
    <span className="flex items-center gap-2.5 min-w-0 text-[13px] leading-4">
      {Icon && <Icon size={14} className="shrink-0" />}
      {def.kind === 'choice' || def.kind === 'list'
        ? <span>{label}</span>
        // A click on the name toggles a switch, as in `SwitchRow`.
        : <label htmlFor={id} className={def.kind === 'switch' ? 'cursor-pointer' : undefined}>{label}</label>}
      {help}
    </span>
  );

  return (
    <div className="settings-setting-row" data-setting={def.key}>
      {name}
      {def.kind === 'switch' && <Switch id={id} checked={value === true} onChange={setValue} />}
      {def.kind === 'choice' && (
        <SegmentedControl
          ariaLabel={label}
          // Segments carry an index: an option's value may be `null` or a boolean.
          options={def.options.map((o, index) => ({ value: index, label: o.label(t), title: o.title?.(t) }))}
          value={def.options.findIndex((o) => o.value === value)}
          onChange={(index) => setValue(def.options[index].value)}
          className="flex-wrap"
        />
      )}
      {def.kind === 'number' && <NumberField id={id} def={def} value={value} onChange={setValue} />}
      {def.kind === 'font' && (
        <div className="w-full">
          <FontPicker
            id={id}
            value={value as FontChoice}
            onChange={setValue}
            fallback={def.fallback}
            triggerClassName="input-field settings-field"
          />
        </div>
      )}
      {def.kind === 'list' && <ListView def={def} value={value} onChange={setValue} />}
    </div>
  );
}

function ListView({ def, value, onChange }: { def: Extract<SettingDef, { kind: 'list' }>; value: unknown; onChange: (value: unknown) => void }) {
  const View = LIST_VIEWS[def.view];
  return (
    <div className="w-full">
      <View value={value} onChange={onChange} />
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
