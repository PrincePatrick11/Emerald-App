import { describe, expect, it } from 'vitest';
import { DEFAULT_VAULT_SETTINGS, importableSettings } from './vaultSettings';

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
