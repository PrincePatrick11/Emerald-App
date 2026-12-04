import { create } from 'zustand';

/** What a preview window shows. One kind for now; a link's target follows. */
export type PreviewTarget = { kind: 'tag'; id: string };

/**
 * The open preview window — one for the whole app, mounted by `AppShell`
 * (`PreviewHost`), opened wherever a tag chip is clicked (`tagChipHandlers`). Closed on a vault switch and
 * a replacing import; a target the vault no longer has shows nothing and is cleared.
 */
export const usePreviewStore = create<{
  target: PreviewTarget | null;
  /** Counts the openings: each one is a fresh window, also for the same tag again. Opened
   *  from a task dialog that stands over the window, the window comes back to the top. */
  opening: number;
}>(() => ({ target: null, opening: 0 }));

export function openPreview(target: PreviewTarget): void {
  usePreviewStore.setState((s) => ({ target, opening: s.opening + 1 }));
}

export function closePreview(): void {
  usePreviewStore.setState({ target: null });
}
