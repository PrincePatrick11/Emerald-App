import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import TabBar from '../tabs/TabBar';
import { setSqueezed } from '../../../store/foldStore';

/**
 * The least room a strip needs in the title bar: the active tab at its
 * narrowest (64px, with its ×), the "+", the area's menu and a piece left to
 * drag the window. An area with less there — a narrow area beside the window
 * buttons — carries its strip in its own head instead.
 */
const STRIP_MIN_PX = 150;

interface Placed {
  id: string;
  left: number;
  width: number;
}

const same = (a: Placed[], b: Placed[]) =>
  a.length === b.length && a.every((p, i) => p.id === b[i].id && p.left === b[i].left && p.width === b[i].width);

/**
 * The tab strips of the areas that border the title bar, each above its own
 * area: placed by measuring the areas' sheets (`[data-area-id]`), so they
 * follow every divider drag, side area and animation without knowing how
 * the tree is drawn. A strip starts at its area's left edge, never left of
 * the bar's tools, and ends at its area's right edge — the last one runs on to
 * the window buttons, as a single strip does. An area whose room here is
 * narrower than `STRIP_MIN_PX` is left out and reported (`setSqueezed`): it
 * draws its strip in its own head, as an area further down does.
 * What lies between and beside the strips stays free for dragging the window.
 */
export default function TitleBarStrips({ ids }: { ids: readonly string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const key = ids.join(' ');

  useLayoutEffect(() => {
    const container = ref.current;
    if (!container) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const box = container.getBoundingClientRect();
      const next: Placed[] = [];
      const squeezed: string[] = [];
      ids.forEach((id, index) => {
        const sheet = document.querySelector<HTMLElement>(`main[data-area-id="${CSS.escape(id)}"]`);
        if (!sheet) return;
        const area = sheet.getBoundingClientRect();
        const left = Math.max(0, Math.round(area.left - box.left));
        const right = index === ids.length - 1 ? box.width : Math.min(box.width, Math.round(area.right - box.left));
        if (right - left >= STRIP_MIN_PX) next.push({ id, left, width: Math.round(right - left) });
        else squeezed.push(id);
      });
      setPlaced((prev) => (same(prev, next) ? prev : next));
      setSqueezed(squeezed);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(container);
    for (const id of ids) {
      const sheet = document.querySelector<HTMLElement>(`main[data-area-id="${CSS.escape(id)}"]`);
      if (sheet) observer.observe(sheet);
    }
    window.addEventListener('resize', schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
    // `key` stands for `ids`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Without the bar's strips (the picker, no vault) no area is squeezed by it.
  useEffect(() => () => setSqueezed([]), []);

  return (
    <div ref={ref} data-tauri-drag-region className="titlebar-strips relative flex-1 min-w-0 h-full">
      {placed.map(({ id, left, width }) => (
        <div key={id} data-tauri-drag-region className="titlebar-strip absolute top-0 h-full flex" style={{ left, width }}>
          <TabBar areaId={id} inTitleBar />
        </div>
      ))}
    </div>
  );
}
