import i18n from '../i18n';
import { asRecord } from './helpers';
import { isMacOS } from './platform';

/**
 * The app-wide keyboard shortcuts: every command one can bind, its default,
 * and how a key combination is written down, read from a key press and shown.
 *
 * A combination is stored as a string of its parts joined by `+`, modifiers
 * first in a fixed order (`Ctrl`, `Mod`, `Alt`, `Shift`), then the key:
 * `Mod+Shift+E`, `Ctrl+Tab`, `Alt+ArrowLeft`. `Mod` is ⌘ on macOS and Ctrl
 * elsewhere; `Ctrl` is the real Control key, which only macOS tells apart
 * from `Mod` — elsewhere Ctrl is read as `Mod`.
 */

export const SHORTCUT_GROUPS = ['general', 'entries', 'tabs'] as const;
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number];

export const SHORTCUT_COMMANDS = [
  { id: 'search', group: 'general', mac: 'Mod+K', other: 'Mod+K' },
  { id: 'settings', group: 'general', mac: 'Mod+,', other: 'Mod+,' },
  { id: 'exportMenu', group: 'general', mac: 'Mod+Shift+E', other: 'Mod+Shift+E' },
  { id: 'toggleEntryList', group: 'general', mac: 'Mod+B', other: 'Mod+B' },
  { id: 'newEntry', group: 'entries', mac: 'Mod+N', other: 'Mod+N' },
  { id: 'edit', group: 'entries', mac: 'Mod+E', other: 'Mod+E' },
  { id: 'done', group: 'entries', mac: 'Mod+S', other: 'Mod+S' },
  { id: 'cancelEdit', group: 'entries', mac: null, other: null },
  // Opens the find bar of the open entry's text, reading or editing (`lib/entryFind.ts`).
  { id: 'findInEntry', group: 'entries', mac: 'Mod+F', other: 'Mod+F' },
  { id: 'newTab', group: 'tabs', mac: 'Mod+T', other: 'Mod+T' },
  { id: 'closeTab', group: 'tabs', mac: 'Mod+W', other: 'Mod+W' },
  // Ctrl on macOS too: ⌘Tab belongs to the system.
  { id: 'nextTab', group: 'tabs', mac: 'Ctrl+Tab', other: 'Mod+Tab' },
  { id: 'previousTab', group: 'tabs', mac: 'Ctrl+Shift+Tab', other: 'Mod+Shift+Tab' },
  // ⌘[ / ⌘] on macOS: the browsers' keys there, and what mouse drivers send for the thumb buttons.
  { id: 'back', group: 'tabs', mac: 'Mod+[', other: 'Alt+ArrowLeft' },
  { id: 'forward', group: 'tabs', mac: 'Mod+]', other: 'Alt+ArrowRight' },
] as const satisfies readonly { id: string; group: ShortcutGroup; mac: string | null; other: string | null }[];

export type ShortcutId = (typeof SHORTCUT_COMMANDS)[number]['id'];

/** What the user changed: per command its own combination, or `null` for none. Commands not listed keep their default. */
export type ShortcutOverrides = Partial<Record<ShortcutId, string | null>>;

const COMMAND_IDS = new Set<string>(SHORTCUT_COMMANDS.map((c) => c.id));

/** The command's default on this system; `null` for none. */
export function defaultShortcut(id: ShortcutId, mac = isMacOS): string | null {
  const command = SHORTCUT_COMMANDS.find((c) => c.id === id)!;
  return mac ? command.mac : command.other;
}

/** The command's combination now: the user's, else the default. */
export function shortcutOf(overrides: ShortcutOverrides, id: ShortcutId, mac = isMacOS): string | null {
  return id in overrides ? overrides[id] ?? null : defaultShortcut(id, mac);
}

// ── Reading a key press ───────────────────────────────────────────────────────

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'OS', 'CapsLock', 'Fn']);
const FUNCTION_KEY = /^F([1-9]|1[0-2])$/;
const LETTER_CODE = /^Key([A-Z])$/;
/** Keys a mouse driver sends by their place on a US keyboard, whatever the layout (⌘[ / ⌘] for the thumb buttons). */
const PHYSICAL_SIGNS: Record<string, string> = { BracketLeft: '[', BracketRight: ']' };

/** The parts in their fixed order, joined. */
function join(ctrl: boolean, mod: boolean, alt: boolean, shift: boolean, key: string): string {
  return [ctrl && 'Ctrl', mod && 'Mod', alt && 'Alt', shift && 'Shift', key].filter(Boolean).join('+');
}

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/**
 * The key's name in a combination: a letter as the layout writes it (Strg+Z
 * on a German keyboard is the key labelled Z, Strg+, on a French one the
 * comma), from its position where the layout writes no Latin letter there
 * (Russian), where ⌥/AltGr made a sign of it (⌥E on macOS) or where it is a
 * dead key; a digit by its position, since Shift turns it into a sign; every
 * other key as the browser names it. `altMadeIt`: on macOS a sign that needs
 * ⌥ on this layout (German: ⌥5 for `[`) — then ⌥ is part of typing the sign,
 * not of the combination.
 */
function keyName(e: KeyPress, mac: boolean): { key: string; altMadeIt: boolean } | null {
  if (MODIFIER_KEYS.has(e.key) || e.key === 'Unidentified') return null;
  const letter = LETTER_CODE.exec(e.code)?.[1];
  if (e.key === 'Dead') {
    const key = letter ?? PHYSICAL_SIGNS[e.code];
    return key ? { key, altMadeIt: false } : null;
  }
  if (mac && e.altKey && e.key.length === 1 && !/[\p{L}\d\s]/u.test(e.key) && !letter) {
    return { key: e.key, altMadeIt: true };
  }
  if (/^Digit\d$/.test(e.code)) return { key: e.code.slice(5), altMadeIt: false };
  if (/^[a-z]$/i.test(e.key)) return { key: e.key.toUpperCase(), altMadeIt: false };
  if (letter && (e.altKey || e.key.length !== 1 || /\p{L}/u.test(e.key) && !/^[\p{Script=Latin}]$/u.test(e.key))) {
    return { key: letter, altMadeIt: false };
  }
  if (e.key.length === 1 && /\p{L}/u.test(e.key)) return { key: e.key.toUpperCase(), altMadeIt: false };
  if (e.key === ' ') return { key: 'Space', altMadeIt: false };
  return { key: e.key, altMadeIt: false };
}

/**
 * The combination a key press stands for; `null` for a modifier alone, or on
 * Windows and Linux with the Windows key held (which belongs to the system).
 */
export function chordOfEvent(e: KeyPress, mac = isMacOS): string | null {
  const name = keyName(e, mac);
  if (!name) return null;
  if (!mac && e.metaKey) return null;
  return join(mac && e.ctrlKey, mac ? e.metaKey : e.ctrlKey, e.altKey && !name.altMadeIt, e.shiftKey, name.key);
}

/**
 * Every combination a key press may be meant as, the most likely first: as
 * read, and on macOS also by the key's place on a US keyboard — what mouse
 * drivers send for the thumb buttons, whatever the layout, a dead key there too.
 */
export function chordsOfEvent(e: KeyPress, mac = isMacOS): string[] {
  const chords: string[] = [];
  const read = chordOfEvent(e, mac);
  if (read) chords.push(read);
  const physical = mac ? PHYSICAL_SIGNS[e.code] : undefined;
  if (physical) chords.push(join(e.ctrlKey, e.metaKey, false, e.shiftKey, physical));
  return [...new Set(chords)];
}

/** Whether a key press belongs to a text field or the editor rather than to the app. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
}

/**
 * Whether the press may type a character in a text field: AltGr on Windows
 * and Linux (which arrives as Ctrl+Alt: AltGr+Q is @ on a German keyboard),
 * ⌥ without ⌘ or ⌃ on macOS (⌥L is @ there). In a text field such a press
 * stays the field's, whatever it is bound to.
 */
export function mayTypeCharacter(e: KeyPress & Pick<KeyboardEvent, 'getModifierState'>, mac = isMacOS): boolean {
  if (mac) return e.altKey && !e.metaKey && !e.ctrlKey;
  return e.getModifierState?.('AltGraph') || (e.ctrlKey && e.altKey && e.key.length === 1);
}

// ── Which combinations may be bound ──────────────────────────────────────────

/** A combination split into its modifiers and its key — `Mod++` is the plus key. */
function parseChord(chord: string): { modifiers: string[]; key: string } {
  if (chord.endsWith('++')) return { modifiers: chord.slice(0, -2).split('+').filter(Boolean), key: '+' };
  const parts = chord.split('+');
  return { modifiers: parts.slice(0, -1), key: parts[parts.length - 1] };
}

/** How many views of the rail Strg+1 … open: fixed, not to be bound. */
export const RAIL_VIEW_COUNT = 9;

/** The combination for the `n`-th view of the rail. */
export const railViewChord = (n: number) => `Mod+${n}`;

/** Which view of the rail a combination opens (1-based), or `null`. */
export function railViewIndex(chord: string): number | null {
  const n = /^Mod\+([1-9])$/.exec(chord)?.[1];
  return n && Number(n) <= RAIL_VIEW_COUNT ? Number(n) : null;
}

export type ChordProblem = 'needsModifier' | 'reserved' | 'fixed';

/**
 * Why a combination cannot be bound, or `null` if it can: it needs one of
 * `bindingModifierNames` (only F1–F12 go without), and the editing keys every text field
 * shares, the system's own and the fixed ones stay theirs.
 */
export function chordProblem(chord: string, mac = isMacOS): ChordProblem | null {
  const { modifiers, key } = parseChord(chord);
  if (!modifiers.some((m) => m === 'Mod' || m === 'Ctrl' || m === 'Alt') && !FUNCTION_KEY.test(key)) return 'needsModifier';
  if (reservedChords(mac).has(chord)) return 'reserved';
  if (railViewIndex(chord) !== null) return 'fixed';
  return null;
}

function reservedChords(mac: boolean): Set<string> {
  const editing = ['A', 'C', 'V', 'X', 'Z', 'Y'].map((k) => `Mod+${k}`);
  editing.push('Mod+Shift+Z');
  // macOS: what its menu takes before the page — Quit, Hide, Hide others.
  return new Set(mac ? [...editing, 'Mod+Q', 'Mod+H', 'Mod+Alt+H'] : [...editing, 'Alt+F4']);
}

/** The stored choice, cleaned: known commands only, each a combination that may be bound or `null`. */
export function normalizeShortcuts(raw: unknown): ShortcutOverrides {
  const out: ShortcutOverrides = {};
  for (const [id, value] of Object.entries(asRecord(raw))) {
    if (!COMMAND_IDS.has(id)) continue;
    if (value === null) out[id as ShortcutId] = null;
    else if (typeof value === 'string' && isWellFormed(value) && !chordProblem(value)) out[id as ShortcutId] = value;
  }
  return out;
}

const MODIFIER_ORDER = ['Ctrl', 'Mod', 'Alt', 'Shift'];

function isWellFormed(chord: string): boolean {
  const { modifiers, key } = parseChord(chord);
  if (!key) return false;
  let last = -1;
  for (const m of modifiers) {
    const at = MODIFIER_ORDER.indexOf(m);
    if (at <= last) return false;
    last = at;
  }
  return true;
}

/** The combinations bound now, each with its command — only those bound once: a combination on two commands works for neither. */
export function activeShortcuts(overrides: ShortcutOverrides, mac = isMacOS): Map<string, ShortcutId> {
  const seen = new Map<string, ShortcutId[]>();
  for (const { id } of SHORTCUT_COMMANDS) {
    const chord = shortcutOf(overrides, id, mac);
    if (chord) seen.set(chord, [...(seen.get(chord) ?? []), id]);
  }
  const active = new Map<string, ShortcutId>();
  for (const [chord, ids] of seen) if (ids.length === 1) active.set(chord, ids[0]);
  return active;
}

/** The other command on the same combination, if one is. */
export function conflictOf(overrides: ShortcutOverrides, id: ShortcutId, mac = isMacOS): ShortcutId | undefined {
  const chord = shortcutOf(overrides, id, mac);
  if (!chord) return undefined;
  return SHORTCUT_COMMANDS.find((c) => c.id !== id && shortcutOf(overrides, c.id, mac) === chord)?.id;
}

/** The choice with command `id` set to `chord` (`null`: none) — a default drops out of it again. */
export function withShortcut(overrides: ShortcutOverrides, id: ShortcutId, chord: string | null, mac = isMacOS): ShortcutOverrides {
  const { [id]: _was, ...rest } = overrides;
  return chord === defaultShortcut(id, mac) ? rest : { ...rest, [id]: chord };
}

// ── Showing ───────────────────────────────────────────────────────────────────

const KEY_SYMBOLS: Record<string, string> = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Enter: '↵', Escape: 'Esc',
};
const MAC_KEY_SYMBOLS: Record<string, string> = { Tab: '⇥', Backspace: '⌫', Delete: '⌦' };
/** Keys the keyboard labels with a word, in the app's language. */
const NAMED_KEYS: Record<string, string> = {
  Space: 'shortcuts.keyNames.space', Backspace: 'shortcuts.keyNames.backspace', Delete: 'canvas.keyNames.delete',
  Home: 'shortcuts.keyNames.home', End: 'shortcuts.keyNames.end', PageUp: 'shortcuts.keyNames.pageUp',
  PageDown: 'shortcuts.keyNames.pageDown', Insert: 'shortcuts.keyNames.insert',
};

const modifierName = (key: 'ctrl' | 'shift' | 'alt') => i18n.t(`canvas.keyNames.${key}`);

function keyLabel(key: string, mac: boolean): string {
  if (KEY_SYMBOLS[key]) return KEY_SYMBOLS[key];
  if (mac && MAC_KEY_SYMBOLS[key]) return MAC_KEY_SYMBOLS[key];
  if (NAMED_KEYS[key]) return i18n.t(NAMED_KEYS[key]);
  return key.length === 1 ? key.toUpperCase() : key;
}

/**
 * A combination as the keyboard names it: `⇧⌘E` on macOS, `Strg+Umschalt+E`
 * elsewhere, the modifiers and named keys in the app's language — as the canvas does.
 */
export function formatShortcut(chord: string, mac = isMacOS): string {
  const { modifiers, key } = parseChord(chord);
  const has = (m: string) => modifiers.includes(m);
  const shown = keyLabel(key, mac);
  if (mac) {
    return `${has('Ctrl') ? '⌃' : ''}${has('Alt') ? '⌥' : ''}${has('Shift') ? '⇧' : ''}${has('Mod') ? '⌘' : ''}${shown}`;
  }
  return [
    (has('Mod') || has('Ctrl')) && modifierName('ctrl'),
    has('Alt') && modifierName('alt'),
    has('Shift') && modifierName('shift'),
    shown,
  ].filter(Boolean).join('+');
}

/** The keys a combination needs one of (`chordProblem`'s "needsModifier"), as this keyboard names them. */
export function bindingModifierNames(mac = isMacOS): string[] {
  return mac ? ['⌘', '⌃', '⌥'] : [modifierName('ctrl'), modifierName('alt')];
}
