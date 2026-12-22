import { useTranslation } from 'react-i18next';
import { CopyPlus } from '../lib/emeraldIconSet';
import { getFocusedArea, setAreaView } from '../store/tabStore';
import { saveEntryAsTemplate } from '../store/templateApply';
import type { ContextMenuAction } from '../components/ui/ContextMenu';

/**
 * The context menu item "Save as template" — in every menu that carries an
 * entry with a block stack. Creates the template and opens its page
 * for further editing.
 */
export function useSaveAsTemplateAction(): (id: string) => ContextMenuAction {
  const { t } = useTranslation();
  return (id) => ({
    label: t('templates.saveAsTemplate'),
    icon: <CopyPlus size={12} />,
    onClick: () => {
      // The area the click came from, not the one worked in once saving is done.
      const areaId = getFocusedArea();
      void saveEntryAsTemplate(id)
        .then((template) => { if (template) setAreaView(areaId, { type: 'templates', id: template.id }, { focus: true }); })
        .catch((e: unknown) => console.error('[templates] saving the entry as a template failed:', e));
    },
  });
}
