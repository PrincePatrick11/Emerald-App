import { useTranslation } from 'react-i18next';

/**
 * The one sign for unsaved changes — entry, template, custom block, view,
 * language, picture window: a small dot, "Unsaved changes" as its tooltip and
 * accessible name. It stands on the page's tab, at the left of "Done", and at
 * the end of a draft's row in the overviews; the picture window, which has
 * neither tab nor "Done", has it at the left of "Save". There is no sign for editing as
 * such: the page shows that itself.
 */
export default function UnsavedDot({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const label = t('editor.unsaved');
  return <span role="img" aria-label={label} title={label} className={`unsaved-dot ${className}`} />;
}
