import { useEffect, useRef } from 'react';
import { useUIStore } from '../../../store/uiStore';
import { isValidLinkTarget } from '../../../lib/links';
import { viewOfLinkTarget } from '../../../store/entryViews';

/**
 * Navigation requests from link chips: a left click in read mode opens the target in
 * place, a middle click (`detail.newTab`) opens it in a new tab, also while editing
 * (the edit stays in its own tab). The chip (InternalLinkNodeView) sends
 * `internal-link-navigate` from itself, and it bubbles to the `document`.
 * There hangs ONE listener per editor host (`useTextEditorHost`: an entry's
 * `BlockStack`, a task dialog's description), not one per text block —
 * otherwise every block would navigate once and the history get duplicates.
 * A host answers only chips inside its own `getContainer()`: an entry stays
 * mounted under a task dialog opened from its sidebar and must not answer
 * a click in that dialog's text.
 */
export function useInternalLinkNavigation(
  isEditing: boolean,
  enabled: boolean,
  getContainer: () => HTMLElement | null,
): void {
  const setActiveView = useUIStore((s) => s.setActiveView);
  const openViewInNewTab = useUIStore((s) => s.openViewInNewTab);
  const getContainerRef = useRef(getContainer);
  getContainerRef.current = getContainer;

  useEffect(() => {
    if (!enabled) return;
    const handler = (e: Event) => {
      const container = getContainerRef.current();
      if (!container || !(e.target instanceof Node) || !container.contains(e.target)) return;
      const { id, targetKind: rawTargetKind, newTab } = (e as CustomEvent<{ id: string; targetKind: string; newTab?: boolean }>).detail;
      const targetKind = rawTargetKind?.trim();
      // Check before navigating; protects against synthetic events from
      // XSS in the editor content. The same check as when appending and displaying.
      if (!isValidLinkTarget({ id, targetKind })) return;
      // While editing, only the new-tab path may leave the entry's view.
      if (isEditing && newTab !== true) return;
      const view = viewOfLinkTarget(targetKind, id);
      if (newTab === true) openViewInNewTab(view);
      else setActiveView(view);
    };
    document.addEventListener('internal-link-navigate', handler);
    return () => document.removeEventListener('internal-link-navigate', handler);
  }, [isEditing, enabled, setActiveView, openViewInNewTab]);
}
