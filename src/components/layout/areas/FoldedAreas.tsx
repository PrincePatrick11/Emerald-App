import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ListTree, PanelRight } from 'lucide-react';
import { LEFT_AREA, RIGHT_AREA } from '../../../lib/areaLayout';
import { closeFloating, toggleFloating, useFoldStore } from '../../../store/foldStore';
import { selectAreaView, useTabStore } from '../../../store/tabStore';
import { FALLBACK_TAB_LABEL, TAB_LABELS } from '../moduleTabLabels';
import RailButton from '../../ui/RailButton';
import type { ActiveView } from '../../../types';

/** The label of the view a folded area shows — its title and icon, as on its tab. */
function ViewLabel({ view, children }: { view: ActiveView; children: (title: string, icon: ReactNode) => ReactNode }) {
  const { title, icon } = (TAB_LABELS[view.type] ?? FALLBACK_TAB_LABEL)(view);
  return <>{children(title, icon)}</>;
}

/**
 * One button per area folded away for a narrow window, in the rail: a click
 * lets it float over the others, another puts it away. An area with tabs
 * shows the icon of the page it shows, the side areas their own.
 */
export function FoldedAreasRail() {
  const { t } = useTranslation();
  const folded = useFoldStore((s) => s.folded);
  const floating = useFoldStore((s) => s.floating);
  if (!folded.length) return null;
  return (
    <div className="w-full flex flex-col items-center gap-1" data-folded-areas>
      {folded.map((id) => {
        if (id === LEFT_AREA || id === RIGHT_AREA) {
          const label = id === LEFT_AREA ? t('menu.entryList') : t('menu.rightSidebar');
          return (
            <RailButton key={id} active={floating === id} onClick={() => toggleFloating(id)} title={label} data-folded-area={id}>
              {id === LEFT_AREA ? <ListTree size={18} /> : <PanelRight size={18} />}
            </RailButton>
          );
        }
        return <FoldedTabArea key={id} id={id} active={floating === id} />;
      })}
    </div>
  );
}

function FoldedTabArea({ id, active }: { id: string; active: boolean }) {
  const { t } = useTranslation();
  const view = useTabStore((s) => selectAreaView(s, id));
  return (
    <ViewLabel key={view.type} view={view}>
      {(title, icon) => (
        <RailButton active={active} onClick={() => toggleFloating(id)} title={t('areas.folded', { title })} data-folded-area={id}>
          <span className="flex items-center justify-center">{icon}</span>
        </RailButton>
      )}
    </ViewLabel>
  );
}

/**
 * Puts a floating folded area away: Escape, or a press into the areas
 * beneath it. A press into a menu or dialog — they render elsewhere — leaves
 * it open, and so does one on its own rail button, which toggles it itself.
 */
export function useCloseFloatingOnOutside(): void {
  const floating = useFoldStore((s) => s.floating);
  useEffect(() => {
    if (!floating) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || target.closest('.area-floating, [data-folded-area]')) return;
      if (target.closest('main[data-area-id], .app-sidebar, .titlebar')) closeFloating();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeFloating();
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [floating]);
}
