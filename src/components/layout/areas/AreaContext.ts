import { createContext, useCallback, useContext } from 'react';
import { MAIN_AREA } from '../../../lib/areaLayout';
import { getListTarget, getOpeningArea, openFromList, setAreaView, useAreaView } from '../../../store/tabStore';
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

/**
 * Inside one section of a stack (`views/StackView.tsx`): the view the section
 * shows — a list of its own beside the stack's others, not the page of the
 * area. `null` outside a stack.
 */
export const StackSectionContext = createContext<ActiveView | null>(null);

/** Is this drawn in a section of a stack? A list there leaves the right side area to the area's page. */
export function useInStack(): boolean {
  return useContext(StackSectionContext) !== null;
}

/** The view of the area this is rendered in — what a page reads about itself; in a stack, its section's. */
export function useOwnView(): ActiveView {
  const section = useContext(StackSectionContext);
  const areaView = useAreaView(useAreaId());
  return section ?? areaView;
}

/**
 * Navigates the area this is rendered in — what a page's own buttons do
 * (back to the list, Done, Cancel), also when they finish after another
 * area was clicked meanwhile. A section of a stack stays as it is: what it
 * would show opens where a click in its list opens (`openFromList`).
 */
export function useShowHere(): (view: ActiveView) => void {
  const areaId = useAreaId();
  const inStack = useInStack();
  return useCallback(
    (view: ActiveView) => (inStack ? openFromList(view, areaId) : setAreaView(areaId, view)),
    [areaId, inStack],
  );
}

/**
 * Where something new made from here opens — a new entry, a copy: where new
 * things from the area worked in go (`getOpeningArea`); from a list in a
 * stack, where the area's lists open, so the stack stays.
 */
export function useNewItemArea(): () => string {
  const areaId = useAreaId();
  const inStack = useInStack();
  return useCallback(() => (inStack ? getListTarget(areaId) : getOpeningArea()), [areaId, inStack]);
}
