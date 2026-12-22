import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Filter } from '../../lib/emeraldIconSet';
import { useTaskStore } from '../../store/taskStore';
import { useTagStore } from '../../store/tagStore';
import { useUIStore } from '../../store/uiStore';
import { useTaskDialog } from '../../hooks/useTaskDialog';
import { useVaultPictures, type PictureItem } from '../../hooks/useVaultPictures';
import { currentDueFrame } from '../../lib/tasks';
import { sortItems } from '../../lib/sortItems';
import { imageSrc } from '../../lib/images';
import ListItem, { CardContent, RowContent } from '../ui/ListItem';
import ModuleCounts from '../ui/ModuleCounts';
import FilterPanel from '../ui/FilterPanel';
import { HeaderMenuButton } from '../ui/ViewHeader';
import ImageTile from '../images/ImageTile';
import ImageEditModal from '../images/ImageEditModal';
import CompactTaskRow from './CompactTaskRow';
import { offeredSort } from './CollectionList';
import { TagColorDot } from './TagsView';
import {
  chipSelection, tagFilters, useImageFilters, useTagUsage, useTaskFilters, type CollectionFilter,
} from './collectionFilters';
import type { CollectionSection, Tag, Task } from '../../types';

/** What a collection section draws: its first `limit` items, how many there are in all, and its dialogs. */
export interface CollectionSectionBody {
  total: number;
  body: ReactNode;
  /** Drawn whether the section is folded or empty: a task closed in its dialog may leave nothing to show. */
  dialogs?: ReactNode;
}

const LIST_CLASS = 'space-y-1.5';
const CARDS_CLASS = 'grid grid-cols-3 gap-3';

/** A collection's items as a section starts from, and its own filter lists over them. */
interface Source<T> {
  items: T[];
  lists: CollectionFilter<T>[];
}

/** The top-level tasks — the open ones only if the section says so — and the tasks' filter lists. */
function useTaskSource(section: CollectionSection): Source<Task> {
  const tasks = useTaskStore((s) => s.tasks);
  const items = tasks.filter((task) => task.parent_task_id === null && (!section.openOnly || !task.completed));
  return { items, lists: useTaskFilters(items, !section.openOnly, currentDueFrame()) };
}

/** Every tag, and the tags' filter by where they are used. */
function useTagSource(): Source<Tag> & { usage: ReturnType<typeof useTagUsage> } {
  const { t } = useTranslation();
  const tags = useTagStore((s) => s.tags);
  const usage = useTagUsage();
  return { items: tags, lists: tagFilters(t, usage), usage };
}

/** Every picture of Images, and its filter by tags. */
function useImageSource(): Source<PictureItem> {
  const { pictures } = useVaultPictures();
  return { items: pictures, lists: useImageFilters(pictures) };
}

/** What the section's chips and the page's search leave of a source, in the collection's order. */
function shownOf<T>(source: Source<T>, section: CollectionSection, matches: (item: T) => boolean): T[] {
  const { passes } = chipSelection(source.lists, section.filter);
  return source.items.filter((item) => passes(item) && matches(item));
}

/**
 * The tasks of a section in the collection's order, as the short rows the
 * tag window shows; a click opens the task's dialog.
 */
function useTasksBody(section: CollectionSection, query: string, limit: number): CollectionSectionBody {
  const { t } = useTranslation();
  const source = useTaskSource(section);
  const sort = offeredSort(useUIStore((s) => s.collectionPrefs.tasks.sort), { date: true, due: true });
  const { open, dialog } = useTaskDialog();
  const frame = currentDueFrame();
  const shown = shownOf(source, section, (task) => !query || task.title.toLowerCase().includes(query));
  const sorted = sortItems(shown, sort, {
    date: (task) => task.created_at,
    title: (task) => task.title,
    due: (task) => task.due_date,
    tiebreak: (a, b) => a.title.localeCompare(b.title),
  });
  return {
    total: sorted.length,
    body: (
      <div className={LIST_CLASS} aria-label={t('nav.tasks')}>
        {sorted.slice(0, limit).map((task) => <CompactTaskRow key={task.id} task={task} frame={frame} onOpen={open} />)}
      </div>
    ),
    dialogs: dialog,
  };
}

/**
 * The tags of a section in the collection's order, each with how many
 * entries carry it; a click shows the tag in the Tags collection, opened.
 */
function useTagsBody(section: CollectionSection, query: string, limit: number): CollectionSectionBody {
  const source = useTagSource();
  const sort = offeredSort(useUIStore((s) => s.collectionPrefs.tags.sort), { count: true });
  const { usage: count, itemsByTag } = source.usage;
  // As in Tags: a tag is found by its name or by the titles of the entries under it.
  const shown = shownOf(source, section, (tag) => !query || tag.name.toLowerCase().includes(query)
    || (itemsByTag.get(tag.id) ?? []).some((e) => e.title.toLowerCase().includes(query)));
  const sorted = sortItems(shown, sort, {
    date: () => '',
    title: (tag) => tag.name,
    count,
    tiebreak: (a, b) => a.name.localeCompare(b.name),
  });
  const cards = section.view === 'cards';
  return {
    total: sorted.length,
    body: (
      <div className={cards ? CARDS_CLASS : LIST_CLASS}>
        {sorted.slice(0, limit).map((tag) => {
          const usage = count(tag) > 0 && <ModuleCounts modules={['entries'] as const} counts={{ entries: count(tag) }} />;
          return (
            <ListItem key={tag.id} view={{ type: 'tags', id: tag.id }} layout={cards ? 'card' : 'row'}>
              {cards ? (
                <CardContent icon={<TagColorDot color={tag.color} />} title={tag.name}>
                  {usage && <div className="mt-1">{usage}</div>}
                </CardContent>
              ) : (
                <>
                  <RowContent icon={<TagColorDot color={tag.color} />} title={tag.name} />
                  {usage}
                </>
              )}
            </ListItem>
          );
        })}
      </div>
    ),
  };
}

/**
 * The pictures of a section in the collection's order: large on cards, small
 * beside the name in the list — as in Images; a click edits the picture.
 */
function useImagesBody(section: CollectionSection, query: string, limit: number): CollectionSectionBody {
  const { t } = useTranslation();
  const source = useImageSource();
  const sort = offeredSort(useUIStore((s) => s.collectionPrefs.images.sort), { date: true });
  const [editing, setEditing] = useState<PictureItem | null>(null);
  const unnamed = t('images.unnamed');
  const name = (item: PictureItem) => item.image?.name || unnamed;
  const shown = shownOf(source, section, (item) => !query
    || name(item).toLowerCase().includes(query) || (item.image?.note ?? '').toLowerCase().includes(query));
  const sorted = sortItems(shown, sort, {
    date: (item) => item.image?.created_at ?? '',
    title: name,
    tiebreak: (a, b) => name(a).localeCompare(name(b)),
  });
  const cards = section.view === 'cards';
  return {
    total: sorted.length,
    body: (
      <div className={cards ? 'images-grid' : LIST_CLASS}>
          {sorted.slice(0, limit).map((item) => (cards
            ? <ImageTile key={item.file} file={item.file} image={item.image} onClick={() => setEditing(item)} />
            : (
              <ListItem key={item.file} layout="row" onOpen={() => setEditing(item)}>
                <RowContent
                  icon={<img src={imageSrc(item.file)} alt="" loading="lazy" decoding="async" draggable={false} className="w-8 h-8 object-contain rounded-md" />}
                  title={item.image?.name ? item.image.name : <span className="italic text-subtle">{unnamed}</span>}
                  meta={item.image?.note || undefined}
                />
              </ListItem>
            )))}
      </div>
    ),
    dialogs: editing && <ImageEditModal file={editing.file} image={editing.image} onClose={() => setEditing(null)} />,
  };
}

interface CollectionSectionProps {
  section: CollectionSection;
  /** The page's search, trimmed and lower case. */
  query: string;
  limit: number;
  /** Draws the section around its items: heading, count, "Show all". */
  children: (body: CollectionSectionBody) => ReactNode;
}

// One component per collection: each runs its collection's own hooks, and only that collection's.

function TasksSection({ section, query, limit, children }: CollectionSectionProps) {
  return <>{children(useTasksBody(section, query, limit))}</>;
}

function TagsSection({ section, query, limit, children }: CollectionSectionProps) {
  return <>{children(useTagsBody(section, query, limit))}</>;
}

function ImagesSection({ section, query, limit, children }: CollectionSectionProps) {
  return <>{children(useImagesBody(section, query, limit))}</>;
}

/** A section showing a collection: its first items in the collection's own look, filtered by its chips and the page's search. */
export default function CollectionSectionView(props: CollectionSectionProps) {
  if (props.section.collection === 'tasks') return <TasksSection {...props} />;
  if (props.section.collection === 'tags') return <TagsSection {...props} />;
  return <ImagesSection {...props} />;
}

// ── The filter on the view's page ────────────────────────────────────────────

interface FilterMenuProps {
  section: CollectionSection;
  onChange: (filter: string[]) => void;
  /** Places the menu's button — in the section card's row. */
  wrap: (button: ReactNode) => ReactNode;
}

/**
 * The collection's own filter menu for a section: the same button and lists
 * as in the collection's head, the choice kept in the section. Nothing when
 * the collection offers nothing to filter by.
 */
function ChipFilterMenu<T>({ source, section, onChange, wrap }: FilterMenuProps & { source: Source<T> }) {
  const { t } = useTranslation();
  const chips = chipSelection(source.lists, section.filter);
  // Nothing to choose from — and nothing chosen that could be cleared: no filter, as in the collection's head.
  if (!source.lists.some((list) => list.chips.length) && !section.filter.length) return null;
  return wrap(
    <HeaderMenuButton icon={<Filter size={14} />} label={t('viewHeader.filter')} badge={chips.active} active={chips.active > 0}>
      {() => (
        <div className="view-header-filter">
          <FilterPanel groups={chips.groups(source.items, (update) => onChange(update(section.filter)))} />
        </div>
      )}
    </HeaderMenuButton>,
  );
}

function TasksFilterMenu(props: FilterMenuProps) {
  return <ChipFilterMenu source={useTaskSource(props.section)} {...props} />;
}

function TagsFilterMenu(props: FilterMenuProps) {
  return <ChipFilterMenu source={useTagSource()} {...props} />;
}

function ImagesFilterMenu(props: FilterMenuProps) {
  return <ChipFilterMenu source={useImageSource()} {...props} />;
}

/** The filter of a collection section on the view's page. */
export function CollectionSectionFilter(props: FilterMenuProps) {
  if (props.section.collection === 'tasks') return <TasksFilterMenu {...props} />;
  if (props.section.collection === 'tags') return <TagsFilterMenu {...props} />;
  return <ImagesFilterMenu {...props} />;
}
