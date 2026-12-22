import { FaviconGlyph } from '../sidebar/fields/Favicon';
import { DEFAULT_VIEW_ICON } from '../../lib/modules';
import { viewSymbol, isSymbolIconValue } from '../../lib/viewSymbols';
import { tabColorFill } from '../../lib/tabColors';
import { useDeviceStore, useThemeBase } from '../../store/deviceStore';
import type { View } from '../../types';

/** The text and box classes of an own icon at each size the app draws a view (or a group of the rail) in. */
export const OWN_ICON_CLASSES = {
  14: 'w-[14px] h-[14px] text-xs',
  16: 'w-4 h-4 text-sm',
  18: 'w-[18px] h-[18px] text-[16px]',
  20: 'w-5 h-5 text-base',
  // The icon field of a view's head: an own icon as large as an entry's there.
  24: 'entry-head-glyph',
} as const;

/**
 * What a view's colour (a tab colour id) is drawn in on the theme shown —
 * `undefined` for none or one the settings no longer have.
 */
export function useViewColor(color: string | null | undefined): string | undefined {
  const base = useThemeBase();
  const palette = useDeviceStore((s) => s.settings.tabColors);
  return tabColorFill(color, palette, base) ?? undefined;
}

/**
 * The glyph of a view: its own icon (line symbol, emoji or uploaded file),
 * else the default view glyph — also for a symbol this version does not
 * know. A line symbol and the default glyph take the view's colour. One
 * renderer for the rail, the tabs, the plus's tiles, the side area's view
 * switch, the collection of views and the category dialog.
 */
export default function ViewGlyph({ savedView, size }: {
  savedView: Pick<View, 'icon' | 'color'>;
  size: keyof typeof OWN_ICON_CLASSES;
}) {
  const color = useViewColor(savedView.color);
  const SymbolIcon = viewSymbol(savedView.icon);
  if (SymbolIcon) return <SymbolIcon size={size} style={color ? { color } : undefined} />;
  if (savedView.icon && !isSymbolIconValue(savedView.icon)) return <FaviconGlyph value={savedView.icon} className={OWN_ICON_CLASSES[size]} />;
  return <DEFAULT_VIEW_ICON size={size} style={color ? { color } : undefined} />;
}
