import { useTranslation } from 'react-i18next';
import { fullProfile } from './profiles';
import { CanvasShortcutSections, useCanvasShortcutSections } from './ShortcutOverview';

const FULL = fullProfile();

/**
 * The canvas's keys for Settings → Keyboard shortcuts, only to look at: the stage's and
 * the drawing's, with every tool on — what the overview behind `?` shows in
 * the canvas block and on the altar.
 */
export default function CanvasShortcutList() {
  const { t } = useTranslation();
  const common = { features: FULL.features, paintFeatures: FULL.paint.features, types: FULL.types, canLeavePaint: true };
  const stage = useCanvasShortcutSections({ ...common, painting: false });
  const painting = useCanvasShortcutSections({ ...common, painting: true });
  return (
    <>
      <p className="label-xs">{t('shortcuts.canvasStage')}</p>
      <CanvasShortcutSections sections={stage} className="canvas-keys--flush" />
      <p className="label-xs mt-2">{t('shortcuts.canvasPainting')}</p>
      <CanvasShortcutSections sections={painting} className="canvas-keys--flush" />
    </>
  );
}
