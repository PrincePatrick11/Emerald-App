import { describe, expect, it } from 'vitest';
import {
  activeShortcuts, chordOfEvent, chordProblem, chordsOfEvent, conflictOf, formatShortcut, mayTypeCharacter,
  normalizeShortcuts, railViewIndex, shortcutOf, withShortcut,
} from './shortcuts';

const press = (key: string, code: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods,
});

describe('chordOfEvent', () => {
  it('reads Ctrl as Mod off macOS and ⌘ as Mod on it', () => {
    expect(chordOfEvent(press('k', 'KeyK', { ctrlKey: true }), false)).toBe('Mod+K');
    expect(chordOfEvent(press('k', 'KeyK', { metaKey: true }), true)).toBe('Mod+K');
    expect(chordOfEvent(press('Tab', 'Tab', { ctrlKey: true }), true)).toBe('Ctrl+Tab');
  });

  it('takes a letter as the layout writes it, a digit by its place', () => {
    // German layout: the key in the Y place is Z.
    expect(chordOfEvent(press('z', 'KeyY', { ctrlKey: true }), false)).toBe('Mod+Z');
    expect(chordOfEvent(press('!', 'Digit1', { ctrlKey: true, shiftKey: true }), false)).toBe('Mod+Shift+1');
    expect(chordOfEvent(press('E', 'KeyE', { ctrlKey: true, shiftKey: true }), false)).toBe('Mod+Shift+E');
  });

  it('drops ⌥ on macOS where it only types the sign, keeps it on a letter', () => {
    expect(chordOfEvent(press('[', 'Digit5', { metaKey: true, altKey: true }), true)).toBe('Mod+[');
    expect(chordOfEvent(press('€', 'KeyE', { metaKey: true, altKey: true }), true)).toBe('Mod+Alt+E');
  });

  it('reads nothing for a modifier alone or the Windows key', () => {
    expect(chordOfEvent(press('Control', 'ControlLeft', { ctrlKey: true }), false)).toBeNull();
    expect(chordOfEvent(press('e', 'KeyE', { metaKey: true }), false)).toBeNull();
  });

  it('keeps a sign where the layout puts it (French comma on the M key)', () => {
    expect(chordOfEvent(press(',', 'KeyM', { ctrlKey: true }), false)).toBe('Mod+,');
    expect(chordOfEvent(press(',', 'KeyM', { metaKey: true }), true)).toBe('Mod+,');
  });

  it('takes a letter by its place where the layout writes no Latin one', () => {
    expect(chordOfEvent(press('л', 'KeyK', { ctrlKey: true }), false)).toBe('Mod+K');
    expect(chordOfEvent(press('ü', 'BracketLeft', { ctrlKey: true }), false)).toBe('Mod+Ü');
  });

  it('reads a dead key by its place', () => {
    expect(chordOfEvent(press('Dead', 'KeyE', { metaKey: true, altKey: true }), true)).toBe('Mod+Alt+E');
    expect(chordsOfEvent(press('Dead', 'BracketLeft', { metaKey: true }), true)).toContain('Mod+[');
  });

  it('also offers the US place of a bracket on macOS', () => {
    expect(chordsOfEvent(press('ü', 'BracketLeft', { metaKey: true }), true)).toEqual(['Mod+Ü', 'Mod+[']);
  });
});

describe('chordProblem', () => {
  it('needs Ctrl, Alt or ⌘ — F1 to F12 go without', () => {
    expect(chordProblem('E', false)).toBe('needsModifier');
    expect(chordProblem('Shift+E', false)).toBe('needsModifier');
    expect(chordProblem('F5', false)).toBeNull();
    expect(chordProblem('Alt+ArrowLeft', false)).toBeNull();
  });

  it('keeps the editing keys, the system and the rail views', () => {
    expect(chordProblem('Mod+C', false)).toBe('reserved');
    expect(chordProblem('Mod+Shift+Z', false)).toBe('reserved');
    expect(chordProblem('Alt+F4', false)).toBe('reserved');
    expect(chordProblem('Mod+Q', true)).toBe('reserved');
    expect(chordProblem('Mod+3', false)).toBe('fixed');
    expect(chordProblem('Mod+Shift+3', false)).toBeNull();
    expect(chordProblem('Mod+M', true)).toBeNull();
    // Find in entry is a command of its own now.
    expect(chordProblem('Mod+F', false)).toBeNull();
    expect(railViewIndex('Mod+9')).toBe(9);
    expect(railViewIndex('Mod+Shift+1')).toBeNull();
  });

  it('knows a press that may type a character', () => {
    const altGr = { ...press('€', 'KeyE', { ctrlKey: true, altKey: true }), getModifierState: (k: string) => k === 'AltGraph' };
    expect(mayTypeCharacter(altGr, false)).toBe(true);
    const ctrlK = { ...press('k', 'KeyK', { ctrlKey: true }), getModifierState: () => false };
    expect(mayTypeCharacter(ctrlK, false)).toBe(false);
    const optL = { ...press('@', 'KeyL', { altKey: true }), getModifierState: () => false };
    expect(mayTypeCharacter(optL, true)).toBe(true);
  });

  it('shows the plus key and named keys', () => {
    expect(formatShortcut('Mod++', true)).toBe('⌘+');
    expect(formatShortcut('Mod+Shift+E', true)).toBe('⇧⌘E');
  });
});

describe('overrides', () => {
  it('drops unknown commands and keys that cannot be bound', () => {
    expect(normalizeShortcuts({ search: 'Mod+J', nope: 'Mod+L', edit: 'E', done: null, newTab: 'Shift+Mod+T' }))
      .toEqual({ search: 'Mod+J', done: null });
  });

  it('a default set again leaves the choice', () => {
    const changed = withShortcut({}, 'search', 'Mod+J', false);
    expect(changed).toEqual({ search: 'Mod+J' });
    expect(withShortcut(changed, 'search', 'Mod+K', false)).toEqual({});
    expect(shortcutOf(withShortcut({}, 'search', null, false), 'search', false)).toBeNull();
  });

  it('a key on two commands works for neither', () => {
    const both = { settings: 'Mod+K' };
    expect(conflictOf(both, 'search', false)).toBe('settings');
    const active = activeShortcuts(both, false);
    expect(active.has('Mod+K')).toBe(false);
    expect(active.get('Mod+T')).toBe('newTab');
  });

  it('uses the platform defaults', () => {
    expect(shortcutOf({}, 'back', false)).toBe('Alt+ArrowLeft');
    expect(shortcutOf({}, 'back', true)).toBe('Mod+[');
    expect(shortcutOf({}, 'nextTab', true)).toBe('Ctrl+Tab');
  });
});
