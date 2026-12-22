import { useTranslation } from 'react-i18next';
import { EyeOff } from '../../lib/emeraldIconSet';
import { formatIsoDateLong } from '../../lib/formatDate';
import { sigilTextKey } from '../../lib/blocks/sigil';

/** What calculator and drawing show while the sigil is charged and concealed, in both modes. */
export default function SigilConcealed({ revealDate }: { revealDate: string | null }) {
  const { t } = useTranslation();
  return (
    <p className="block-sigil-concealed type-caption">
      <EyeOff size={12} className="flex-shrink-0" />
      <span>
        {revealDate
          ? t(sigilTextKey('targetDateValue'), { date: formatIsoDateLong(revealDate) })
          : t(sigilTextKey('hidden'))}
      </span>
    </p>
  );
}
