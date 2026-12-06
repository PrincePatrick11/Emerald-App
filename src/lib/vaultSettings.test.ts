import { describe, expect, it } from 'vitest';
import { DEFAULT_VAULT_SETTINGS, importableSettings, normalizeVaultSettings } from './vaultSettings';

describe('importableSettings', () => {
  it('never carries an automatic-backup setting from a file into the vault', () => {
    const fromFile = { ...DEFAULT_VAULT_SETTINGS, autoBackup: { enabled: false }, backup: { enabled: false } };
    const result = importableSettings(fromFile) as unknown as Record<string, unknown>;
    expect(result).not.toBeNull();
    expect(Object.keys(result).sort()).toEqual(['version', ...Object.keys(DEFAULT_VAULT_SETTINGS).filter((k) => k !== 'version')].sort());
    expect(result).not.toHaveProperty('autoBackup');
    expect(result).not.toHaveProperty('backup');
  });
});

describe('tab settings', () => {
  it('open new tabs in the background by default, and only a real flag changes that', () => {
    expect(normalizeVaultSettings({}).tabs.openInBackground).toBe(true);
    expect(normalizeVaultSettings({ tabs: { openInBackground: false } }).tabs.openInBackground).toBe(false);
    expect(normalizeVaultSettings({ tabs: { openInBackground: 'no' } }).tabs.openInBackground).toBe(true);
  });
});

describe('area focus', () => {
  it('is a frame by default, and only a known value changes that', () => {
    expect(normalizeVaultSettings({}).appearance.areaFocus).toBe('frame');
    expect(normalizeVaultSettings({ appearance: { areaFocus: 'recede' } }).appearance.areaFocus).toBe('recede');
    expect(normalizeVaultSettings({ appearance: { areaFocus: 'glow' } }).appearance.areaFocus).toBe('frame');
  });
});
