import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useTaskStore } from '../../../store/taskStore';
import type { SuggestionItem } from '../../../lib/linkItems';
import { viewOfLinkTarget } from '../../../store/entryViews';
import TaskCheck from '../../views/TaskCheck';
import { LinkItemIcon } from './LinkedEntryPicker';
import { SidebarItemRow } from './SidebarSection';

/**
 * An entry or a task in a list of links that mixes both (the links of an entry or a task, "Linked
 * from"): an entry with its icon and its category ("Entry" without one), a task with its tick in
 * the icon's place and "Task", struck through once done. A target that is
 * gone keeps its stored title and says so. A middle click opens the target in a new tab.
 */
export default function LinkItemRow({ item, gone = false, onClick, action }: {
  item: SuggestionItem;
  gone?: boolean;
  onClick: () => void;
  action?: ReactNode;
}) {
  const { t } = useTranslation();
  const task = useTaskStore((s) => (item.targetKind === 'task' ? s.tasks.find((x) => x.id === item.id) : undefined));
  const kind = item.targetKind === 'task' ? t('createItem.kind.task') : item.categoryLabel || t('createItem.entry');
  return (
    <SidebarItemRow
      icon={<LinkItemIcon item={item} />}
      lead={task && <TaskCheck task={task} />}
      label={item.label}
      title={item.label}
      meta={gone ? t('properties.linkGone') : kind}
      gone={gone}
      done={task?.completed}
      onClick={onClick}
      view={gone ? undefined : viewOfLinkTarget(item.targetKind, item.id)}
      action={action}
    />
  );
}
