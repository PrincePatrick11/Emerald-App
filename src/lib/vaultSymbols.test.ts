import { describe, expect, it } from 'vitest';
import { DEFAULT_TAB_COLORS } from './tabColors';
import { VAULT_SYMBOL_NAMES, vaultColorFill, vaultLook, vaultPaletteColor } from './vaultSymbols';

describe('vaultLook', () => {
  it('keeps a known sign and any colour id', () => {
    expect(vaultLook('ankh', 'blue')).toEqual({ symbol: 'ankh', color: 'blue' });
    expect(vaultLook('eye', 'f3a1-custom')).toEqual({ symbol: 'eye', color: 'f3a1-custom' });
  });

  it('reads anything else as pentagram in the accent colour', () => {
    expect(vaultLook(undefined, undefined)).toEqual({ symbol: 'pentagram', color: 'accent' });
    expect(vaultLook('🧪', 42)).toEqual({ symbol: 'pentagram', color: 'accent' });
    expect(vaultLook('toString', '')).toEqual({ symbol: 'pentagram', color: 'accent' });
  });
});

describe('the colour', () => {
  const palette = [{ id: 'blue', color: '#3b82f6' }, { id: 'x1', color: '#ffffff' }];

  it('is the palette entry of its id, a step darker on a light frame', () => {
    expect(vaultColorFill('blue', palette, 'dark')).toBe('#3b82f6');
    expect(vaultColorFill('x1', palette, 'light')).toBe('#cccccc');
  });

  it('is the accent for the default and for an id the palette no longer has', () => {
    expect(vaultColorFill('accent', palette, 'dark')).toBe('var(--accent)');
    expect(vaultColorFill('rose', palette, 'light')).toBe('var(--accent)');
    expect(vaultPaletteColor('rose', palette)).toBeUndefined();
  });

  it('finds the former fixed names among the built-in palette, but the grey', () => {
    for (const name of ['violet', 'amber', 'rose', 'blue']) expect(vaultPaletteColor(name, DEFAULT_TAB_COLORS)).toBeDefined();
    expect(vaultPaletteColor('grey', DEFAULT_TAB_COLORS)).toBeUndefined();
  });
});

describe('the signs', () => {
  it('are twelve, the default first', () => {
    expect(VAULT_SYMBOL_NAMES).toHaveLength(12);
    expect(VAULT_SYMBOL_NAMES[0]).toBe('pentagram');
  });
});
