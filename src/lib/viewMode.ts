import type { ViewMode } from '../store/uiStore';

/**
 * Cards and large cards share the same tile — only the surrounding
 * grid distinguishes them (view: three columns versus one). Views
 * that build their tile differently depending on the view therefore ask here instead of testing
 * `view === 'cards'`; otherwise the new mode would fall back to the list
 * branch separately in every view.
 */
export const isCardView = (view: ViewMode): boolean => view === 'cards' || view === 'cards_wide';

/** "Large cards" among the card views: one column instead of three. Stored as
 *  `cards_wide` (kept with each view and in backups), hence the "wide" names. */
export const isWideCardView = (view: ViewMode): boolean => view === 'cards_wide';
