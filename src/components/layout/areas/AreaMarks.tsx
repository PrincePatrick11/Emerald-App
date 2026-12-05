import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';
import { linkGroups } from '../../../lib/areaLayout';
import type { TabColor } from '../../../lib/tabColors';
import { useArea, useLayoutStore } from '../../../store/layoutStore';

/** The colours of the link groups, in turn — the tab colours that stand apart from the accent. */
const LINK_COLORS = ['violet', 'amber', 'cyan', 'rose', 'blue', 'orange', 'pink', 'lime'] as const satisfies readonly TabColor[];

/** The colour of area `id`'s link group, `null` if it takes part in no link. */
export function useLinkColor(id: string): string | null {
  return useLayoutStore((s) => {
    const group = linkGroups(s.layout).get(id);
    return group === undefined ? null : LINK_COLORS[group % LINK_COLORS.length];
  });
}

/**
 * What an area's head shows of how it works with the others: a dot in the
 * colour it shares with the area it is linked to (or that is linked to it),
 * and a lock while it takes no new tabs. Nothing for an area with neither.
 */
export default function AreaMarks({ areaId }: { areaId: string }) {
  const { t } = useTranslation();
  const color = useLinkColor(areaId);
  const area = useArea(areaId);
  const locked = !!area?.locked;
  const linkedTo = !!area?.link;
  if (!color && !locked) return null;
  const linkHint = t(linkedTo ? 'areas.linkedHint' : 'areas.linkTargetHint');
  return (
    <span className="area-marks">
      {color && (
        <span
          className="area-link-dot"
          style={{ background: `var(--tab-color-${color})` }}
          title={linkHint}
          role="img"
          aria-label={linkHint}
        />
      )}
      {locked && (
        <span className="area-lock" title={t('areas.lockedHint')} role="img" aria-label={t('areas.lockedHint')}>
          <Lock size={12} />
        </span>
      )}
    </span>
  );
}
