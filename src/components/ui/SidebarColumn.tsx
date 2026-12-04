import type { ReactNode } from 'react';

/**
 * The 56px bar at the top of the right side area. It draws a line below it: it
 * sits on the sheet, unlike the tighter search row of the entry list on the
 * frame. The line sits on the inner element and therefore only reaches from
 * button edge to button edge, like the dividers in the body below
 * (`.sidebar-divider`).
 */
export function SidebarActionBar({ children }: { children?: ReactNode }) {
  return (
    <div className="px-3 flex-shrink-0 min-w-0">
      <div className="sidebar-divider flex items-center gap-1.5 h-14 border-b min-w-0">
        {children}
      </div>
    </div>
  );
}

/**
 * A column of the right side area: the bar at the top (`bar`, usually a
 * `SidebarActionBar`), the scrolling body below. The horizontal indentation
 * lives here and nowhere else (design.md: one indentation source per column);
 * `p-3` matches the bar's `px-3`, so that the rows below line up with its
 * buttons. A panel with its own `px-*` would break that again.
 *
 * Users: the header of every `Dashboard`, in the right side area.
 */
export default function SidebarColumn({ bar, children, bodyClassName = '' }: {
  bar?: ReactNode;
  children: ReactNode;
  /** Appended; for the spacing between the groups (dashboard: `space-y-4`). */
  bodyClassName?: string;
}) {
  return (
    <div className="flex flex-col h-full min-h-0">
      {bar}
      <div className={`flex-1 overflow-y-auto p-3 ${bodyClassName}`}>{children}</div>
    </div>
  );
}

/**
 * A labelled section in the sidebar body: `label-xs`
 * heading, content below. The dashboard sidebar stacks them
 * (view, sorting, display, filter); the spacing
 * between heading and content lives only here.
 */
export function SidebarGroup({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      {label && <span className="label-xs">{label}</span>}
      {children}
    </div>
  );
}
