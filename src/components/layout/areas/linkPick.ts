import { create } from 'zustand';
import { isTabArea } from '../../../lib/areaLayout';
import { setAreaLink, useLayoutStore } from '../../../store/layoutStore';
import { useFoldStore } from '../../../store/foldStore';

/**
 * Picking the area to link an area to: "Link to…" in an area's menu starts
 * it, a click on another area ends it there (`LinkPickLayer` in `AreaNodeView`
 * lays a button over each), Escape or a click on the area itself drops it. Not saved.
 */
export const useLinkPick = create<{ from: string | null }>(() => ({ from: null }));

export const startLinkPick = (from: string) => useLinkPick.setState({ from });
export const cancelLinkPick = () => useLinkPick.setState({ from: null });

/** Links the picking area to `target` and ends the picking. */
export function pickLinkTarget(target: string): void {
  const { from } = useLinkPick.getState();
  useLinkPick.setState({ from: null });
  if (from && from !== target) setAreaLink(from, target);
}

/** The picking area closed, or folded into the rail without floating: the pick ends. */
function endPickIfGone(): void {
  const { from } = useLinkPick.getState();
  if (!from) return;
  const { folded, floating } = useFoldStore.getState();
  if (!isTabArea(useLayoutStore.getState().layout, from) || (folded.includes(from) && floating !== from)) cancelLinkPick();
}
useLayoutStore.subscribe(endPickIfGone);
useFoldStore.subscribe(endPickIfGone);
