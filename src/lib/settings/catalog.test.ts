import { defaultRailLayout } from '../railLayout';
import { describe, expect, expectTypeOf, it } from 'vitest';
import en from '../../i18n/locales/en.json';
import { ALL_SETTINGS, SETTINGS_SECTIONS, VAULT_SETTING_GROUPS } from './catalog';
import { settingSummary } from './summary';
import {
  DEFAULT_VAULT_SETTINGS, importableSettings, normalizeVaultSettings, withSettingsGroups, type VaultSettings,
} from '../vaultSettings';
import { normalizeDeviceSettings, type DeviceSettings } from '../deviceSettings';
import type { FontChoice } from '../../themes/theme';
import type { CustomTheme } from '../../themes/customTheme';
import { DEFAULT_TAB_COLORS } from '../tabColors';

const t = (key: string, options?: Record<string, unknown>) => (options ? `${key}:${JSON.stringify(options)}` : key);

function translated(key: string): boolean {
  let node: unknown = en;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return false;
    node = (node as Record<string, unknown>)[part] ?? (node as Record<string, unknown>)[`${part}_other`];
  }
  return typeof node === 'string';
}

describe('the catalog', () => {
  it('describes every setting once, in a known section, with texts that exist', () => {
    const keys = ALL_SETTINGS.map((def) => `${def.scope}:${def.key}`);
    expect(new Set(keys).size).toBe(keys.length);
    const sections = new Set<string>(SETTINGS_SECTIONS.map((s) => s.id));
    for (const def of ALL_SETTINGS) {
      expect(sections.has(def.section), def.key).toBe(true);
      expect(translated(def.labelKey), def.labelKey).toBe(true);
      if (def.helpKey) expect(translated(def.helpKey), def.helpKey).toBe(true);
    }
    for (const section of SETTINGS_SECTIONS) {
      expect(translated(section.labelKey), section.labelKey).toBe(true);
      if ('helpKey' in section) expect(translated(section.helpKey), section.helpKey).toBe(true);
    }
    for (const group of VAULT_SETTING_GROUPS) expect(translated(group.labelKey), group.labelKey).toBe(true);
  });

  it('gives every setting a default its own check lets through', () => {
    for (const def of ALL_SETTINGS) {
      expect(def.normalize(def.default, {}), def.key).toEqual(def.default);
      expect(def.normalize({ not: 'a value' }, {}), def.key).toEqual(def.default);
      if (def.kind === 'choice') expect(def.options.some((o) => o.value === def.default), def.key).toBe(true);
    }
  });

  it('lists under APP only what applies to the installation, under VAULT only what applies to the vault', () => {
    for (const section of SETTINGS_SECTIONS) {
      for (const def of ALL_SETTINGS.filter((d) => d.section === section.id)) {
        if (section.group === 'app') expect(def.scope, def.key).toBe('device');
        if (section.group === 'vault') expect(def.scope, def.key).not.toBe('device');
      }
    }
  });

  it('keeps every vault setting in a group of settings.json', () => {
    const groups = new Set<string>(VAULT_SETTING_GROUPS.map((g) => g.id));
    for (const def of ALL_SETTINGS.filter((d) => d.scope === 'vault')) {
      expect(groups.has(def.key.split('.')[0]), def.key).toBe(true);
    }
  });

  it('has a short value for every setting a row shows', () => {
    for (const def of ALL_SETTINGS.filter((d) => d.kind !== 'own')) {
      expect(settingSummary(def, def.default, t), def.key).not.toBe('');
    }
  });
});

describe('vault settings from the catalog', () => {
  it('has the same defaults as before the catalog', () => {
    expect(DEFAULT_VAULT_SETTINGS).toEqual({
      version: 1,
      appearance: { editorFont: 'lora', editorFontSize: 17, areaFocus: 'frame' },
      trash: { retentionDays: 30 },
      leftList: { limit: null },
      emojis: { defaults: null },
      images: { maxEdge: null, maxSizeMb: null, optimizePhotos: true },
      tags: { createInline: true },
      // The settings added later default to what the app did before them —
      // except `readableLineLength`, on by default on purpose.
      editor: {
        markdownShortcuts: true, typography: true, autoLinks: true,
        openEntriesIn: 'view', readableLineLength: true, wordCount: true, confirmExternalLinks: false,
      },
      templates: { defaultTemplateId: null },
      tabs: { openInBackground: true, restoreOnStart: true, newTabShows: 'currentView', listClickOpens: 'sameTab' },
      rail: { layout: defaultRailLayout() },
      tasks: { defaultPriority: 'medium' },
      export: { pdfPaper: 'a4' },
      security: { autoLockMinutes: null },
    });
  });

  it('reads a settings file from before the new settings with their defaults', () => {
    const read = normalizeVaultSettings({ editor: { typography: false }, tabs: { openInBackground: false } });
    expect(read.editor).toMatchObject({ typography: false, openEntriesIn: 'view', wordCount: true, confirmExternalLinks: false });
    expect(read.tabs).toEqual({ openInBackground: false, restoreOnStart: true, newTabShows: 'currentView', listClickOpens: 'sameTab' });
    expect(read.security.autoLockMinutes).toBeNull();
    expect(normalizeVaultSettings({ security: { autoLockMinutes: 7 }, export: { pdfPaper: 'legal' } })).toMatchObject({
      security: { autoLockMinutes: null }, export: { pdfPaper: 'a4' },
    });
  });

  it('types each field as its description', () => {
    expectTypeOf<VaultSettings['appearance']['editorFont']>().toEqualTypeOf<FontChoice>();
    expectTypeOf<DeviceSettings['uiFont']>().toEqualTypeOf<FontChoice>();
    expectTypeOf<DeviceSettings['uiScale']>().toEqualTypeOf<90 | 100 | 110 | 120>();
    expectTypeOf<VaultSettings['trash']['retentionDays']>().toEqualTypeOf<7 | 14 | 30 | 60 | 90 | null>();
    expectTypeOf<VaultSettings['tags']['createInline']>().toEqualTypeOf<boolean>();
    expectTypeOf<VaultSettings['emojis']['defaults']>().toEqualTypeOf<string[] | null>();
    expectTypeOf<VaultSettings['templates']['defaultTemplateId']>().toEqualTypeOf<string | null>();
    expectTypeOf<DeviceSettings['customThemes']>().toEqualTypeOf<CustomTheme[]>();
  });

  it('turns invalid values into the default and keeps valid ones', () => {
    const read = normalizeVaultSettings({
      appearance: { editorFont: 42, editorFontSize: 19, areaFocus: 'glow' },
      trash: { retentionDays: null },
      leftList: { limit: 7 },
      emojis: { defaults: ['✨', '✨', '', 3, '🌙'] },
      images: { maxEdge: 1920, maxSizeMb: '5', optimizePhotos: 'yes' },
      tags: { createInline: false },
      templates: { defaultTemplateId: '../evil' },
      tabs: { openInBackground: false },
    });
    expect(read.appearance).toEqual({ editorFont: 'lora', editorFontSize: 17, areaFocus: 'frame' });
    expect(read.trash.retentionDays).toBeNull();
    expect(read.leftList.limit).toBeNull();
    expect(read.emojis.defaults).toEqual(['✨', '🌙']);
    expect(read.images).toEqual({ maxEdge: 1920, maxSizeMb: null, optimizePhotos: true });
    expect(read.tags.createInline).toBe(false);
    expect(read.templates.defaultTemplateId).toBeNull();
    expect(read.tabs.openInBackground).toBe(false);
    expect(normalizeVaultSettings({ templates: { defaultTemplateId: 'tpl_1-a' } }).templates.defaultTemplateId).toBe('tpl_1-a');
    expect(normalizeVaultSettings({ emojis: { defaults: [] } }).emojis.defaults).toBeNull();
  });

  it('keeps what a newer build wrote, and a newer version number', () => {
    const read = normalizeVaultSettings({ version: 3, future: { a: 1 }, editor: { spellcheck: true } }) as unknown as Record<string, Record<string, unknown>>;
    expect(read.version).toBe(3);
    expect(read.future).toEqual({ a: 1 });
    expect(read.editor.spellcheck).toBe(true);
    expect(normalizeVaultSettings({ version: 'x' }).version).toBe(1);
  });
});

describe('settings through a backup', () => {
  const chosen: VaultSettings = {
    ...DEFAULT_VAULT_SETTINGS,
    appearance: { editorFont: 'merriweather', editorFontSize: 20, areaFocus: 'recede' },
    trash: { retentionDays: null },
    leftList: { limit: 25 },
    emojis: { defaults: ['🌙', '✨'] },
    images: { maxEdge: 2560, maxSizeMb: 5, optimizePhotos: false },
    tags: { createInline: false },
    editor: {
      markdownShortcuts: false, typography: true, autoLinks: false,
      openEntriesIn: 'edit', readableLineLength: false, wordCount: false, confirmExternalLinks: true,
    },
    templates: { defaultTemplateId: 'tpl-ritual' },
    tabs: { openInBackground: false, restoreOnStart: false, newTabShows: 'currentView', listClickOpens: 'newTab' },
    tasks: { defaultPriority: 'high' },
    export: { pdfPaper: 'letter' },
    security: { autoLockMinutes: 15 },
  };

  it('arrive unchanged after a round through the file', () => {
    const file = JSON.parse(JSON.stringify({ ...chosen, someoneElse: { huge: 'x' } }));
    expect(importableSettings(file)).toEqual(chosen);
  });

  it('merge only the chosen groups', () => {
    const merged = withSettingsGroups(DEFAULT_VAULT_SETTINGS, chosen, ['images', 'tabs'], chosen);
    expect(merged.images).toEqual(chosen.images);
    expect(merged.tabs).toEqual(chosen.tabs);
    expect(merged.appearance).toEqual(DEFAULT_VAULT_SETTINGS.appearance);
  });

  it('leave a group or a setting alone that an older backup does not hold', () => {
    const older = { tabs: { openInBackground: true } };
    const merged = withSettingsGroups(chosen, importableSettings(older)!, ['tabs', 'images'], older);
    expect(merged.tabs).toEqual({ ...chosen.tabs, openInBackground: true });
    expect(merged.images).toEqual(chosen.images);
  });

  it('bring nothing when the file has none', () => {
    expect(importableSettings(undefined)).toBeNull();
    expect(importableSettings([1, 2])).toBeNull();
  });
});

describe('device settings from the catalog', () => {
  it('check the language and a theme against the custom themes beside it', () => {
    expect(normalizeDeviceSettings({})).toEqual({
      version: 1, language: 'en', theme: 'emerald-noctis', lightTheme: 'emerald-parchment', darkTheme: 'emerald-noctis',
      customThemes: [], iconPack: 'lucide', customIconPacks: [], startup: 'lastVault', dateFormat: 'language', timeFormat: 'language', weekStart: 'language',
      reduceMotion: false, uiFont: 'inter', uiScale: 100, tabColors: DEFAULT_TAB_COLORS, shortcuts: {},
    });
    expect(normalizeDeviceSettings({ language: 'de', theme: 'emerald-parchment' })).toMatchObject({ language: 'de', theme: 'emerald-parchment' });
    expect(normalizeDeviceSettings({ language: 'xx', theme: 'custom:gone' })).toMatchObject({ language: 'en', theme: 'emerald-noctis' });
  });

  it('take the interface font and size as device settings, as the boot mirror writes them', () => {
    expect(normalizeDeviceSettings({ uiFont: 'system:Georgia', uiScale: '110' })).toMatchObject({ uiFont: 'system:Georgia', uiScale: 110 });
    expect(normalizeDeviceSettings({ uiFont: 42, uiScale: 115 })).toMatchObject({ uiFont: 'inter', uiScale: 100 });
  });

  it('drop what is no device setting', () => {
    expect(normalizeDeviceSettings({ adoptedFrom: ['a'] })).not.toHaveProperty('adoptedFrom');
  });
});
