import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { useCategoryStore } from '../../store/categoryStore';
import { categoryLabel } from '../../lib/categories';
import { formatEntryDate } from '../../lib/formatDate';
import { localMomentDate } from '../../lib/blocks/moment';
import { PageHeadSub } from '../ui/PageHead';
import { DateTimeField } from '../ui/DateField';
import { CategoryPicker } from '../sidebar/fields/CategoryFields';

/** The local moment a date field holds, from a stored ISO time; '' for none. */
function localMoment(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : format(date, "yyyy-MM-dd'T'HH:mm");
}

interface Props {
  isEditing: boolean;
  createdAt: string;
  categoryId: string | null;
  onDateChange: (date: Date) => void;
  onCategoryChange: (categoryId: string | null) => void;
}

/**
 * The line under the title of an entry or a task: its creation date and its
 * category. Reading, one quiet line; editing, the date (with its time) and
 * the category as fields.
 */
export default function HeadSubline({ isEditing, createdAt, categoryId, onDateChange, onCategoryChange }: Props) {
  const { t } = useTranslation();
  const category = useCategoryStore((s) => s.categories.find((c) => c.id === categoryId));

  if (isEditing) {
    return (
      <PageHeadSub fields>
        <DateTimeField
          value={localMoment(createdAt)}
          onChange={(moment) => {
            // The day already chosen (or "Today" on today) is no change: the minute-exact moment would cut the seconds off.
            if (!moment || moment === localMoment(createdAt)) return;
            const date = localMomentDate(moment);
            if (date) onDateChange(date);
          }}
          clearable={false}
          align="left"
          show={formatEntryDate}
          ariaLabel={t('entryHead.changeDate')}
          className="prop-value-btn entry-head-field"
        />
        <CategoryPicker value={categoryId} onChange={onCategoryChange} align="left" buttonClassName="entry-head-field" />
      </PageHeadSub>
    );
  }

  const date = Number.isNaN(Date.parse(createdAt)) ? '' : formatEntryDate(createdAt);
  if (!date && !category) return null;
  return (
    <PageHeadSub>
      {date && <span>{date}</span>}
      {date && category && <span aria-hidden>·</span>}
      {category && <span className="truncate">{category.emoji} {categoryLabel(t, category)}</span>}
    </PageHeadSub>
  );
}
