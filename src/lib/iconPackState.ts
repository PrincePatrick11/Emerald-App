/**
 * The icon pack in use, outside React's tree: every icon component reads it,
 * and `deviceStore` sets it when the setting changes (`main.tsx` at the start).
 */
import { useSyncExternalStore } from 'react';
import type { ActiveIconPack } from './iconPacks';

let active: ActiveIconPack = { strokeWidth: 2, icons: {} };
const listeners = new Set<() => void>();

export function setActiveIconPack(pack: ActiveIconPack): void {
  if (pack === active) return;
  active = pack;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useActiveIconPack(): ActiveIconPack {
  return useSyncExternalStore(subscribe, () => active, () => active);
}
