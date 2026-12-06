import { FaviconGlyph } from '../sidebar/fields/Favicon';
import { viewIcon } from '../../lib/modules';
import { viewSymbol, isSymbolIconValue } from '../../lib/viewSymbols';
import type { View } from '../../types';

/** The text and box classes of an own icon at each size the app draws a view in. */
const OWN_ICON_CLASSES = {
  14: 'w-[14px] h-[14px] text-xs',
  16: 'w-4 h-4 text-sm',
  18: 'w-[18px] h-[18px] text-[16px]',
} as const;

/**
 * The glyph of a view: its own icon (line symbol, emoji or uploaded file),
 * else the built-in's or the default view glyph (`viewIcon`) — also
 * for a symbol this version does not know. One renderer for the rail, the
 * tabs, the plus's tiles, the side area's view switch and
 * the category dialog. A line symbol is drawn at `size`, like a built-in's glyph.
 */
export default function ViewGlyph({ savedView, size }: {
  savedView: Pick<View, 'icon' | 'builtin'>;
  size: keyof typeof OWN_ICON_CLASSES;
}) {
  const SymbolIcon = viewSymbol(savedView.icon);
  if (SymbolIcon) return <SymbolIcon size={size} />;
  if (savedView.icon && !isSymbolIconValue(savedView.icon)) return <FaviconGlyph value={savedView.icon} className={OWN_ICON_CLASSES[size]} />;
  const Icon = viewIcon(savedView);
  return <Icon size={size} />;
}
