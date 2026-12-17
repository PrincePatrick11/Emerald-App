/**
 * How to start editing the page each area shows — what its "Edit" button does
 * (`EditButton`, which registers itself while it is on screen and not locked).
 * The shortcut for "Edit" asks here, for the area one works in.
 */
const starters = new Map<string, () => void>();

/** Registers `start` for area `areaId`; returns the way to take it back again. */
export function registerEditStart(areaId: string, start: () => void): () => void {
  starters.set(areaId, start);
  return () => {
    if (starters.get(areaId) === start) starters.delete(areaId);
  };
}

/** Starts editing in area `areaId`; `false` if its page has nothing to edit now. */
export function startEditIn(areaId: string): boolean {
  const start = starters.get(areaId);
  if (!start) return false;
  start();
  return true;
}
