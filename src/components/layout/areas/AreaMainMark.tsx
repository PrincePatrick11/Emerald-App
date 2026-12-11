import { useTranslation } from 'react-i18next';
import { Crown } from 'lucide-react';
import { useLayoutStore } from '../../../store/layoutStore';

/**
 * A small crown in the main area's strip, after the tabs where a locked area
 * shows its lock — only while `shown` (more than one area drawn): alone, an
 * area is the main one anyway.
 */
export default function AreaMainMark({ areaId, shown }: { areaId: string; shown: boolean }) {
  const { t } = useTranslation();
  const isMain = useLayoutStore((s) => s.layout.main === areaId);
  if (!shown || !isMain) return null;
  return (
    <span className="area-mark" title={t('areas.mainHint')} role="img" aria-label={t('areas.mainHint')}>
      <Crown size={12} />
    </span>
  );
}
