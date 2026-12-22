import { useTranslation } from 'react-i18next';
import { Image, PenTool, Sparkles, Square, Type, type LucideIcon } from '../../lib/emeraldIconSet';
import { CANVAS_PART_KEYS, parseCanvasBlock, withCanvasParts, type CanvasParts } from '../../lib/blocks/canvas';
import SettingsSection, { SettingsSwitchRow } from '../layout/settings/SettingsSection';
import type { BlockSidebarEditProps } from './blockSidebarViews';

const PART_ICONS: Record<keyof CanvasParts, LucideIcon> = {
  images: Image,
  shapes: Square,
  text: Type,
  symbols: Sparkles,
  drawing: PenTool,
};

/**
 * The settings of a canvas block in its settings field: which parts it
 * offers (the "Images" strip, shapes, text, symbols, drawing), a card of
 * switches. Switched off, a part adds nothing new; what is on the canvas
 * stays. In a template they travel with the block.
 */
export default function CanvasSidebarEdit({ block, update }: BlockSidebarEditProps) {
  const { t } = useTranslation();
  const { parts } = parseCanvasBlock(block);
  return (
    <SettingsSection title={t('blocks.canvas.parts')}>
      {CANVAS_PART_KEYS.map((key) => (
        <SettingsSwitchRow
          key={key}
          icon={PART_ICONS[key]}
          label={t(`blocks.canvas.part.${key}`)}
          checked={parts[key]}
          onChange={(checked) => update(withCanvasParts(block, { ...parts, [key]: checked }))}
        />
      ))}
    </SettingsSection>
  );
}
