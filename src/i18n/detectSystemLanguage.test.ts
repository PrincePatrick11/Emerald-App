import { describe, expect, it } from 'vitest';
import { detectSystemLanguage } from './index';

describe('detectSystemLanguage', () => {
  it('takes the language part of a supported tag', () => {
    expect(detectSystemLanguage(['de-AT'])).toBe('de');
    expect(detectSystemLanguage(['fr_CA'])).toBe('fr');
    expect(detectSystemLanguage(['ES'])).toBe('es');
  });
  it('takes the first supported entry of the list', () => {
    expect(detectSystemLanguage(['it-IT', 'fr-FR', 'de-DE'])).toBe('fr');
  });
  it('falls back to English', () => {
    expect(detectSystemLanguage(['it-IT'])).toBe('en');
    expect(detectSystemLanguage([])).toBe('en');
  });
});
