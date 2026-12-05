import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';
import { useAreaLocked } from '../../../store/layoutStore';

/** A lock in an area's head while it takes no new tabs. Nothing for an area that does. */
export default function AreaMarks({ areaId }: { areaId: string }) {
  const { t } = useTranslation();
  if (!useAreaLocked(areaId)) return null;
  return (
    <span className="area-marks">
      <span className="area-lock" title={t('areas.lockedHint')} role="img" aria-label={t('areas.lockedHint')}>
        <Lock size={12} />
      </span>
    </span>
  );
}
