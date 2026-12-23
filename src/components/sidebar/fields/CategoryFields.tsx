import { useTranslation } from 'react-i18next';
import { useCategoryStore } from '../../../store/categoryStore';
import { categoryLabel } from '../../../lib/categories';
import { useShrunkIcon } from '../../../hooks/useShrunkIcon';
import { isDiscarding, trackEntryWrite } from '../../../store/entryEdit';
import { useEntryStore } from '../../../store/entryStore';
import { PropertySelect } from './EditProperties';

/** The "no category" entry of the menu; not a valid value of the column. */
const NO_CATEGORY = '__none__';

/**
 * How an entry's head writes its icon and category, straight to the store
 * like every field outside the text (`useEntryEditor` leaves them out of its
 * patch). A category change leaves the content as it is. An icon picture is
 * shrunk first; Cancel waits for that (tracked), and a late icon drops itself
 * instead of landing on the restored entry.
 */
export function useEntryIconAndCategory(entryId: string): {
  setIcon: (icon: string) => void;
  setCategory: (categoryId: string | null) => void;
} {
  const updateEntry = useEntryStore((s) => s.updateEntry);
  const shrinkIcon = useShrunkIcon(
    (icon) => (isDiscarding(entryId) ? undefined : updateEntry(entryId, { icon: icon || undefined })),
    'useEntryIconAndCategory',
  );
  return {
    setIcon: (icon) => trackEntryWrite(entryId, shrinkIcon(icon)),
    setCategory: (categoryId) => {
      void updateEntry(entryId, { category_id: categoryId })
        .catch((e: unknown) => console.error('[useEntryIconAndCategory] category change failed:', e));
    },
  };
}

/**
 * The category's value button and its menu: "None" and every category, the
 * chosen one's emoji and name on the button. An entry's
 * head and a task's.
 */
export function CategoryPicker({ value, onChange, align = 'right', buttonClassName }: {
  value: string | null;
  onChange: (categoryId: string | null) => void;
  align?: 'left' | 'right';
  buttonClassName?: string;
}) {
  const { t } = useTranslation();
  const categories = useCategoryStore((s) => s.categories);
  // A category in the trash no longer resolves and counts as "None".
  const category = categories.find((c) => c.id === value);
  return (
    <PropertySelect
      value={category ? category.id : NO_CATEGORY}
      options={[
        { value: NO_CATEGORY, label: t('properties.noCategory') },
        ...categories.map((c) => ({ value: c.id, label: categoryLabel(t, c), emoji: c.emoji })),
      ]}
      onChange={(next) => onChange(next === NO_CATEGORY ? null : next)}
      text={category ? `${category.emoji} ${categoryLabel(t, category)}` : t('properties.noCategory')}
      muted={!category}
      ariaLabel={t('properties.category')}
      align={align}
      buttonClassName={buttonClassName}
    />
  );
}
