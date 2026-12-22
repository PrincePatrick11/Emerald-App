import { isImageIcon } from '../../../lib/helpers';
import { iconSrc } from '../../../lib/icons';
import { viewSymbol, isSymbolIconValue } from '../../../lib/viewSymbols';

/**
 * Just the glyph, without selection. Default 20px, the size of a
 * row meta entry; `className` replaces the size where the icon should be
 * larger.
 *
 * The one renderer for every kind of icon value: an image, an emoji or a
 * view's line symbol (`lib/viewSymbols.ts`; `isSymbolIconValue` is
 * the shared test). A `symbol:` value naming no known symbol draws nothing.
 */
export function FaviconGlyph({ value, className = 'w-5 h-5 text-base' }: {
  value?: string | null;
  className?: string;
}) {
  if (!value) return null;
  // A line symbol (views and the rail's groups have them) is drawn in the text colour, like the rail's glyphs.
  const SymbolIcon = viewSymbol(value);
  if (SymbolIcon) return <SymbolIcon className={`${className} flex-shrink-0`} />;
  if (isSymbolIconValue(value)) return null;
  return isImageIcon(value) ? (
    <img src={iconSrc(value)} alt="" className={`${className} object-contain rounded-md border border-edge flex-shrink-0`} />
  ) : (
    <span className={`${className} leading-none flex items-center justify-center flex-shrink-0`}>{value}</span>
  );
}
