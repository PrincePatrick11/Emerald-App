import { create } from 'zustand';

/**
 * Which view's settings are open — one dialog for the whole app,
 * mounted by `AppShell`, opened from a view's context menu (its rail
 * button, its row in the left list's view switch) and right after creating a view.
 */
export const useViewSettingsStore = create<{ openId: string | null }>(() => ({ openId: null }));

export function openViewSettings(id: string): void {
  useViewSettingsStore.setState({ openId: id });
}

export function closeViewSettings(): void {
  useViewSettingsStore.setState({ openId: null });
}
