import { createContext, useCallback, useContext } from 'react';
import { MAIN_AREA } from '../../../lib/areaLayout';
import { areaOrFocused, getFocusedArea, setAreaView, useAreaView } from '../../../store/tabStore';
import type { ActiveView } from '../../../types';

/**
 * The area a view is rendered in (`lib/areaLayout.ts`). Set by the area that
 * mounts the view; what belongs to the area rather than to the app — the view
 * it shows, where its links go, its floating properties window — reads it
 * here. Outside an area: the area of a fresh layout's main area.
 */
export const AreaContext = createContext<string>(MAIN_AREA);

/**
 * The context value for what is drawn outside the area tree but acts on it —
 * the entry list beside the rail, the preview windows: no area, so what they
 * create or open through the area hooks (a copy, a new entry, a link) goes to
 * the area worked in (`areaOrFocused`). The entry list's own clicks still open
 * in the main area (`openInMain`).
 */
export const NO_AREA = '';

export function useAreaId(): string {
  return useContext(AreaContext);
}

/** The view of the area this is rendered in — what a page reads about itself. */
export function useOwnView(): ActiveView {
  return useAreaView(useAreaId());
}

/**
 * Navigates the area this is rendered in — what a page's own buttons do
 * (back to the list, Done, Cancel), also when they finish after another
 * area was clicked meanwhile; an area closed by then takes nothing in.
 * Drawn outside an area (`NO_AREA`): the area worked in.
 */
export function useShowHere(): (view: ActiveView) => void {
  const areaId = useAreaId();
  return useCallback((view: ActiveView) => setAreaView(areaId === NO_AREA ? getFocusedArea() : areaId, view), [areaId]);
}

/**
 * Where something new made from here opens — a new entry, a copy: the area
 * this is rendered in, in its active tab; outside an area with tabs
 * (`NO_AREA`), the area worked in. Asked at the click, so a click
 * elsewhere while creating does not move it.
 */
export function useNewItemArea(): () => string {
  const areaId = useAreaId();
  return useCallback(() => areaOrFocused(areaId), [areaId]);
}
