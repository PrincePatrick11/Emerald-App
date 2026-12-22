import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarCheck, CalendarClock, CalendarOff, CalendarRange, CalendarX, CheckSquare, Flag, type LucideIcon,
} from '../../lib/emeraldIconSet';
import { useCategoryStore } from '../../store/categoryStore';
import { useTagMap, useTagStore, visibleTags } from '../../store/tagStore';
import { useTemplateStore } from '../../store/templateStore';
import { useImageStore } from '../../store/imageStore';
import { useTaskStore } from '../../store/taskStore';
import { useViewStore } from '../../store/viewStore';
import { useEntriesByTag } from '../../hooks/useEntriesByTag';
import { categoriesUsedBy, categoryLabel, hasUncategorized } from '../../lib/categories';
import { UNCATEGORIZED_EMOJI, UNCATEGORIZED_KEY } from '../../lib/groupBy';
import { DUE_GROUPS, dueGroupOf, PRIORITIES_HIGH_FIRST, TASK_PRIORITY_COLORS, type DueFrame, type DueGroup } from '../../lib/tasks';
import { CATEGORY_CHIP, NO_CATEGORY_CHIP, TAG_CHIP, viewLabel, viewTagIds } from '../../lib/views';
import type { FilterGroup } from '../ui/FilterPanel';
import type { PictureItem } from '../../hooks/useVaultPictures';
import type { Tag, Task } from '../../types';

/**
 * The filter lists of the collections and how a selection of their chips
 * filters — one definition each, for the collection's own filter menu and for
 * a section of a view showing the collection. A selection is a list of chip
 * values; one whose chip is gone filters nothing.
 */

/** A filter value of a collection: a chip in the filter menu and the test behind it. */
export interface CollectionChip<T> {
  value: string;
  label: string;
  emoji?: string;
  /** A small icon instead of an emoji (a priority's flag, a tag's colour). */
  icon?: ReactNode;
  /** Shown on hover, for a label that is short on purpose. */
  hint?: string;
  test: (item: T) => boolean;
}

/** One filter list: an item passes if it matches any of the selected chips —
 *  or, with `match: 'all'`, every one (pictures with all the chosen tags). */
export interface CollectionFilter<T> {
  label: string;
  chips: CollectionChip<T>[];
  match?: 'any' | 'all';
}

/**
 * A selection of chips over the filter lists: how many filter, whether an item
 * passes (every list with a selection), and the filter menu's groups with
 * counts over `items` — each list counted under the others, not under itself,
 * so its numbers stay put while you select within it.
 */
export function chipSelection<T>(lists: readonly CollectionFilter<T>[], selected: readonly string[]) {
  const activeIn = (list: CollectionFilter<T>) => list.chips.filter((chip) => selected.includes(chip.value));
  const passesList = (list: CollectionFilter<T>, item: T) => {
    const active = activeIn(list);
    if (!active.length) return true;
    return list.match === 'all' ? active.every((chip) => chip.test(item)) : active.some((chip) => chip.test(item));
  };
  const active = lists.reduce((n, list) => n + activeIn(list).length, 0);
  return {
    /** How many chips filter now. */
    active,
    passes: (item: T) => !active || lists.every((list) => passesList(list, item)),
    groups: (items: readonly T[], setSelected: (update: (prev: string[]) => string[]) => void): FilterGroup[] => lists.map((list) => {
      const base = items.filter((item) => lists.every((other) => other === list || passesList(other, item)));
      const values = new Set(list.chips.map((chip) => chip.value));
      return {
        label: list.label,
        chips: list.chips.map((chip) => ({
          value: chip.value, label: chip.label, emoji: chip.emoji, icon: chip.icon, hint: chip.hint, count: base.filter(chip.test).length,
        })),
        selected: selected.filter((v) => values.has(v)),
        onToggle: (v: string) => setSelected((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v])),
        // "All" clears this list only.
        onAll: () => setSelected((prev) => prev.filter((v) => !values.has(v))),
        allCount: base.length,
      };
    }),
  };
}

// ── Tasks ────────────────────────────────────────────────────────────────────

// Filter chip values of the tasks, one prefix per list — the lists share one
// selection. The category and tag prefixes carry IDs and live in `lib/views`.
const TASK_PRIORITY = 'prio:';
export const TASK_DUE = 'due:';

const DUE_ICONS: Record<DueGroup, LucideIcon> = {
  overdue: CalendarX,
  today: CalendarCheck,
  thisWeek: CalendarRange,
  later: CalendarClock,
  none: CalendarOff,
  done: CheckSquare,
};

/** A tag's colour as a chip's icon. */
function tagDot(tag: Tag) {
  return <span className="block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: tag.color }} />;
}

/**
 * The tasks' filter lists over `roots` (the top-level tasks shown): category,
 * priority, tags, due date — "Done" only while completed ones are shown. The
 * category list comes first; the Tasks module reads it there.
 */
export function useTaskFilters(roots: readonly Task[], showCompleted: boolean, frame: DueFrame): CollectionFilter<Task>[] {
  const { t } = useTranslation();
  const categories = useCategoryStore((s) => s.categories);
  const getCategory = useCategoryStore((s) => s.getCategory);
  const tagMap = useTagMap();
  /** A task's category, or the bucket of those without one — no category and one in the trash read alike. */
  const categoryKey = (task: Task) => (task.category_id && getCategory(task.category_id) ? task.category_id : UNCATEGORIZED_KEY);
  const usedCategories = categoriesUsedBy(categories, roots);
  const usedTags = visibleTags([...new Set(roots.flatMap((task) => task.tags))], tagMap)
    .sort((a, b) => a.name.localeCompare(b.name));
  return [
    {
      label: t('filters.category'),
      chips: [
        ...usedCategories.map((c) => ({
          value: CATEGORY_CHIP + c.id, label: categoryLabel(t, c), emoji: c.emoji, test: (task: Task) => task.category_id === c.id,
        })),
        ...(hasUncategorized(categories, roots) ? [{
          value: NO_CATEGORY_CHIP, label: t('categories.uncategorized'), emoji: UNCATEGORIZED_EMOJI,
          test: (task: Task) => categoryKey(task) === UNCATEGORIZED_KEY,
        }] : []),
      ],
    },
    {
      label: t('tasks.filter.priority'),
      chips: PRIORITIES_HIGH_FIRST.map((p) => ({
        value: TASK_PRIORITY + p,
        label: t('tasks.priority.' + p),
        // The one coloured icon of the filter lists, on purpose: the flag looks as on the task.
        icon: <Flag size={14} className={TASK_PRIORITY_COLORS[p]} />,
        test: (task: Task) => task.priority === p,
      })),
    },
    {
      label: t('filters.tags'),
      chips: usedTags.map((tag) => ({ value: TAG_CHIP + tag.id, label: tag.name, icon: tagDot(tag), test: (task: Task) => task.tags.includes(tag.id) })),
    },
    {
      label: t('tasks.dueDate'),
      chips: DUE_GROUPS.filter((g) => g !== 'done' || showCompleted).map((g) => {
        const Icon = DUE_ICONS[g];
        return {
          value: TASK_DUE + g,
          label: t('tasks.due.' + g),
          icon: <Icon size={14} />,
          test: (task: Task) => dueGroupOf(task, frame) === g,
        };
      }),
    },
  ];
}

// ── Pictures ─────────────────────────────────────────────────────────────────

/** The pictures' filter: the tags some of them carry — a picture passes with every chosen one. */
export function useImageFilters(pictures: readonly PictureItem[]): CollectionFilter<PictureItem>[] {
  const { t } = useTranslation();
  const allTags = useTagStore((s) => s.tags);
  const usedTags = allTags.filter((tag) => pictures.some((i) => i.image?.tags.includes(tag.id)));
  return [{
    label: t('nav.tags'),
    match: 'all',
    chips: usedTags.map((tag) => ({ value: TAG_CHIP + tag.id, label: tag.name, test: (item: PictureItem) => !!item.image?.tags.includes(tag.id) })),
  }];
}

// ── Tags ─────────────────────────────────────────────────────────────────────

/**
 * Where each tag is used: on entries (how many), templates, pictures, tasks,
 * the filters of views (by name) — and nowhere.
 */
export function useTagUsage() {
  const { t } = useTranslation();
  const templates = useTemplateStore((s) => s.templates);
  const images = useImageStore((s) => s.images);
  const tasks = useTaskStore((s) => s.tasks);
  const savedViews = useViewStore((s) => s.savedViews);
  /** Tag ID → tagged entries, in the chosen order (shared with the tag window). */
  const itemsByTag = useEntriesByTag();
  /** Tag IDs some template carries. A tag used only there is not unused. */
  const templateTags = useMemo(() => new Set(templates.flatMap((tpl) => tpl.tags)), [templates]);
  /** Tag IDs some picture of "Images" carries: such a tag is not unused either. */
  const imageTags = useMemo(() => new Set(images.flatMap((image) => image.tags)), [images]);
  /** Tag IDs some task carries: such a tag is not unused either. */
  const taskTags = useMemo(() => new Set(tasks.flatMap((task) => task.tags)), [tasks]);
  /** Tag ID → names of the views whose filter names it. */
  const viewsByTag = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const d of savedViews) {
      for (const tagId of viewTagIds(d)) {
        const names = map.get(tagId);
        if (names) names.push(viewLabel(t, d));
        else map.set(tagId, [viewLabel(t, d)]);
      }
    }
    return map;
  }, [savedViews, t]);

  const usage = (tag: Tag) => itemsByTag.get(tag.id)?.length ?? 0;
  const inEntries = (tag: Tag) => usage(tag) > 0;
  const inTemplates = (tag: Tag) => templateTags.has(tag.id);
  const inImages = (tag: Tag) => imageTags.has(tag.id);
  const inTasks = (tag: Tag) => taskTags.has(tag.id);
  const inViews = (tag: Tag) => viewsByTag.has(tag.id);
  const unused = (tag: Tag) => !inEntries(tag) && !inTemplates(tag) && !inImages(tag) && !inTasks(tag) && !inViews(tag);
  return { itemsByTag, viewsByTag, usage, inEntries, inTemplates, inImages, inTasks, inViews, unused };
}

/** The tags' filter: where a tag is used — on entries, only elsewhere, nowhere. */
export function tagFilters(t: ReturnType<typeof useTranslation>['t'], use: ReturnType<typeof useTagUsage>): CollectionFilter<Tag>[] {
  return [{
    label: t('tags.usage'),
    chips: [
      { value: 'entries', label: t('tags.inEntries'), test: use.inEntries },
      { value: 'elsewhere', label: t('tags.onlyElsewhereFilter'), hint: t('tags.onlyElsewhereHint'), test: (tag) => !use.inEntries(tag) && !use.unused(tag) },
      { value: 'unused', label: t('tags.unusedFilter'), test: use.unused },
    ],
  }];
}
