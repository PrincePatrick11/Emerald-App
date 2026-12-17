import { describe, expect, it } from 'vitest';
import en from '../../i18n/locales/en.json';
import { foldForSearch, searchSettings } from './search';

const t = (key: string) => {
  let node: unknown = en;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)?.[part];
  return typeof node === 'string' ? node : key;
};
const all = () => true;

describe('the settings search', () => {
  it('folds case, accents and ß', () => {
    expect(foldForSearch('  UI-Größe ')).toBe('ui-grosse');
    expect(foldForSearch('Écran')).toBe('ecran');
  });

  it('finds a setting by its name and leads to its section and row', () => {
    const hits = searchSettings('reduce motion', t, all);
    expect(hits[0]).toMatchObject({ section: 'design', setting: 'reduceMotion' });
  });

  it('finds a section by its name, before the settings in it', () => {
    const hits = searchSettings(t('settings.sectionImages'), t, all);
    expect(hits[0]).toEqual({ section: 'images', label: t('settings.sectionImages') });
  });

  it('finds a setting by its help text, after the names', () => {
    const help = t('settings.trashRetentionHint').split(' ').slice(0, 3).join(' ');
    const hits = searchSettings(help, t, all);
    expect(hits.some((h) => h.setting === 'trash.retentionDays')).toBe(true);
  });

  it('finds a keyboard shortcut command by its name', () => {
    expect(searchSettings('close tab', t, all)).toContainEqual({ section: 'shortcuts', setting: 'shortcuts.closeTab', label: t('shortcuts.commands.closeTab') });
  });

  it('finds the rows a section draws itself: the language, the backup plan rows, the update rows', () => {
    expect(searchSettings('language', t, all)).toContainEqual({ section: 'general', setting: 'language', label: t('settings.language') });
    expect(searchSettings('update server', t, all)[0]).toMatchObject({ section: 'updates', setting: 'updates.source' });
    expect(searchSettings('updates', t, all)[0]).toEqual({ section: 'updates', label: t('settings.updates') });
    expect(searchSettings('backup plan', t, all)[0]).toEqual({ section: 'backupPlan', label: t('autoBackup.planTitle') });
    expect(searchSettings('weekday', t, all)).toContainEqual({ section: 'backupPlan', setting: 'backupPlan.weekday', label: t('autoBackup.weekday') });
  });

  it('leaves out the sections that cannot open, and finds nothing for nothing', () => {
    expect(searchSettings('trash', t, (s) => s !== 'entries').some((h) => h.section === 'entries')).toBe(false);
    expect(searchSettings('   ', t, all)).toEqual([]);
  });
});
