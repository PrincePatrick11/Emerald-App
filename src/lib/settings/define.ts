import type { LucideIcon } from 'lucide-react';
import type { FontChoice, FontFallback } from '../../themes/theme';
import { oneOf } from '../helpers';

/**
 * The shape of one setting's description in the catalog (`catalog.ts`).
 * General code — the store's defaults and validation, the settings rows, the
 * value shown in a list — reads only these descriptions, never a setting by
 * name. How to add one: `Documentation/architecture/storage.md` → Vault Settings.
 */

/**
 * Where a value lives. `vault`: the vault's `settings.json`, travels with a
 * backup. `device`: this installation's `device.json`. `vaultLocal`: this vault,
 * only on this machine (the keyring) — its section stores it itself.
 */
export type SettingScope = 'vault' | 'device' | 'vaultLocal';

/** `t` as the descriptions need it, without tying them to i18next's types. */
export type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The list views that a `list` setting brings along (`components/layout/settings/settingViews.tsx`). */
export type ListViewId = 'emojiDefaults' | 'tabColors';

interface SettingBase<K extends string, T> {
  /** `group.field` for a vault setting — the place in `settings.json`; the field name for the others. */
  key: K;
  /** The section it is shown in (`SETTINGS_SECTIONS`). */
  section: string;
  scope: SettingScope;
  icon?: LucideIcon;
  labelKey: string;
  /** The explanation behind the row's "?". */
  helpKey?: string;
  /**
   * The title of the card the row stands on. Rows that follow each other with
   * the same card share it; a row without one stands on an untitled card.
   */
  card?: string;
  /**
   * `section`: its section's own content draws the row (`SettingRow`) where it
   * belongs — among what only that content knows, such as whether the vault
   * is encrypted. The section's generic rows leave it out.
   */
  drawnBy?: 'section';
  default: T;
  /**
   * Turns whatever was read into a valid value, invalid ones into the default.
   * `group` is the raw group (for a device setting: the raw file) the value
   * came from — for a value that depends on another one in it.
   */
  normalize: (raw: unknown, group: Record<string, unknown>) => T;
  /** The short value shown beside the name in a list of settings. Each kind has a default.
   *  A method, so a description of any value type still counts as a `SettingDef`. */
  summary?(value: T, t: Translate): string;
}

export interface SwitchSetting<K extends string = string> extends SettingBase<K, boolean> {
  kind: 'switch';
}

export interface ChoiceOption<T> {
  value: T;
  label: (t: Translate) => string;
  /** The option's tooltip. */
  title?: (t: Translate) => string;
}

export interface ChoiceSetting<K extends string = string, T = unknown> extends SettingBase<K, T> {
  kind: 'choice';
  options: readonly ChoiceOption<T>[];
  /** `menu`: a menu to open instead of the segments — for options too many or too long to stand side by side. */
  display?: 'segments' | 'menu';
  /** What the value looks like in use, shown grey before the control ("06.12.2026") and beside each option of a menu. */
  sample?(value: T, t: Translate): string;
}

export interface NumberSetting<K extends string = string> extends SettingBase<K, number> {
  kind: 'number';
  min: number;
  max: number;
  step?: number;
  /** Shown after the field: "px", "days" … */
  unitKey?: string;
}

export interface FontSetting<K extends string = string> extends SettingBase<K, FontChoice> {
  kind: 'font';
  /** The place's fallback fonts, for the picker's samples. */
  fallback: FontFallback;
}

/** A value with an editor of its own, registered under `view`. */
export interface ListSetting<K extends string = string, T = unknown> extends SettingBase<K, T> {
  kind: 'list';
  view: ListViewId;
}

/**
 * A value that no settings row shows: the section it belongs to draws it
 * itself (security, the start page's design) or it is set elsewhere in the
 * app (the default template, with the templates).
 */
export interface OwnSetting<K extends string = string, T = unknown> extends SettingBase<K, T> {
  kind: 'own';
}

export type SettingDef<K extends string = string, T = unknown> =
  | SwitchSetting<K>
  | ChoiceSetting<K, T>
  | NumberSetting<K>
  | FontSetting<K>
  | ListSetting<K, T>
  | OwnSetting<K, T>;

/** The value type a description describes. */
export type SettingValue<D> = D extends { normalize: (raw: unknown, group: Record<string, unknown>) => infer T } ? T : never;

type Described<K extends string, S> = Omit<S, 'kind' | 'key' | 'normalize'> & { key: K };

/** Whether a settings row draws it: not an `own` setting, nor one its section draws itself. */
export function hasGenericRow(def: SettingDef): boolean {
  return def.kind !== 'own' && def.drawnBy !== 'section';
}

export function switchSetting<const K extends string>(d: Described<K, SwitchSetting<K>>): SwitchSetting<K> {
  return { ...d, kind: 'switch', normalize: (raw) => (typeof raw === 'boolean' ? raw : d.default) };
}

/**
 * A choice among fixed options. Without its own `normalize` only an option's
 * value passes; `numeric` also takes a number written as text (the boot mirror's).
 */
export function choiceSetting<const K extends string, const T>(
  d: Omit<ChoiceSetting<K, T>, 'kind' | 'normalize'> & { normalize?: ChoiceSetting<K, T>['normalize']; numeric?: boolean },
): ChoiceSetting<K, T> {
  const { numeric, normalize, ...rest } = d;
  const values = d.options.map((o) => o.value);
  return {
    ...rest,
    kind: 'choice',
    normalize: normalize ?? ((raw) => {
      // The boot mirror stores numbers as text.
      const value = numeric && typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
      return oneOf(value, values, d.default);
    }),
  };
}

export function numberSetting<const K extends string>(d: Described<K, NumberSetting<K>>): NumberSetting<K> {
  return {
    ...d,
    kind: 'number',
    normalize: (raw) => (typeof raw === 'number' && Number.isFinite(raw) && raw >= d.min && raw <= d.max ? raw : d.default),
  };
}

export function fontSetting<const K extends string>(
  d: Omit<FontSetting<K>, 'kind'>,
): FontSetting<K> {
  return { ...d, kind: 'font' };
}

export function listSetting<const K extends string, T>(d: Omit<ListSetting<K, T>, 'kind'>): ListSetting<K, T> {
  return { ...d, kind: 'list' };
}

export function ownSetting<const K extends string, T>(d: Omit<OwnSetting<K, T>, 'kind'>): OwnSetting<K, T> {
  return { ...d, kind: 'own' };
}

/**
 * A section of the settings. `own`: besides its rows it draws content of its
 * own (security, cleaning up pictures, the backup), registered under its id in
 * `SECTION_CONTENT` (`components/layout/settings/settingViews.tsx`). `group`
 * is where the settings page lists it, and so what it promises without a word:
 * `app` — this installation's, every setting in it a device one, open without
 * a vault; `vault` — the open vault's, shown only while one is open;
 * `elsewhere` — a place in the app that shows its settings itself (the templates).
 */
export interface SectionDef {
  id: string;
  icon: LucideIcon;
  labelKey: string;
  helpKey?: string;
  own?: boolean;
  group: 'app' | 'vault' | 'elsewhere';
  /**
   * Rows the section draws itself without a setting of the catalog behind
   * them (the language, the updates), so the settings page's search finds them too:
   * `key` is the row's `data-setting`.
   */
  rows?: readonly { key: string; labelKey: string; helpKey?: string }[];
}

/**
 * A key's parts: a vault setting's `group.field` (its place in
 * `settings.json`), `null` for a device or `vaultLocal` key without a group.
 */
export function splitSettingKey(key: string): { group: string; field: string } | null {
  const dot = key.indexOf('.');
  return dot < 0 ? null : { group: key.slice(0, dot), field: key.slice(dot + 1) };
}
