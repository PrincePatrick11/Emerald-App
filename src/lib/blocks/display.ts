import { AlignCenter, AlignLeft, AlignRight, BookOpen, Scaling } from '../emeraldIconSet';
import {
  DISPLAY_KEY_PREFIX,
  type BlockAlign, type BlockDisplayCaps, type BlockSettingDef, type BlockSettingOption, type BlockSize, type BlockTypeDef,
} from './blockType';
import { resolveBlockType } from './blockTypes';
import { readBlockSettings } from './toolkit';
import type { BlockInstance } from './types';

/**
 * Interface 16 — how a block is shown: alignment, size and read view, offered
 * by its type (`BlockTypeDef.display`) and the same for every type that offers
 * them. Nothing here knows a type.
 *
 * The choices are stored with the block's settings (`data-block-settings`),
 * under keys of their own (`display.*`) that no type's settings may use; a
 * value equal to the type's start value is not stored, so a block left alone
 * carries nothing, and a value stored for something the type does not offer
 * (or no longer offers) is the type's start value. They are described as
 * choices (`BlockSettingDef`), so the block's settings field draws them with
 * the same parts as the type's own settings, and a change goes the same way —
 * into the live block, rolled back by Cancel.
 *
 * Not to be confused with `DisplayRules` (a fields block's "hide empty in
 * read mode" and "read only", stored in its config): those say what a block
 * shows, these how and where it is shown.
 */

export { DISPLAY_KEY_PREFIX };

export const DISPLAY_KEYS = {
  align: `${DISPLAY_KEY_PREFIX}align`,
  size: `${DISPLAY_KEY_PREFIX}size`,
  view: `${DISPLAY_KEY_PREFIX}view`,
} as const;

export const BLOCK_SIZES: readonly BlockSize[] = ['small', 'medium', 'large', 'wide'];

const ALIGN_OPTIONS: readonly BlockSettingOption[] = [
  { value: 'left', labelKey: 'blocks.display.alignLeft', icon: AlignLeft },
  { value: 'center', labelKey: 'blocks.display.alignCenter', icon: AlignCenter },
  { value: 'right', labelKey: 'blocks.display.alignRight', icon: AlignRight },
];

const SIZE_LABEL_KEYS: Record<BlockSize, string> = {
  small: 'blocks.display.sizeSmall',
  medium: 'blocks.display.sizeMedium',
  large: 'blocks.display.sizeLarge',
  wide: 'blocks.display.sizeWide',
};

/** How a block is shown: only what its type offers is set. */
export interface BlockDisplay {
  align?: BlockAlign;
  size?: BlockSize;
  view?: string;
}

/**
 * The display choices a type offers, as settings, in the order
 * alignment, size, read view. A size list or a view list with fewer than two
 * entries offers nothing to choose and is left out.
 */
export function displaySettingDefs(caps: BlockDisplayCaps | undefined): BlockSettingDef[] {
  if (!caps) return [];
  const defs: BlockSettingDef[] = [];
  if (caps.align) {
    defs.push({ key: DISPLAY_KEYS.align, labelKey: 'blocks.display.align', kind: 'select', icon: AlignCenter, options: ALIGN_OPTIONS, initial: caps.align.initial });
  }
  if (caps.size) {
    const sizes = caps.size.options ?? BLOCK_SIZES;
    if (sizes.length > 1) {
      defs.push({
        key: DISPLAY_KEYS.size, labelKey: 'blocks.display.size', kind: 'select', icon: Scaling,
        options: sizes.map((size) => ({ value: size, labelKey: SIZE_LABEL_KEYS[size] })),
        initial: caps.size.initial,
      });
    }
  }
  if (caps.views && caps.views.options.length > 1) {
    defs.push({
      key: DISPLAY_KEYS.view, labelKey: 'blocks.display.view', kind: 'select', icon: BookOpen,
      options: caps.views.options.map((view) => ({ value: view.id, labelKey: view.labelKey, icon: view.icon })),
      initial: caps.views.initial,
    });
  }
  return defs;
}

/** Whether the block's chosen read view takes the column's width (`BlockReadView.fullWidth`), so alignment and size do not act in it. */
function inFullWidthView(caps: BlockDisplayCaps | undefined, view: unknown): boolean {
  return caps?.views?.options.find((option) => option.id === view)?.fullWidth === true;
}

/**
 * The display choices of a block's type as settings, for its settings field;
 * none for an unreadable block or a type that offers none. While the chosen
 * read view takes the column's width, alignment and size are left out: they
 * act only in the other views.
 */
export function blockDisplaySettingsOf(block: BlockInstance, meta: BlockTypeDef | undefined = resolveBlockType(block)): BlockSettingDef[] {
  const defs = displaySettingDefs(meta?.display);
  const view = readBlockSettings(block, defs)[DISPLAY_KEYS.view];
  return inFullWidthView(meta?.display, view) ? defs.filter((def) => def.key === DISPLAY_KEYS.view) : defs;
}

/**
 * How the block is shown, each choice its stored value if it fits what the
 * type offers, else the type's start value. In a read view that takes the
 * column's width no alignment, and the size "wide" (where the type offers
 * sizes), so the shell still starts below floating figures like any figure.
 */
export function blockDisplayOf(block: BlockInstance, meta: BlockTypeDef | undefined = resolveBlockType(block)): BlockDisplay {
  const defs = displaySettingDefs(meta?.display);
  if (defs.length === 0) return {};
  const values = readBlockSettings(block, defs);
  const out: BlockDisplay = {};
  const align = values[DISPLAY_KEYS.align];
  const size = values[DISPLAY_KEYS.size];
  const view = values[DISPLAY_KEYS.view];
  const fullWidth = inFullWidthView(meta?.display, view);
  if (!fullWidth && typeof align === 'string') out.align = align as BlockAlign;
  if (typeof size === 'string') out.size = fullWidth ? 'wide' : size as BlockSize;
  if (typeof view === 'string') out.view = view;
  return out;
}
