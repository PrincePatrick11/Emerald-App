import { PanelRight, Type } from '../emeraldIconSet';
import type { BlockSettingDef } from './blockType';
import { readBlockSettings } from './toolkit';
import type { BlockInstance } from './types';

/**
 * Where a block shows what it holds — two switches any type can offer
 * (`PLACEMENT_SETTINGS`), with no knowledge of any, each on or off by itself:
 * in the text (off at the start) and in its entry's properties (on at the
 * start). A type offers them when its row in the properties says all there
 * is (the moon phase). Not in the text, the block still stands there while
 * editing — a slim line to move, delete and set it — and is left out while
 * reading; not in the properties, it adds no rows there. Both off is allowed:
 * then it shows nowhere.
 *
 * Their icons are those of a field's uses in the builder: the properties
 * panel's, and the text block's for the text.
 */

export const IN_TEXT_SETTING: BlockSettingDef = {
  key: 'inText',
  labelKey: 'blocks.placement.text',
  hintKey: 'blocks.placement.textHint',
  kind: 'toggle',
  icon: Type,
  initial: false,
  groupLabelKey: 'blocks.placement.heading',
};

export const IN_PROPERTIES_SETTING: BlockSettingDef = {
  key: 'inProperties',
  labelKey: 'blocks.placement.properties',
  hintKey: 'blocks.placement.propertiesHint',
  kind: 'toggle',
  icon: PanelRight,
  initial: true,
  groupLabelKey: 'blocks.placement.heading',
};

export const PLACEMENT_SETTINGS = [IN_TEXT_SETTING, IN_PROPERTIES_SETTING] as const;

/** Does the block's type offer the switches at all? */
export function offersPlacement(settings: readonly BlockSettingDef[]): boolean {
  return settings.includes(IN_TEXT_SETTING);
}

/** Where the block shows, by its switches — for a type that offers them. */
export function blockPlacement(block: BlockInstance): { inText: boolean; inProperties: boolean } {
  const values = readBlockSettings(block, PLACEMENT_SETTINGS);
  return { inText: values.inText === true, inProperties: values.inProperties === true };
}
