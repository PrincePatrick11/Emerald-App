import { useTranslation } from 'react-i18next';
import { Folder } from '../../../lib/emeraldIconSet';
import { useCategoryStore } from '../../../store/categoryStore';
import { categoryLabel } from '../../../lib/categories';
import { useShrunkIcon } from '../../../hooks/useShrunkIcon';
import { isDiscarding, trackEntryWrite } from '../../../store/entryEdit';
import { useEntryStore } from '../../../store/entryStore';
import { EditPropertyRow, PropertySelect } from './EditProperties';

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
 * The category as an edit row: "None" and every category in a menu, the chosen
 * one's emoji and name on the button. The task dialog.
 */
export function CategoryEditRow({ value, onChange, fill = false }: {
  value: string | null;
  onChange: (categoryId: string | null) => void;
  /** In the full row rather than cut to a value button's width. */
  fill?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <EditPropertyRow icon={<Folder size={14} />} label={t('properties.category')} fill={fill}>
      <CategoryPicker value={value} onChange={onChange} fill={fill} />
    </EditPropertyRow>
  );
}

/**
 * The category's value button and its menu: "None" and every category, the
 * chosen one's emoji and name on the button. `CategoryEditRow` and the
 * entry's head.
 */
export function CategoryPicker({ value, onChange, fill = false, align = 'right', buttonClassName }: {
  value: string | null;
  onChange: (categoryId: string | null) => void;
  fill?: boolean;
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
      fill={fill}
      align={align}
      buttonClassName={buttonClassName}
    />
  );
}
