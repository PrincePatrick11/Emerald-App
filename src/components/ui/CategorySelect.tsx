import { useTranslation } from 'react-i18next';
import Dropdown from './Dropdown';

/**
 * The look of a control that sits like a chip in a list row: the category
 * picker and the row's hover buttons (subtask, link). `.row-chip`
 * carries the fill, edge and hover in both themes.
 */
export const ROW_CHIP_BUTTON_CLASS = 'row-chip flex items-center h-[22px] whitespace-nowrap text-xs px-1.5 rounded-md';

/** The "no category" entry. Not a valid value of the column, only of the menu. */
const NONE = '__none__';

interface Props<C extends { id: string; emoji: string }> {
  categories: readonly C[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** How a category is named, e.g. (c) => categoryLabel(t, c). */
  getLabel: (cat: C) => string;
  align?: 'left' | 'right';
  /** The menu on `body`, for a picker inside something that clips (a `GiveWaySlot`, anything with `overflow: hidden`). */
  portal?: boolean;
  /** Tooltip of the chip trigger. */
  title?: string;
}

/**
 * Category assignment as a themed menu instead of a native <select>: the
 * app's design language is custom menus (ContextMenu, Dropdown, TaskRow),
 * and an OS popup next to the remaining priority menu of the TaskRow would
 * clash. The trigger is an inline chip in the TaskRow.
 *
 * At the very top is "No category", a real state and not
 * merely the display text for a category that no longer exists. It is
 * also what a new entry starts with.
 */
export default function CategorySelect<C extends { id: string; emoji: string }>({
  categories, value, onChange, getLabel, align, portal, title,
}: Props<C>) {
  const { t } = useTranslation();
  const current = value ? categories.find((c) => c.id === value) : undefined;
  const options = [
    { value: NONE, label: t('categories.uncategorized') },
    ...categories.map((c) => ({ value: c.id, label: getLabel(c), emoji: c.emoji })),
  ];
  // A category in the trash also ends up here: its id no longer resolves,
  // so for the reader the entry is as category-less as one with `null`.
  const triggerText = current ? `${current.emoji} ${getLabel(current)}` : t('categories.uncategorized');
  const select = (next: string) => onChange(next === NONE ? null : next);

  return (
    <Dropdown
      value={current ? current.id : NONE}
      options={options}
      onChange={select}
      align={align}
      portal={portal}
      trigger={({ open, toggle }) => (
        <button
          onClick={toggle}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={ROW_CHIP_BUTTON_CLASS}
          title={title}
        >
          {triggerText}
        </button>
      )}
    />
  );
}
