import { useTranslation } from 'react-i18next';
import { selectAreaView, useTabStore } from '../../../store/tabStore';
import { TabLabelOf } from '../moduleTabLabels';
import { useSeveralAreasDrawn } from './useSeveralAreasDrawn';

/**
 * Which area a window acts on — `areaId`, the area worked in when the window
 * opened, named by what its active tab shows, with that tab's icon: "Area:
 * ◫ Journal". For the header of a window that acts on it (the export's "This
 * entry", the plus's new items). The caller fixes the area as the window
 * opens: while an export runs the title bar stays free, and a click there
 * moves the focus without changing what the window works on. Nothing while
 * only one area is on screen: then there is no choice.
 */
export default function AreaTargetNote({ areaId }: { areaId: string }) {
  const { t } = useTranslation();
  const view = useTabStore((s) => selectAreaView(s, areaId));
  if (!useSeveralAreasDrawn()) return null;
  return (
    <TabLabelOf view={view}>
      {({ title, icon }) => (
        <span className="flex min-w-0 items-center gap-1.5" title={t('areas.targetHint', { title })}>
          <span className="flex-shrink-0">{t('areas.target')}</span>
          <span className="flex-shrink-0 flex items-center">{icon}</span>
          <span className="min-w-0 truncate text-soft">{title}</span>
        </span>
      )}
    </TabLabelOf>
  );
}
