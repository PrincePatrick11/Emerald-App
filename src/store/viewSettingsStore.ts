import { create } from 'zustand';

/**
 * Which view's settings are open — one dialog for the whole app,
 * mounted by `AppShell`, opened from the rail's menu, the views' own
 * settings button and right after creating a view.
 */
export const useViewSettingsStore = create<{ openId: string | null }>(() => ({ openId: null }));

export function openViewSettings(id: string): void {
  useViewSettingsStore.setState({ openId: id });
}

export function closeViewSettings(): void {
  useViewSettingsStore.setState({ openId: null });
}
