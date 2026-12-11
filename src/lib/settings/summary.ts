import { FONT_OPTIONS, systemFontFamily, type FontChoice } from '../../themes/theme';
import type { SettingDef, Translate } from './define';

/**
 * The short value shown beside a setting's name in a list of settings: its
 * description's own `summary`, otherwise what its kind says — the chosen
 * option's label, on/off, the font's name. Empty for a value nothing shows.
 */
export function settingSummary(def: SettingDef, value: unknown, t: Translate): string {
  if (def.summary) return (def as { summary(value: unknown, t: Translate): string }).summary(value, t);
  switch (def.kind) {
    case 'switch':
      return t(value ? 'settings.on' : 'settings.off');
    case 'choice':
      return def.options.find((o) => o.value === value)?.label(t) ?? '';
    case 'number':
      return def.unitKey ? `${String(value)} ${t(def.unitKey)}` : String(value);
    case 'font': {
      const choice = value as FontChoice;
      return systemFontFamily(choice) ?? FONT_OPTIONS.find((f) => f.id === choice)?.label ?? String(choice);
    }
    default:
      return '';
  }
}
