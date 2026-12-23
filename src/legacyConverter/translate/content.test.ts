import { describe, expect, it } from 'vitest';
import { dueLine } from './content';
import { legacyStrings } from './strings';

describe('the due date of an old task', () => {
  it('becomes a line of its own in the app\'s language', () => {
    const line = (language: string) => dueLine('2026-05-12', legacyStrings(language));
    expect(line('de')).toBe('<p>Fällig: 12. Mai 2026</p>'); // lang-ok
    expect(line('en')).toBe('<p>Due: May 12, 2026</p>');
    expect(line('es')).toBe('<p>Vence: 12 de mayo de 2026</p>'); // lang-ok
    expect(line('fr')).toBe('<p>Échéance : 12 mai 2026</p>'); // lang-ok
  });

  it('is left out where there was none, and kept as it stood where it is no day', () => {
    expect(dueLine('', legacyStrings('en'))).toBe('');
    expect(dueLine('soon <3', legacyStrings('en'))).toBe('<p>Due: soon &lt;3</p>');
  });
});
