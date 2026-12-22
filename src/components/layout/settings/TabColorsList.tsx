import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, RotateCcw, X } from '../../../lib/emeraldIconSet';
import Button from '../../ui/Button';
import { generateId } from '../../../lib/helpers';
import {
  MAX_TAB_COLORS, defaultTabColors, isDefaultTabColors, nextTabColor, tabColorLabel, type TabColorDef,
} from '../../../lib/tabColors';

/**
 * One colour: a round swatch that opens the system's colour picker, and a
 * small × to remove it. While the picker is open the swatch follows it; the
 * setting is written once, when the picker closes (the native `change` —
 * React's `onChange` is the `input` event, which fires at every step).
 */
function TabColorField({ def, label, canRemove, onChange, onRemove }: {
  def: TabColorDef;
  label: string;
  canRemove: boolean;
  onChange: (color: string) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const commit = useRef(onChange);
  commit.current = onChange;

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const onCommit = () => {
      setDraft(null);
      commit.current(el.value.toLowerCase());
    };
    el.addEventListener('change', onCommit);
    return () => el.removeEventListener('change', onCommit);
  }, []);

  const color = draft ?? def.color;
  return (
    <span className="tab-color-field">
      <label className="tab-color-swatch" style={{ background: color }} title={label}>
        <input
          ref={input}
          type="color"
          value={color}
          aria-label={t('settings.tabColorChange', { name: label })}
          onChange={(e) => setDraft(e.target.value.toLowerCase())}
          // A picker closed without a `change` leaves nothing saved: show the stored colour again.
          onBlur={() => setDraft(null)}
        />
      </label>
      <button
        type="button"
        className="tab-color-remove"
        disabled={!canRemove}
        title={t('settings.tabColorRemove', { name: label })}
        aria-label={t('settings.tabColorRemove', { name: label })}
        onClick={onRemove}
      >
        <X size={12} />
      </button>
    </span>
  );
}

/**
 * The editor of the colours a tab's menu offers (the device setting
 * `tabColors`): each colour changed through the system's picker, removed by
 * its ×, added by ＋ up to `MAX_TAB_COLORS`, and the built-in list back by
 * "Reset". One stays, as with the emoji defaults.
 */
export default function TabColorsList({ value, onChange }: {
  value: TabColorDef[];
  onChange: (value: TabColorDef[]) => void;
}) {
  const { t } = useTranslation();

  const change = (id: string, color: string) => onChange(value.map((def) => (def.id === id ? { ...def, color } : def)));
  const remove = (id: string) => { if (value.length > 1) onChange(value.filter((def) => def.id !== id)); };
  const add = () => { if (value.length < MAX_TAB_COLORS) onChange([...value, { id: generateId(), color: nextTabColor(value) }]); };

  return (
    <div className="panel p-2 flex items-center gap-2">
      <div className="tab-color-list flex-1 min-w-0">
        {value.map((def, index) => (
          <TabColorField
            key={def.id}
            def={def}
            label={tabColorLabel(def, index, t)}
            canRemove={value.length > 1}
            onChange={(color) => change(def.id, color)}
            onRemove={() => remove(def.id)}
          />
        ))}
        <button
          type="button"
          className="tab-color-add"
          disabled={value.length >= MAX_TAB_COLORS}
          title={t('settings.tabColorAdd')}
          aria-label={t('settings.tabColorAdd')}
          onClick={add}
        >
          <Plus size={14} />
        </button>
      </div>
      {!isDefaultTabColors(value) && (
        <Button variant="secondary" onClick={() => onChange(defaultTabColors())} className="shrink-0 self-start">
          <RotateCcw size={14} />
          {t('settings.tabColorsReset')}
        </Button>
      )}
    </div>
  );
}
