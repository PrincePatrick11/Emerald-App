import { centreOf, drawnTabAreaCount } from '../../../lib/areaLayout';
import { useFoldStore } from '../../../store/foldStore';
import { useLayoutStore } from '../../../store/layoutStore';

/** More than one area with tabs on screen (`drawnTabAreaCount`), as a subscription. */
export function useSeveralAreasDrawn(): boolean {
  const root = useLayoutStore((s) => s.layout.root);
  const folded = useFoldStore((s) => s.folded);
  const floating = useFoldStore((s) => s.floating);
  return drawnTabAreaCount(centreOf(root), folded, floating) > 1;
}
