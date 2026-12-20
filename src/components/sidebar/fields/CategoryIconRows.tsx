import { useTranslation } from 'react-i18next';
import { Folder, Smile } from 'lucide-react';
import { useCategoryStore } from '../../../store/categoryStore';
import { categoryLabel } from '../../../lib/categories';
import { useShrunkIcon } from '../../../hooks/useShrunkIcon';
import { isDiscarding, trackEntryWrite } from '../../../store/entryEdit';
import { EditPropertyRow, MediaPropertyRow, PropertySelect } from './EditProperties';
import type { EntryBlockSources } from './BlockSourced';
import type { Suggestion } from '../../../lib/blocks/entryProperties';

/** The "no category" entry of the menu; not a valid value of the column. */
const NO_CATEGORY = '__none__';

interface Patch {
  category_id?: string | null;
  icon?: string;
}

/**
 * Category and icon when editing, in the "Properties" section of every
 * entry. A category change leaves the content as it is. The icon shows what a
 * block suggests while the user has set nothing (`blocks`).
 */
export default function CategoryIconRows({ entry, update, blocks }: {
  entry: { id: string; category_id: string | null; icon?: string };
  update: (patch: Patch) => Promise<void>;
  blocks: EntryBlockSources;
}) {
  const { t } = useTranslation();
  // Shrinking takes a moment: Cancel waits for it (tracked), and the late
  // icon drops itself instead of landing on the restored entry.
  const shrinkIcon = useShrunkIcon(
    (icon) => (isDiscarding(entry.id) ? undefined : update({ icon: icon || undefined })),
    'CategoryIconRows',
  );
  const setIcon = (icon: string) => trackEntryWrite(entry.id, shrinkIcon(icon));
  const suggested = (s: Suggestion | null) => s && { value: s.value, blockName: blocks.blockName(s.blockId), fixed: !s.overridable };

  const changeCategory = (categoryId: string | null) => {
    void update({ category_id: categoryId })
      .catch((e: unknown) => console.error('[CategoryIconRows] category change failed:', e));
  };

  return (
    <>
      <CategoryEditRow value={entry.category_id} onChange={changeCategory} fill />
      <MediaPropertyRow
        rowIcon={<Smile size={14} />}
        label={t('properties.icon')}
        value={entry.icon}
        suggested={suggested(blocks.suggestions.icon)}
        onChange={(icon) => void setIcon(icon)}
        onRemove={() => void setIcon('')}
      />
    </>
  );
}

/**
 * The category as an edit row: "None" and every category in a menu, the chosen
 * one's emoji and name on the button. An entry's properties and the task dialog.
 */
export function CategoryEditRow({ value, onChange, fill = false }: {
  value: string | null;
  onChange: (categoryId: string | null) => void;
  /** In the full row rather than cut to a value button's width (an entry's properties). */
  fill?: boolean;
}) {
  const { t } = useTranslation();
  const categories = useCategoryStore((s) => s.categories);
  // A category in the trash no longer resolves and counts as "None".
  const category = categories.find((c) => c.id === value);
  return (
    <EditPropertyRow icon={<Folder size={14} />} label={t('properties.category')} fill={fill}>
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
      />
    </EditPropertyRow>
  );
}
