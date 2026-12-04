import { memo } from 'react';
import type { AreaNode } from '../../../lib/areaLayout';
import MainAreaBase from '../MainArea';
import { AreaContext } from './AreaContext';

const MainArea = memo(MainAreaBase);

/**
 * Draws a node of the area tree between the side areas: a split as a row or
 * column of its children, an area with tabs as a sheet showing its active
 * page. The side areas themselves (`entryList`, `listTools`) are drawn by
 * `AppShell`, which animates and clips them.
 *
 * A `memo`: the node object stays the same until the layout changes, so a
 * width drag of a side area re-renders none of the pages.
 *
 * `joined`: the right side area stands beside it — its right edge is straight
 * and drawn by that side.
 */
const AreaNodeView = memo(function AreaNodeView({ node, joined }: { node: AreaNode; joined: boolean }) {
  if (node.kind === 'split') {
    return (
      <div className={`flex flex-1 min-w-0 min-h-0 ${node.direction === 'row' ? 'flex-row' : 'flex-col'}`}>
        {node.children.map((child, index) => (
          <AreaNodeView key={child.id} node={child} joined={joined && index === node.children.length - 1} />
        ))}
      </div>
    );
  }
  if (node.content !== 'tabs') return null;
  return (
    // The sheet. With the right side next to it, it is straight and
    // borderless on the right — the side draws the edge between them.
    <main
      data-area-id={node.id}
      className={`app-main app-sheet-main flex-1 min-w-0 overflow-hidden flex flex-col${joined ? ' app-sheet-main-joined' : ''}`}
    >
      <AreaContext.Provider value={node.id}>
        <div className="flex-1 min-h-0 overflow-hidden">
          <MainArea areaId={node.id} />
        </div>
      </AreaContext.Provider>
    </main>
  );
});

export default AreaNodeView;
