import { useTranslation } from 'react-i18next';
import { Lock } from '../../../lib/emeraldIconSet';
import { useAreaLocked } from '../../../store/layoutStore';

/** A lock in an area's head while it takes no new tabs. Nothing for an area that does. */
export default function AreaLockMark({ areaId }: { areaId: string }) {
  const { t } = useTranslation();
  if (!useAreaLocked(areaId)) return null;
  return (
    <span className="area-lock" title={t('areas.lockedHint')} role="img" aria-label={t('areas.lockedHint')}>
      <Lock size={12} />
    </span>
  );
}
