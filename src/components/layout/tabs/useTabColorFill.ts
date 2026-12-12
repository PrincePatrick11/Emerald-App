import { useDeviceStore, useThemeBase } from '../../../store/deviceStore';
import { tabColorShade } from '../../../lib/tabColors';

/**
 * What tab colour `id` is drawn in now — its value from the settings' list,
 * shaded for the theme shown (`tabColorShade`). `null` for no colour and for
 * an id the list no longer has.
 */
export function useTabColorFill(id: string | undefined): string | null {
  const base = useThemeBase();
  const color = useDeviceStore((s) => (id ? s.settings.tabColors.find((def) => def.id === id)?.color ?? null : null));
  return color ? tabColorShade(color, base) : null;
}
