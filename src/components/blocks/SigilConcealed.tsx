import { useTranslation } from 'react-i18next';
import { EyeOff } from 'lucide-react';
import { formatIsoDateLong } from '../../lib/formatDate';
import { localIsoDay } from '../../lib/helpers';
import { sigilDaysLeft, sigilTextKey } from '../../lib/blocks/sigil';
import { UnloadAction } from './SigilCharge';

/**
 * The cover of a loaded sigil while it conceals, in both modes: "Loaded and
 * hidden", the target date and the days left (without a date neither), and
 * "Unload" where the sigil may be written.
 */
export default function SigilConcealed({ revealDate, onUnload }: {
  revealDate: string | null;
  /** Absent if the entry allows no change. */
  onUnload?: () => void;
}) {
  const { t } = useTranslation();
  const days = revealDate ? sigilDaysLeft(revealDate, localIsoDay()) : 0;
  return (
    <div className="block-sigil-cover">
      {/* 24px, off the icon scale on purpose: the cover's one sign, as the approved draft has it. */}
      <EyeOff size={24} className="block-sigil-cover-icon" aria-hidden="true" />
      <p className="block-sigil-cover-title">{t(sigilTextKey('concealedTitle'))}</p>
      {revealDate && (
        <p className="block-sigil-quiet">
          {t(sigilTextKey('targetDateValue'), { date: formatIsoDateLong(revealDate) })}
          {days > 0 && ` · ${t(sigilTextKey('daysLeft'), { count: days })}`}
        </p>
      )}
      {onUnload && <UnloadAction onUnload={onUnload} />}
    </div>
  );
}
