import { create } from 'zustand';

/**
 * The areas folded away to the rail because the window is too narrow for the
 * layout — worked out from the window width each time (`AppShell`), never
 * saved: the layout itself stays as it is and comes back when the window is
 * wide enough. One of them can float over the others (`floating`), opened
 * from its button in the rail. Beside them, measured the same way and never
 * saved: the areas along the top too narrow for their strip in the title
 * bar (`squeezed`, from `TitleBarStrips`).
 */
interface FoldState {
  /** Area ids — areas with tabs and the side area (`LEFT_AREA`) — in folding order. */
  folded: readonly string[];
  floating: string | null;
  /**
   * Areas along the top whose room in the title bar is too narrow for a strip
   * (`TitleBarStrips`) — they carry their strip in their own head instead.
   * Measured each time, never saved.
   */
  squeezed: readonly string[];
}

export const useFoldStore = create<FoldState>(() => ({ folded: [], floating: null, squeezed: [] }));

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** Sets what is folded; a floating area that is no longer folded lands back in its place. */
export function setFolded(folded: readonly string[]): void {
  const s = useFoldStore.getState();
  if (same(s.folded, folded)) return;
  useFoldStore.setState({ folded, floating: s.floating && folded.includes(s.floating) ? s.floating : null });
}

/** Sets the areas whose strip has no room in the title bar. */
export function setSqueezed(squeezed: readonly string[]): void {
  if (!same(useFoldStore.getState().squeezed, squeezed)) useFoldStore.setState({ squeezed });
}

/** Opens folded area `id` floating, or closes it if it floats already. */
export function toggleFloating(id: string): void {
  const s = useFoldStore.getState();
  if (!s.folded.includes(id)) return;
  useFoldStore.setState({ floating: s.floating === id ? null : id });
}

/** Lets folded area `id` float, so its page is mounted — for a question about its edit. */
export function floatArea(id: string): void {
  const s = useFoldStore.getState();
  if (s.folded.includes(id) && s.floating !== id) useFoldStore.setState({ floating: id });
}

export function closeFloating(): void {
  if (useFoldStore.getState().floating !== null) useFoldStore.setState({ floating: null });
}
