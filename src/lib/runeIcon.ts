import { createLucideIcon } from 'lucide-react';
import { emeraldIcon } from './emeraldIconSet';

/** Lucide has no rune: Fehu (ᚠ), the first of the futhark, drawn to its grid and stroke where the icon pack has none of its own. */
const LucideStyleRune = createLucideIcon('Rune', [
  ['path', { d: 'M8 3v18', key: 'stem' }],
  ['path', { d: 'M8 9l8-5', key: 'upper' }],
  ['path', { d: 'M8 14l8-5', key: 'lower' }],
]);

export const RuneIcon = emeraldIcon('rune', 'Rune', LucideStyleRune);
