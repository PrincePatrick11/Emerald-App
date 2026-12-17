/**
 * What the altar conversion needs of the altar of old — ported from the
 * history (`git show a32bfa57^:src/lib/altarConstants.ts`, `altarScene.ts`,
 * `altarBackground.ts`), cut to what a v31 altar has: items only (drawn
 * shapes, texts and symbols came after 0.1.x), no saved canvas background,
 * no guides.
 */
import type { CanvasBackground } from '../../components/editors/canvas/background';
import type { ImageProps } from '../../components/editors/canvas/elements/image';
import type { StoredCanvasElement } from '../../lib/blocks/canvas';

export const DEFAULT_ALTAR_RESOLUTION = '1920x1080';
/** The reference width at which a size unit is 5 px. */
const BASE_RESOLUTION_WIDTH = 1920;
const MAX_ALTAR_RESOLUTION_W = 7680;
const MAX_ALTAR_RESOLUTION_H = 4320;

const ALTAR_RATIOS = ['16:9', '4:3', '3:2', '1:1', '2:3', '9:16'] as const;
type AltarRatio = (typeof ALTAR_RATIOS)[number];

/** The 'lg' row of the old resolution map: what a ratio-only resolution stood for. */
const LG_RESOLUTION: Record<AltarRatio, string> = {
  '16:9': '1920x1080', '4:3': '1600x1200', '3:2': '1800x1200', '1:1': '1600x1600', '2:3': '1200x1800', '9:16': '1080x1920',
};

function parseResolution(res: string): { w: number; h: number } {
  if (!/^\d+x\d+$/.test(res)) return { w: 1920, h: 1080 };
  const [w, h] = res.split('x').map(Number);
  return { w: Math.max(1, Math.min(MAX_ALTAR_RESOLUTION_W, w)), h: Math.max(1, Math.min(MAX_ALTAR_RESOLUTION_H, h)) };
}

/** Any stored resolution (`WxH` or a ratio such as `4:3`) in pixels. */
export function resolveResolutionPixels(res: string): { w: number; h: number } {
  if (/^\d+:\d+$/.test(res) && (ALTAR_RATIOS as readonly string[]).includes(res)) return parseResolution(LG_RESOLUTION[res as AltarRatio]);
  return parseResolution(res);
}

/** Pixels per size unit at the reference width `refW`. */
function unitPx(refW: number): number {
  return (5 * refW) / BASE_RESOLUTION_WIDTH;
}

/** Whether an item flickers like a candle: its emoji decides (U+FE0F optional). */
export function isCandleEmoji(emoji: string | null | undefined): boolean {
  return (emoji ?? '').replace(/️/g, '') === '\u{1F56F}';
}

/** A placement of an item, in the old terms: centre in percent, size in units. */
export interface ItemPlacement {
  id: string;
  emoji: string;
  /** The item's picture as a stored name, or `null` (then its emoji shows). */
  file: string | null;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  hidden: boolean;
}

/** A placement as an element of the canvas, in pixels of the altar's resolution (`placementToElement`). */
export function placementToElement(p: ItemPlacement, refW: number, refH: number): Omit<StoredCanvasElement, 'props'> & { props: ImageProps } {
  const unit = unitPx(refW);
  return {
    id: p.id,
    type: 'image',
    x: (p.x / 100) * refW,
    y: (p.y / 100) * refH,
    width: p.width * unit,
    height: p.height * unit,
    rotation: p.rotation,
    opacity: p.opacity,
    locked: p.locked,
    hidden: p.hidden,
    z: p.z,
    ...(p.file ? { ref: p.file } : {}),
    // A candle without a picture flickers, as it always did.
    props: { src: p.file, emoji: p.emoji, glow: !p.file && isCandleEmoji(p.emoji) },
  };
}

const ALTAR_IMAGE_PRESETS: readonly string[] = [
  'sacred_grove_light', 'bamboo_grove_bench', 'light_forest_mist', 'world_tree_roots',
  'mountain_altar_summit', 'mountain_altar_night',
  'dark_grotto_shrine', 'stalactite_cave_mosaic',
  'light_gate_magic', 'magic_arch_violet', 'magic_hall_portal',
  'marble_temple_arch', 'temple_dark_arch', 'temple_stairway', 'stone_hall_sun', 'chapel_red_carpet',
];

/** The older preset names by the colour their gradient started from. */
const LEGACY_GRADIENT_COLORS: Record<string, string> = {
  midnight: '#1e1e3c',
  ember: '#4a2917',
  forest: '#183126',
  moon: '#2b253d',
};

const DEFAULT_BACKGROUND_OVERLAY = 0.2;
/** The darkest colour of the older presets, where their gradients end. */
const NIGHT = '#0a0a0f';

function half(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(v * 0.5).toString(16).padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

/**
 * The altar's background as the canvas shows it, close to what the preset,
 * picture and overlay of old showed (`altarCanvasBackground`). `image` is the
 * background picture's stored name, already resolved, or `null`.
 */
export function altarCanvasBackground(altar: { preset: string; image: string | null; overlay: number | null; overlayColor: string | null }): CanvasBackground {
  const { preset } = altar;
  const gradient = preset.startsWith('gradient:') ? preset.slice('gradient:'.length) : null;
  const base = (gradient && /^#[0-9a-fA-F]{6}$/.test(gradient) ? gradient : null)
    ?? LEGACY_GRADIENT_COLORS[preset]
    ?? LEGACY_GRADIENT_COLORS.midnight;
  const image = altar.image
    ? { src: altar.image, fit: 'cover' as const }
    : ALTAR_IMAGE_PRESETS.includes(preset)
      ? { src: `/backgrounds/${preset}.webp`, fit: 'cover' as const }
      : null;
  const overlay = altar.overlay ?? DEFAULT_BACKGROUND_OVERLAY;
  const light = (altar.overlayColor ?? 'dark') === 'light';
  return {
    fill: { kind: 'radial', colors: [base, half(base), NIGHT], cx: 0.5, cy: 0.25 },
    image,
    // The overlay ran from 60 % of its strength at the top to all of it at the bottom.
    tint: overlay > 0 ? { color: light ? '#ffffff' : NIGHT, opacity: Math.round(overlay * 80) / 100 } : null,
  };
}
