import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useUIStore } from '../../store/uiStore';

/**
 * Renders into the portal target of the right side area (`uiStore.listHeaderHost`).
 * If the side area is closed it renders nothing, deliberately: whoever closes
 * it wants the full width for the list.
 *
 * The reader is `Dashboard` (its header). MainArea renders only one view at a
 * time, so never more than one portals.
 */
export default function SidebarPortal({ children }: { children: ReactNode }) {
  const host = useUIStore((s) => s.listHeaderHost);
  return host ? createPortal(children, host) : null;
}
