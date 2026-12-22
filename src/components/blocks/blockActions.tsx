import type { TFunction } from 'i18next';
import { Copy, Trash2 } from '../../lib/emeraldIconSet';
import type { ContextMenuAction } from '../ui/ContextMenu';
import { blockActionsOf, isOutOfText, type BlockTypeDef } from '../../lib/blocks/blockTypes';
import { isBlockHidden } from '../../lib/blocks/blockAttrs';
import { blockPlacement } from '../../lib/blocks/placement';
import type { BlockInstance } from '../../lib/blocks/types';
import type { BlockDefinition } from '../../lib/blocks/definitions';
import { definitionLabel } from '../../lib/blocks/blockAttrs';
import { BLOCK_PRESETS, definitionPresetId } from '../../lib/blocks/presets';
import BlockGlyph from './BlockGlyph';
import type { BlockSettingsActionRow } from './BlockSettingsField';

/**
 * Menu entries shared by the stack (frame menu, insertion line, settings
 * field). Each menu adds its own entries before them.
 */

/**
 * "Add block": one entry per preset (text, each field kind),
 * followed by the custom blocks from the blocks view.
 */
export function addBlockActions(
  t: TFunction,
  onPick: (presetId: string) => void,
  definitions: readonly BlockDefinition[] = [],
): ContextMenuAction[] {
  return [
    ...BLOCK_PRESETS.map((preset) => {
      const Icon = preset.icon;
      return { label: t(preset.labelKey), icon: <Icon size={12} />, onClick: () => onPick(preset.id) };
    }),
    ...definitions.map((def) => ({
      label: definitionLabel(t, def),
      icon: <BlockGlyph icon={def.icon} />,
      onClick: () => onPick(definitionPresetId(def.id)),
    })),
  ];
}

/**
 * What the block's type brings to its menu while editing: its actions
 * (`BlockTypeDef.actions`, carried out by the mounted view through `run`).
 * Its settings are not here but in its settings field (`BlockSettingsField`),
 * where the same actions stand as rows (`typeBlockRows`).
 */
export function typeBlockActions(t: TFunction, block: BlockInstance, run: (actionId: string) => void): ContextMenuAction[] {
  const actions: ContextMenuAction[] = blockActionsOf(block, { reading: false }).map((action) => {
    const Icon = action.icon;
    return { label: t(action.labelKey), icon: <Icon size={12} />, onClick: () => run(action.id) };
  });
  // A section of its own: the menu's own entries come before, Duplicate and Remove after (`commonBlockActions`).
  if (actions.length) actions[0] = { ...actions[0], separator: true };
  return actions;
}

/**
 * The block type's actions as rows of its settings field
 * (`BlockSettingsField`): name (`nameKey`), icon, and the button's word —
 * what is set now or the deed (`buttonKey`) —, carried out like the menu's.
 */
export function typeBlockRows(t: TFunction, block: BlockInstance, run: (actionId: string) => void): BlockSettingsActionRow[] {
  return blockActionsOf(block, { reading: false }).map((action) => ({
    id: action.id,
    icon: action.icon,
    name: t(action.nameKey ?? action.labelKey),
    button: t(action.buttonKey?.(block) ?? action.labelKey),
    onClick: () => run(action.id),
  }));
}

/**
 * Duplicate and remove. An unknown block (`meta` is missing: foreign type
 * or too new a data format) can only be removed; a copy of its
 * data would be worthless without the type that understands it.
 */
export function commonBlockActions(
  t: TFunction,
  meta: BlockTypeDef | undefined,
  { duplicate, remove }: { duplicate: () => void; remove: () => void },
): ContextMenuAction[] {
  return [
    ...(meta ? [{ label: t('contextMenu.duplicate'), icon: <Copy size={12} />, onClick: duplicate, separator: true }] : []),
    { label: t('blocks.remove'), icon: <Trash2 size={12} />, onClick: remove, danger: true, separator: !meta },
  ];
}

/**
 * Why a block does not stand in the text ("hidden", "only in the
 * properties", "shown nowhere"), or `null` when it does: the slim line while
 * editing and the block's row in the properties say the same.
 */
export function blockAsideReason(t: TFunction, block: BlockInstance): string | null {
  if (isBlockHidden(block)) return t('blocks.slim.hidden');
  if (isOutOfText(block)) return t(blockPlacement(block).inProperties ? 'blocks.slim.onlyProperties' : 'blocks.slim.nowhere');
  return null;
}
