import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Folder } from '../../../lib/emeraldIconSet';
import { useCategoryStore } from '../../../store/categoryStore';
import { categoryLabel } from '../../../lib/categories';
import { SECTION_BODY_CLASS, SidebarPropertyRow, StripSectionTitle } from './SidebarSection';
import { useStripSection } from '../../ui/PropertiesFrame';

/**
 * The properties rows at the top of the properties window, also used by the
 * library pages, which otherwise have different sections. No header of its
 * own: the window's title already says "Properties". The rows keep the
 * indentation of a section's content (`SidebarSection`).
 */
export function PropertiesSection({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  // Opened on its own from the strip of a narrow area, it is named like its icon there.
  const alone = useStripSection();
  if (alone !== null) {
    return (
      <section aria-label={alone}>
        <StripSectionTitle label={alone} />
        <div className={`${SECTION_BODY_CLASS} mt-1.5`}>{children}</div>
      </section>
    );
  }
  return <section aria-label={t('properties.title')} className={SECTION_BODY_CLASS}>{children}</section>;
}

/** The category as a property; a deleted one shows "None" instead of the raw id. */
export function CategoryPropertyRow({ categoryId }: { categoryId?: string | null }) {
  const { t } = useTranslation();
  const category = useCategoryStore((s) => s.categories.find((c) => c.id === categoryId));
  return (
    <SidebarPropertyRow
      icon={<Folder size={14} />}
      label={t('properties.category')}
      value={category ? <><span className="font-normal">{category.emoji}</span><span className="truncate">{categoryLabel(t, category)}</span></> : t('properties.noCategory')}
      muted={!category}
    />
  );
}
