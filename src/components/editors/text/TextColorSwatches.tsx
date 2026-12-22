import { useTranslation } from 'react-i18next';
import { Palette } from '../../../lib/emeraldIconSet';
import ColorSwatches from '../../ui/ColorSwatches';
import { TEXT_COLORS, type TextColor } from '../../../lib/textColors';

/**
 * The text colours to pick from, in the selection menu and under the
 * toolbar's colour button: first the default colour (struck through), then
 * the six names, whose shades the theme sets.
 */
export default function TextColorSwatches({ current, onPick }: {
  current: TextColor | null;
  onPick: (color: TextColor | null) => void;
}) {
  const { t } = useTranslation();
  const options = TEXT_COLORS.map((color) => ({
    value: color, fill: `var(--editor-color-${color})`, label: t(`editor.colors.${color}`),
  }));
  return (
    <div className="px-1">
      <ColorSwatches options={options} current={current} onPick={onPick} noneLabel={t('editor.menu.defaultColor')} />
    </div>
  );
}

/** The colour button's icon, in the colour at the cursor. */
export function TextColorIcon({ color }: { color: TextColor | null }) {
  return <Palette size={14} style={color ? { color: `var(--editor-color-${color})` } : undefined} />;
}
