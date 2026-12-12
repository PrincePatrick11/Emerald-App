import { describe, expect, it } from 'vitest';
import { VAULT_COLORS, VAULT_COLOR_SHADES, VAULT_SYMBOL_NAMES, isVaultColor, vaultColorValue, vaultLook } from './vaultSymbols';

describe('vaultLook', () => {
  it('keeps a known sign and colour', () => {
    expect(vaultLook('ankh', 'blue')).toEqual({ symbol: 'ankh', color: 'blue' });
  });

  it('reads anything else as pentagram in the accent colour', () => {
    expect(vaultLook(undefined, undefined)).toEqual({ symbol: 'pentagram', color: 'accent' });
    expect(vaultLook('🧪', 42)).toEqual({ symbol: 'pentagram', color: 'accent' });
    expect(vaultLook('toString', 'green')).toEqual({ symbol: 'pentagram', color: 'accent' });
  });
});

describe('the palette', () => {
  it('is the accent and fixed colours of its own, not the tab colours', () => {
    expect(vaultColorValue('accent')).toBe('var(--accent)');
    for (const color of VAULT_COLORS) {
      if (color === 'accent') continue;
      expect(vaultColorValue(color)).toBe(`var(--vault-color-${color})`);
      if (color !== 'grey') expect(VAULT_COLOR_SHADES.dark[color]).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(isVaultColor('grey')).toBe(true);
  });

  it('has twelve signs, the default first', () => {
    expect(VAULT_SYMBOL_NAMES).toHaveLength(12);
    expect(VAULT_SYMBOL_NAMES[0]).toBe('pentagram');
  });
});
