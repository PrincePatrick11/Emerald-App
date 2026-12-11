import { describe, expect, it } from 'vitest';
import { VAULT_COLORS, VAULT_SYMBOL_NAMES, isVaultColor, vaultColorValue, vaultLook } from './vaultSymbols';
import { TAB_COLORS } from './tabColors';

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
  it('is the accent, a grey of its own and otherwise tab colours', () => {
    for (const color of VAULT_COLORS) {
      if (color === 'accent' || color === 'grey') continue;
      expect(TAB_COLORS).toContain(color);
      expect(vaultColorValue(color)).toBe(`var(--tab-color-${color})`);
    }
    expect(isVaultColor('grey')).toBe(true);
  });

  it('has twelve signs, the default first', () => {
    expect(VAULT_SYMBOL_NAMES).toHaveLength(12);
    expect(VAULT_SYMBOL_NAMES[0]).toBe('pentagram');
  });
});
