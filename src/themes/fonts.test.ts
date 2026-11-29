import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EDITOR_FONT_ID, DEFAULT_UI_FONT_ID,
  fontStack, normalizeEditorFont, normalizeUIFont, parseFontChoice, systemFontChoice, systemFontFamily,
} from './theme';

describe('font choice normalization', () => {
  it('keeps an app font', () => {
    expect(normalizeUIFont('nunito')).toBe('nunito');
    expect(normalizeEditorFont('merriweather')).toBe('merriweather');
  });

  it('keeps an installed font, also one this machine lacks', () => {
    expect(normalizeUIFont('system:Segoe UI')).toBe('system:Segoe UI');
    expect(normalizeEditorFont('system:Some Font Nobody Has')).toBe('system:Some Font Nobody Has');
  });

  it('trims the family name of an installed font', () => {
    expect(parseFontChoice('system:  Georgia ')).toBe('system:Georgia');
  });

  it('falls back to the defaults for anything else', () => {
    for (const raw of [null, undefined, 42, '', 'comic-sans', 'georgia', 'system:', 'system:   ', `system:${'x'.repeat(201)}`, 'system:Bad\nName']) {
      expect(normalizeUIFont(raw)).toBe(DEFAULT_UI_FONT_ID);
      expect(normalizeEditorFont(raw)).toBe(DEFAULT_EDITOR_FONT_ID);
    }
    expect(parseFontChoice('georgia')).toBeNull();
  });

  it('round-trips the family name', () => {
    expect(systemFontFamily(systemFontChoice('Times New Roman'))).toBe('Times New Roman');
    expect(systemFontFamily('lora')).toBeNull();
  });
});

describe('fontStack', () => {
  it('gives an app font its own fallbacks, whatever the place', () => {
    expect(fontStack('lora', 'sans')).toBe('"Lora", "Noto Sans Runic", Georgia, serif');
    expect(fontStack('inter', 'serif')).toBe('"Inter", "Noto Sans Runic", "Segoe UI", system-ui, sans-serif');
  });

  it('gives an installed font the fallbacks of the place it is used in', () => {
    expect(fontStack('system:Garamond', 'serif')).toBe('"Garamond", "Noto Sans Runic", Georgia, serif');
    expect(fontStack('system:Garamond', 'sans')).toBe('"Garamond", "Noto Sans Runic", "Segoe UI", system-ui, sans-serif');
  });

  it('escapes quotes and backslashes in a family name', () => {
    expect(fontStack('system:Odd "Name" \\ Font', 'serif')).toBe('"Odd \\22 Name\\22  \\5c  Font", "Noto Sans Runic", Georgia, serif');
  });

  it('cannot end the <style> element an export writes it into', () => {
    const stack = fontStack('system:x</style><script>alert(1)</script>', 'serif');
    expect(stack).not.toMatch(/[<>]/);
  });
});
