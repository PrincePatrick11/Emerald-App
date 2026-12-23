/**
 * Icon packs: which drawing the interface's symbols take. Two are built in —
 * lucide's own and Emerald's "emerald cut" (`emeraldIcons.ts`) — and a pack can
 * be imported from a small JSON file, as a theme can.
 *
 * A pack names symbols by Emerald's own vocabulary (the keys of
 * `EMERALD_ICONS`) and gives each one path on lucide's 24x24 grid. A file can
 * only ever set validated path data and a stroke width, never markup, so a
 * shared pack cannot load anything or change anything but the drawing. A symbol
 * a pack leaves out is drawn by lucide. Format: Documentation/icon-packs.md.
 */
import { EMERALD_ICONS, EMERALD_ICON_STROKE } from './emeraldIcons';
import { isRecord } from './helpers';

export const ICON_PACK_OPTIONS = [
  { id: 'emerald-cut', label: 'Emerald Cut' },
  { id: 'lucide', label: 'Lucide' },
] as const;

export type BuiltInIconPackId = (typeof ICON_PACK_OPTIONS)[number]['id'];
/** A built-in pack, or an imported one as `custom:<id>`. */
export type IconPackSelection = BuiltInIconPackId | `custom:${string}`;

export const DEFAULT_ICON_PACK_ID: BuiltInIconPackId = 'emerald-cut';

export interface CustomIconPack {
  id: string;
  name: string;
  strokeWidth: number;
  icons: Record<string, string>;
}

/** What the icon components draw from: a path per symbol name; a name not in it is lucide's. */
export interface ActiveIconPack {
  strokeWidth: number;
  icons: Readonly<Record<string, string>>;
}

type IconPackError = 'invalidFile' | 'tooLarge';

const ICON_PACK_FILE_VERSION = 1;
/** Three packs of the largest size still fit `device.json` beside everything else in it. */
export const MAX_CUSTOM_ICON_PACKS = 3;
export const MAX_ICON_PACK_FILE_BYTES = 64 * 1024;
const MAX_NAME_LENGTH = 40;
const MAX_PATH_LENGTH = 2000;
const LUCIDE_STROKE = 2;
const MIN_STROKE = 1;
const MAX_STROKE = 2.5;

/** Path data and nothing else: commands, numbers and their separators, starting with a move. */
const PATH = /^[Mm][MmLlHhVvCcSsQqTtAaZz0-9\s.,+\-eE]*$/;
/** And it has to draw: a move to a point, then something after it. */
const DRAWS = /^[Mm]\s*[-+]?\.?\d[\d.]*[\s,]*[-+]?\.?\d[\d.]*[\s,]*\S/;

/** Every symbol name a pack can draw. */
export const ICON_NAMES: readonly string[] = Object.keys(EMERALD_ICONS);
const KNOWN = new Set(ICON_NAMES);

const LUCIDE_PACK: ActiveIconPack = { strokeWidth: LUCIDE_STROKE, icons: {} };
const EMERALD_CUT_PACK: ActiveIconPack = { strokeWidth: EMERALD_ICON_STROKE, icons: EMERALD_ICONS };

export function customIconPackSelection(id: string): IconPackSelection {
  return `custom:${id}`;
}

function strokeOf(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.min(MAX_STROKE, Math.max(MIN_STROKE, raw))
    : LUCIDE_STROKE;
}

/** The shape shared by a file and a stored pack; unknown names and anything that is not path data are dropped. */
function readPack(raw: unknown, id: string): CustomIconPack | null {
  if (!isRecord(raw) || !isRecord(raw.icons)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name || name.length > MAX_NAME_LENGTH) return null;
  const icons: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw.icons)) {
    if (!KNOWN.has(key) || typeof value !== 'string') continue;
    const d = value.trim();
    if (d.length <= MAX_PATH_LENGTH && PATH.test(d) && DRAWS.test(d)) icons[key] = d;
  }
  // A pack that draws nothing would only be lucide under another name.
  if (Object.keys(icons).length === 0) return null;
  return { id, name, strokeWidth: strokeOf(raw.strokeWidth), icons };
}

/** A pack file as text. The caller assigns the id. */
export function parseIconPackFile(text: string, id: string): { pack: CustomIconPack } | { error: IconPackError } {
  if (new Blob([text]).size > MAX_ICON_PACK_FILE_BYTES) return { error: 'tooLarge' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: 'invalidFile' };
  }
  if (!isRecord(raw) || raw.emeraldIconPack !== ICON_PACK_FILE_VERSION) return { error: 'invalidFile' };
  const pack = readPack(raw, id);
  return pack ? { pack } : { error: 'invalidFile' };
}

/** Stored packs pass the same check as a file. */
export function normalizeCustomIconPacks(raw: unknown): CustomIconPack[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const packs: CustomIconPack[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.id !== 'string' || !/^[\w-]{1,64}$/.test(item.id)) continue;
    if (seen.has(item.id)) continue;
    const pack = readPack(item, item.id);
    if (!pack) continue;
    seen.add(pack.id);
    packs.push(pack);
    if (packs.length === MAX_CUSTOM_ICON_PACKS) break;
  }
  return packs;
}

/** A stored selection, checked against the packs beside it; anything else is the default. */
export function normalizeIconPackChoice(raw: string | null | undefined, packs: readonly CustomIconPack[]): IconPackSelection {
  if (ICON_PACK_OPTIONS.some((option) => option.id === raw)) return raw as BuiltInIconPackId;
  if (raw && packs.some((pack) => customIconPackSelection(pack.id) === raw)) return raw as IconPackSelection;
  return DEFAULT_ICON_PACK_ID;
}

/** What the selection draws; a selection that no longer exists draws the default. */
export function resolveIconPack(selection: IconPackSelection, packs: readonly CustomIconPack[]): ActiveIconPack {
  if (selection === 'lucide') return LUCIDE_PACK;
  const custom = packs.find((pack) => customIconPackSelection(pack.id) === selection);
  return custom ?? EMERALD_CUT_PACK;
}

/** The emerald cut as a pack file: the template to start a pack of one's own from. */
export function iconPackTemplate(name: string): string {
  return `${JSON.stringify({
    emeraldIconPack: ICON_PACK_FILE_VERSION,
    name,
    strokeWidth: EMERALD_ICON_STROKE,
    icons: EMERALD_ICONS,
  }, null, 2)}\n`;
}
