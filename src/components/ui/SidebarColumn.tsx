import type { ReactNode } from 'react';

/**
 * A labelled section: `label-xs` heading, content below — the groups of a
 * properties window, the tag window, a dialog's side column, a filter list.
 * The spacing between heading and content lives only here.
 */
export function SidebarGroup({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      {label && <span className="label-xs">{label}</span>}
      {children}
    </div>
  );
}
