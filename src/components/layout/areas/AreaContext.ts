import { createContext, useCallback, useContext } from 'react';
import { MAIN_AREA } from '../../../lib/areaLayout';
import { setAreaView, useAreaView } from '../../../store/tabStore';
import type { ActiveView } from '../../../types';

/**
 * The area a view is rendered in (`lib/areaLayout.ts`). Set by the area that
 * mounts the view; what belongs to the area rather than to the app — the view
 * it shows, where its links go, its floating properties window — reads it
 * here. Outside an area: the area of a fresh layout's main area.
 */
export const AreaContext = createContext<string>(MAIN_AREA);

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
 * area was clicked meanwhile.
 */
export function useShowHere(): (view: ActiveView) => void {
  const areaId = useAreaId();
  return useCallback((view: ActiveView) => setAreaView(areaId, view), [areaId]);
}
