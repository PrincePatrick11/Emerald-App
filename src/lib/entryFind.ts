/**
 * "Find in entry": every text editor host on screen (an entry's building
 * blocks, a task window's description) registers how to open its find bar.
 * The shortcut (`useAppShortcuts`) asks here for the one to open — in reading
 * as in editing.
 */
export interface FindHost {
  /** The host's element: it counts while it is drawn and no window lies over it. */
  getContainer: () => HTMLElement | null;
  open: () => void;
}

const hosts = new Set<FindHost>();

/** Registers `host`; returns the way to take it back again. */
export function registerFindHost(host: FindHost): () => void {
  hosts.add(host);
  return () => { hosts.delete(host); };
}

/**
 * Opens the find bar of the host one works in: among those drawn and not under
 * a window (`isCovered`) — so above a task window its own — the one holding
 * the focus, else the one in area `areaId`, else the first. `false` if none is there.
 */
export function openFindIn(areaId: string, isCovered: (el: Element) => boolean): boolean {
  const shown = [...hosts].flatMap((host) => {
    const el = host.getContainer();
    return el && el.getClientRects().length > 0 && !isCovered(el) ? [{ host, el }] : [];
  });
  const focus = document.activeElement;
  const pick = shown.find(({ el }) => focus && el.contains(focus))
    ?? shown.find(({ el }) => el.closest('[data-area-id]')?.getAttribute('data-area-id') === areaId)
    ?? shown[0];
  if (!pick) return false;
  pick.host.open();
  return true;
}
