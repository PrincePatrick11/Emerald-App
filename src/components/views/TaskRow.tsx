import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link2 } from '../../lib/emeraldIconSet';
import { useTaskStore } from '../../store/taskStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useTagMap, visibleTags } from '../../store/tagStore';
import { displayTitle } from '../../lib/entryTitle';
import { categoryLabel } from '../../lib/categories';
import { linkItemsByKey } from '../../lib/linkItems';
import { useLinkItems } from '../../hooks/useLinkItems';
import { middleClickHandlers } from '../../lib/mouseButtons';
import { linksOfTask, originLinksOf, taskLinkKey, taskLinkTarget } from '../../lib/tasks';
import type { Task } from '../../types';
import { ListRow, RENAME_INPUT_CLASS } from '../ui/ListItem';
import GiveWaySlot from '../ui/GiveWaySlot';
import ChipLine, { tagLineChip } from '../ui/ChipLine';
import CategorySelect, { ROW_CHIP_BUTTON_CLASS } from '../ui/CategorySelect';
import RenameField from '../ui/RenameField';
import { linkLineChip } from '../sidebar/fields/LinkedEntryPicker';
import TaskCheck from './TaskCheck';

/** An icon-only chip button, the height of every chip in the row. */
const ROW_CHIP_ICON_BUTTON_CLASS = `${ROW_CHIP_BUTTON_CLASS} justify-center`;

/** What every row of the list shares — the list's state. */
export interface TaskRowContext {
  /** The row being renamed and its text. */
  renaming: { id: string; value: string } | null;
  setRenameValue: (value: string) => void;
  commitRename: () => void;
  cancelRename: () => void;
  startRename: (task: Task) => void;
  /** Opens the task's page. */
  openTask: (task: Task) => void;
  /** The same in a new tab (middle click). */
  openTaskInNewTab: (task: Task) => void;
  pickLink: (task: Task) => void;
  openMenu: (task: Task, event: React.MouseEvent) => void;
}

/**
 * One task of the list: the tick, the title, its tags, the entry it was created
 * in and its links (a click opens the target) and its category (always
 * shown; it gives way after the tags and links, before the title). The link
 * button sits on hover; the rest is in the context menu. A click on the row opens the task's page,
 * a middle click opens it in a new tab.
 */
export default function TaskRow({ task, ctx }: { task: Task; ctx: TaskRowContext }) {
  const { t } = useTranslation();
  const links = useTaskStore((s) => s.links);
  const updateTask = useTaskStore((s) => s.updateTask);
  const categories = useCategoryStore((s) => s.categories);
  const tagMap = useTagMap();

  // Set by hand and those in the description (#222).
  const taskLinks = linksOfTask(task, links);
  const tags = visibleTags(task.tags, tagMap);
  const linkItems = linkItemsByKey(useLinkItems());
  // The entry the task was created in links here: shown while it is there, once if the task links back.
  const linked = new Set(taskLinks.map(taskLinkKey));
  const origins = originLinksOf(task.id, links)
    .filter((link) => linkItems.has(taskLinkKey(link)) && !linked.has(taskLinkKey(link)));
  const controlsRef = useRef<HTMLDivElement>(null);
  const chips = [
    ...tags.map((tag) => tagLineChip(tag, true)),
    ...[...origins, ...taskLinks].map((link) => linkLineChip(taskLinkTarget(link, t('properties.linkGone')), linkItems, t)),
  ];

  // A click on the row opens the task; its own controls (tick,
  // hover button, links, the category menu) and the rename field keep theirs.
  const isOwnControl = (target: EventTarget) =>
    ctx.renaming?.id === task.id || !!(target as HTMLElement).closest('button, input, .list-toolbar-menu');

  return (
    <ListRow
      className={task.completed ? 'opacity-50' : ''}
      onContextMenu={(e) => ctx.openMenu(task, e)}
      onClick={(e) => { if (!isOwnControl(e.target)) ctx.openTask(task); }}
      {...middleClickHandlers((target) => { if (!isOwnControl(target)) ctx.openTaskInNewTab(task); })}
    >
      <TaskCheck task={task} />

      {ctx.renaming?.id === task.id ? (
        <div className="flex-1 min-w-0">
          <RenameField
            value={ctx.renaming.value}
            onChange={ctx.setRenameValue}
            onCommit={ctx.commitRename}
            onCancel={ctx.cancelRename}
            className={`${RENAME_INPUT_CLASS} text-sm text-soft`}
          />
        </div>
      ) : (
        <>
          {/* Straight in the row, so the order of giving way is plain flex: the chip line
              has no room of its own and goes first, the category chip after it, the title last. */}
          {/* -ml-1: the chips sit 8px from the title, not the row's 12px gap. */}
          <span
            className={`min-w-0 shrink text-sm truncate ${task.completed ? 'line-through text-subtle' : 'text-soft'}`}
          >
            {displayTitle(t, 'task', task.title)}
          </span>
          {/* Tags and links share what the title leaves and give way ("+N", at the
              least "+N" alone, in a very narrow row nothing) — also when the hover button appears. */}
          {chips.length > 0
            ? <ChipLine chips={chips} className="flex-1 min-w-0 -ml-1" plusOnly compact />
            : <span className="flex-1" />}
        </>
      )}

      {/* The everyday control on hover: link. Appearing,
          it takes room from the tags and links (+N), then from the title (which gets
          shorter) — never from the category chip. */}
      <div ref={controlsRef} className="row-hover-controls items-center gap-1.5 flex-shrink-0">
        <button type="button" className={ROW_CHIP_ICON_BUTTON_CLASS} onClick={() => ctx.pickLink(task)} title={t('tasks.linkEntry')} aria-label={t('tasks.linkEntry')}>
          <Link2 size={12} />
        </button>
      </div>

      {/* Always shown, last — the hover button stands to its left, so it never moves.
          In a tight row it gives way after the tags and links ("+N"), before the title. */}
      <GiveWaySlot comesAndGoes={controlsRef}>
        <CategorySelect
          categories={categories}
          value={task.category_id}
          onChange={(categoryId) => updateTask(task.id, { category_id: categoryId })}
          getLabel={(c) => categoryLabel(t, c)}
          align="right"
          portal
          title={t('filters.category')}
        />
      </GiveWaySlot>
    </ListRow>
  );
}
