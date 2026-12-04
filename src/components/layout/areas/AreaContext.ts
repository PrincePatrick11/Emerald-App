import { createContext, useContext } from 'react';
import { MAIN_AREA } from '../../../lib/areaLayout';

/**
 * The area a view is rendered in (`lib/areaLayout.ts`). Set by the area that
 * mounts the view; what belongs to the area rather than to the app — its
 * floating properties window — reads it here. Outside an area: the main one.
 */
export const AreaContext = createContext<string>(MAIN_AREA);

export function useAreaId(): string {
  return useContext(AreaContext);
}
