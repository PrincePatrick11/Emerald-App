import { createPortal } from 'react-dom';
import { useTabDock, type Box } from './tabDock';

const style = (box: Box) => ({ left: box.left, top: box.top, width: box.width, height: box.height });

/**
 * What a tab dragged out of its strip shows: a pill with its title at the
 * pointer, and where it would land — the half of an area it would split off,
 * the whole area it would join, or a line between the tabs of a strip.
 * Nothing in it takes the pointer, so hit testing sees what lies beneath.
 */
export default function TabDockOverlay() {
  const tabId = useTabDock((s) => s.tabId);
  const label = useTabDock((s) => s.label);
  const x = useTabDock((s) => s.x);
  const y = useTabDock((s) => s.y);
  const target = useTabDock((s) => s.target);
  if (!tabId) return null;
  return createPortal(
    <div className="tab-dock-layer" aria-hidden>
      {target?.kind === 'area' && <div className="tab-dock-zone" style={style(target.highlight)} />}
      {target?.kind === 'strip' && <div className="tab-dock-marker" style={style(target.marker)} />}
      <div className="tab-dock-ghost" style={{ left: x + 10, top: y + 8 }}>{label}</div>
    </div>,
    document.body,
  );
}
