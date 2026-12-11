import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Flag, Search, Square } from 'lucide-react';
import { useTaskStore, type TaskFields } from '../../store/taskStore';
import { deleteTaskWithUndo } from '../../store/entryActions';
import { useLinkItems } from '../../hooks/useLinkItems';
import { displayTitle } from '../../lib/entryTitle';
import { isImeComposing } from '../../lib/helpers';
import { formatEntryDateLong } from '../../lib/formatDate';
import { linkItemKey, linkItemsByKey } from '../../lib/linkItems';
import { useLinkSources } from '../../hooks/useLinkSources';
import { linkTargetKindOf } from '../../lib/internalLinkHtml';
import {
  currentDueFrame, linksOfTask, PRIORITIES_HIGH_FIRST, subtasksOf, subtreeIds, TASK_PRIORITY_COLORS, taskLinkKey, taskLinkTarget, type TaskLinkTarget,
} from '../../lib/tasks';
import type { LinkTargetKind, Task, TaskPriority } from '../../types';
import Modal from '../ui/Modal';
import AddField from '../ui/AddField';
import { ENTRY_TITLE_INPUT_CLASSES } from '../ui/EntryDetailFrame';
import EditDialogFooter from '../ui/EditDialogFooter';
import TagInput, { commitDraftTags, type DraftTag } from '../ui/TagInput';
import { SidebarGroup } from '../ui/SidebarColumn';
import { EditPropertyRow, PropertySelect } from '../sidebar/fields/EditProperties';
import { CategoryEditRow } from '../sidebar/fields/CategoryIconCoverRows';
import TaskCheck from './TaskCheck';
import CompactTaskRow from './CompactTaskRow';
import LinkedEntryPicker, { LinkedEntryChip, LinkItemIcon, LinkTarget } from '../sidebar/fields/LinkedEntryPicker';
import { TARGET_KIND_ICONS, TARGET_KIND_LABEL_KEYS, type SuggestionItem } from '../editors/text/SuggestionList';
import { TextEditor, TextEditorHostContext, useTextEditorHost } from '../editors/text';
import { useSettingsStore } from '../../store/settingsStore';

/** What the dialog shows: a task to be created (with what it starts with) or an existing one. */
export type TaskDialogTarget =
  | { mode: 'new'; init: Partial<TaskFields> }
  | { mode: 'edit'; id: string };

const logSaveError = (e: unknown) => console.error('[TaskDialog] saving failed:', e);
/** How long typing in the title or description waits before it is written. */
const SAVE_DELAY_MS = 400;
/** As many hits as the search fields list; the menu scrolls. */
const RESULT_LIMIT = 50;
/** The key the description's editor reports to its host under. */
const DESCRIPTION_KEY = 'task-description';

/** A link chosen in the new-task dialog, before the task exists. */
interface DraftLink { target_id: string; target_type: LinkTargetKind }

/**
 * The Tasks module's one dialog, for a new task and for an existing one —
 * the same layout either way: title and description (the app's text editor)
 * on the left, with the subtasks below for an existing task; category,
 * priority, due date, parent task, tags, links and — for an existing task —
 * who links to it on the right.
 *
 * A new task is created only by "Create"; Cancel and Escape leave nothing
 * behind. An existing task saves every change at once (title and
 * description after a short pause, and on closing), like an entry, with no
 * button of its own. Links come in two kinds (`linksOfTask`): set by hand,
 * with "×", and those in the description, marked and removed with the text.
 */
export default function TaskDialog({ target, onClose, onOpenTask, onCreated }: {
  target: TaskDialogTarget;
  onClose: () => void;
  /** Shows another task in the dialog — a subtask, the parent task. */
  onOpenTask: (id: string) => void;
  onCreated?: (task: Task) => void;
}) {
  return target.mode === 'new'
    ? <NewTaskDialog init={target.init} onClose={onClose} onCreated={onCreated} />
    : <EditTaskDialog key={target.id} id={target.id} onClose={onClose} onOpenTask={onOpenTask} />;
}

// ── The two modes ──────────────────────────────────────────────────────

function NewTaskDialog({ init, onClose, onCreated }: {
  init: Partial<TaskFields>;
  onClose: () => void;
  onCreated?: (task: Task) => void;
}) {
  const { t } = useTranslation();
  const createTask = useTaskStore((s) => s.createTask);
  const addLink = useTaskStore((s) => s.addLink);
  const [fields, setFields] = useState<Omit<TaskFields, 'tags'>>({
    title: init.title ?? '',
    category_id: init.category_id ?? null,
    parent_task_id: init.parent_task_id ?? null,
    priority: init.priority ?? useSettingsStore.getState().settings.tasks.defaultPriority,
    description: init.description ?? '',
    due_date: init.due_date ?? null,
  });
  const [tags, setTags] = useState<string[]>(init.tags ?? []);
  const [draftTags, setDraftTags] = useState<DraftTag[]>([]);
  const [links, setLinks] = useState<DraftLink[]>([]);
  const [busy, setBusy] = useState(false);
  const patch = (next: Partial<TaskFields>) => setFields((prev) => ({ ...prev, ...next }));

  const create = async () => {
    if (busy) return;
    setBusy(true);
    let task: Task;
    try {
      task = await createTask({ ...fields, title: fields.title.trim(), tags: await commitDraftTags(tags, draftTags) });
    } catch (e) {
      console.error('[TaskDialog] creating the task failed:', e);
      setBusy(false);
      return;
    }
    // The task exists now: a link that cannot be written is logged, and the
    // dialog closes anyway - a second "Create" would make a second task.
    for (const link of links) {
      await addLink(task.id, link.target_id, link.target_type)
        .catch((e: unknown) => console.error('[TaskDialog] adding a link failed:', e));
    }
    onCreated?.(task);
    onClose();
  };
  // While the task is being written, Cancel and Escape wait: the dialog closes when it is done.
  const cancel = () => { if (!busy) onClose(); };

  // The draft's links, shown like those of a task (the description's included);
  // a chosen one stands in as a hand-set row, so it gets its "×". '' as both ids:
  // the draft has none yet, and the shared '' is what ties the stand-in rows to it.
  const shown = linksOfTask({ id: '', description: fields.description }, links.map((l) => ({ ...l, id: '', task_id: '' })));

  return (
    <TaskDialogFrame
      title={t('tasks.newTask')}
      onClose={cancel}
      footer={<EditDialogFooter onCancel={cancel} onSave={() => void create()} saveDisabled={busy} saveLabel={t('tasks.dialog.create')} />}
      main={(
        <>
          <TitleRow value={fields.title} onChange={(title) => patch({ title })} onEnter={() => void create()} autoFocus />
          {/* No chip navigation: a middle click would open a tab over the unsaved task. */}
          <DescriptionEditor contentKey="new" initial={fields.description} onChange={(description) => patch({ description })} navigate={false} />
        </>
      )}
      side={(
        <TaskProperties
          taskId={null}
          fields={fields}
          onChange={patch}
          tags={<TagInput tags={tags} onChange={setTags} drafts={draftTags} onDraftsChange={setDraftTags} flush />}
          // No `onLinkOpened`: opening a link would leave the unsaved task behind.
          links={shown}
          onAddLink={(item) => setLinks((prev) => [...prev, { target_id: item.id, target_type: linkTargetKindOf(item.targetKind) }])}
          onRemoveLink={(link) => setLinks((prev) => prev.filter((l) => !(l.target_id === link.target_id && l.target_type === link.target_type)))}
        />
      )}
    />
  );
}

function EditTaskDialog({ id, onClose, onOpenTask }: { id: string; onClose: () => void; onOpenTask: (id: string) => void }) {
  const { t } = useTranslation();
  const task = useTaskStore((s) => s.tasks.find((x) => x.id === id));
  const links = useTaskStore((s) => s.links);
  const updateTask = useTaskStore((s) => s.updateTask);
  const addLink = useTaskStore((s) => s.addLink);
  const removeLink = useTaskStore((s) => s.removeLink);
  const save = useDelayedSave(id);

  // Typed text lives here until it is written, so the store's echo never moves the cursor.
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');

  // Gone (deleted here, from the list, or by an undo of its creation): nothing left to show.
  useEffect(() => { if (!task) onClose(); }, [task, onClose]);
  if (!task) return null;

  const close = () => { save.flush(); onClose(); };
  const open = (other: string) => { save.flush(); onOpenTask(other); };
  const remove = () => { save.flush(); void deleteTaskWithUndo(task.id); onClose(); };

  return (
    <TaskDialogFrame
      title={t('tasks.dialog.title')}
      onClose={close}
      footer={(
        <EditDialogFooter
          onDelete={remove}
          note={`${t('tasks.dialog.created', { date: formatEntryDateLong(task.created_at) })} · ${t('tasks.dialog.autosave')}`}
        />
      )}
      main={(
        <>
          <TitleRow
            value={title}
            onChange={(next) => { setTitle(next); save.schedule({ title: next }); }}
            task={task}
          />
          <DescriptionEditor
            contentKey={task.id}
            initial={task.description}
            onChange={(next) => { setDescription(next); save.schedule({ description: next }); }}
          />
          <Subtasks parent={task} onOpen={open} />
        </>
      )}
      side={(
        <TaskProperties
          taskId={task.id}
          fields={task}
          onChange={(patch) => void updateTask(task.id, patch).catch(logSaveError)}
          tags={<TagInput tags={task.tags} onChange={(tags) => void updateTask(task.id, { tags }).catch(logSaveError)} flush onTagOpened={close} />}
          // The description as typed, not as last written: a chip shows at once.
          links={linksOfTask({ id: task.id, description }, links)}
          onLinkOpened={close}
          onOpenParent={open}
          onAddLink={(item) => void addLink(task.id, item.id, linkTargetKindOf(item.targetKind))}
          onRemoveLink={(link) => { if (link.link) void removeLink(link.link.id); }}
          linkedFrom={<LinkedFromField taskId={task.id} onLinkOpened={close} />}
        />
      )}
    />
  );
}

/**
 * Title and description written a moment after the last keystroke, and at
 * once on `flush` (closing, opening another task) and on unmount. `updateTask`
 * is serialized per task, so a late write cannot overtake an earlier one.
 */
function useDelayedSave(id: string) {
  const updateTask = useTaskStore((s) => s.updateTask);
  const pending = useRef<Partial<TaskFields>>({});
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length) {
      void updateTask(id, patch).catch(logSaveError);
    }
  }, [id, updateTask]);

  const schedule = useCallback((patch: Partial<TaskFields>) => {
    pending.current = { ...pending.current, ...patch };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
  }, [flush]);

  useEffect(() => flush, [flush]);
  return useMemo(() => ({ schedule, flush }), [schedule, flush]);
}

// ── The parts ──────────────────────────────────────────────────────────

/** The modal with the two columns: title, description and subtasks; the properties beside them. */
function TaskDialogFrame({ title, onClose, footer, main, side }: {
  title: string;
  onClose: () => void;
  footer: ReactNode;
  main: ReactNode;
  side: ReactNode;
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      widthClassName="w-full max-w-[800px]"
      // A fixed height: the dialog stays put while links and subtasks are added; the columns scroll.
      maxHeightClassName="h-[min(640px,90vh)]"
      bodyClassName="task-dialog-body"
      footer={footer}
    >
      <div className="task-dialog-main">{main}</div>
      <div className="task-dialog-side">{side}</div>
    </Modal>
  );
}

/** The title as the dialog's heading — with the tick in front for an existing task. */
function TitleRow({ value, onChange, onEnter, autoFocus, task }: {
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  autoFocus?: boolean;
  /** The task whose tick stands in front; none while it is being created. */
  task?: Task;
}) {
  const { t } = useTranslation();
  const completed = task?.completed;
  return (
    <div className="flex items-center gap-3">
      {task && <TaskCheck task={task} />}
      <input
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || isImeComposing(e) || !onEnter) return;
          e.preventDefault();
          onEnter();
        }}
        placeholder={t('tasks.untitled')}
        aria-label={t('tasks.dialog.taskTitle')}
        className={`${ENTRY_TITLE_INPUT_CLASSES}${completed ? ' line-through' : ''}`}
      />
    </div>
  );
}

/**
 * The description in the app's text editor, with the host every text editor
 * needs for its toolbar, link picker and drops (`useTextEditorHost`). Always
 * editable; a middle click on a chip opens its target in a new tab, unless `navigate` is off.
 */
function DescriptionEditor({ contentKey, initial, onChange, navigate = true }: {
  contentKey: string;
  initial: string;
  onChange: (html: string) => void;
  /** Whether a chip click may open its target (`useTextEditorHost`). */
  navigate?: boolean;
}) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const getOrder = useCallback(() => [DESCRIPTION_KEY], []);
  const getContainer = useCallback(() => containerRef.current, []);
  const host = useTextEditorHost({ isEditing: true, getOrder, getContainer, navigate });
  return (
    <SidebarGroup label={t('tasks.dialog.description')}>
      <TextEditorHostContext.Provider value={host.context}>
        <div ref={containerRef} className="task-dialog-description">
          {host.toolbar}
          <TextEditor
            key={contentKey}
            initialContent={initial}
            onChange={onChange}
            placeholder={t('tasks.dialog.descriptionPlaceholder')}
            hostKey={DESCRIPTION_KEY}
          />
        </div>
        {host.overlays}
      </TextEditorHostContext.Provider>
    </SidebarGroup>
  );
}

/** The direct subtasks: tick, title (a click shows it in the dialog), due date; a field adds one. */
function Subtasks({ parent, onOpen }: { parent: Task; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const tasks = useTaskStore((s) => s.tasks);
  const createTask = useTaskStore((s) => s.createTask);
  // Oldest first: the order they were added in.
  const subtasks = subtasksOf(tasks, parent.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const done = subtasks.filter((s) => s.completed).length;
  const frame = currentDueFrame();

  return (
    <SidebarGroup label={subtasks.length ? `${t('tasks.dialog.subtasks')} · ${done}/${subtasks.length}` : t('tasks.dialog.subtasks')}>
      {subtasks.map((sub) => {
        const children = subtasksOf(tasks, sub.id).length;
        return (
          <CompactTaskRow
            key={sub.id}
            task={sub}
            frame={frame}
            onOpen={onOpen}
            meta={children > 0 && (
              <span className="text-xs text-subtle flex-shrink-0">{t('tasks.dialog.subtaskCount', { count: children })}</span>
            )}
          />
        );
      })}
      <AddField
        asRow
        placeholder={t('tasks.dialog.addSubtask')}
        onAdd={(title) => createTask({ title, parent_task_id: parent.id, category_id: parent.category_id })
          .catch((e: unknown) => console.error('[TaskDialog] creating the subtask failed:', e))}
      />
    </SidebarGroup>
  );
}

/** The right column: category, priority, due date, parent task, tags, links, who links here. */
function TaskProperties({
  taskId, fields, onChange, tags, links, onLinkOpened, onOpenParent, onAddLink, onRemoveLink, linkedFrom,
}: {
  /** `null` while the task is being created. */
  taskId: string | null;
  fields: Pick<TaskFields, 'category_id' | 'priority' | 'due_date' | 'parent_task_id'>;
  onChange: (patch: Partial<TaskFields>) => void;
  tags: ReactNode;
  links: TaskLinkTarget[];
  /** Given, a click on a link opens its target and this runs after (the dialog closes). */
  onLinkOpened?: () => void;
  onOpenParent?: (id: string) => void;
  onAddLink: (item: SuggestionItem) => void;
  onRemoveLink: (link: TaskLinkTarget) => void;
  /** Who links to the task (`LinkedFromField`) — none while it is being created. */
  linkedFrom?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <CategoryEditRow value={fields.category_id} onChange={(category_id) => onChange({ category_id })} />
        <EditPropertyRow icon={<Flag size={14} />} label={t('tasks.filter.priority')}>
          <PropertySelect<TaskPriority>
            value={fields.priority}
            options={PRIORITIES_HIGH_FIRST.map((p) => ({
              value: p,
              label: t('tasks.priority.' + p),
              icon: <Flag size={12} className={TASK_PRIORITY_COLORS[p]} />,
            }))}
            onChange={(priority) => onChange({ priority })}
            text={t('tasks.priority.' + fields.priority)}
            ariaLabel={t('tasks.filter.priority')}
          />
        </EditPropertyRow>
        <EditPropertyRow icon={<CalendarDays size={14} />} label={t('tasks.dueDate')}>
          <input
            type="date"
            value={fields.due_date ?? ''}
            data-empty={!fields.due_date || undefined}
            onChange={(e) => onChange({ due_date: e.target.value || null })}
            aria-label={t('tasks.dueDate')}
            className="input-field task-dialog-date"
          />
        </EditPropertyRow>
      </div>

      <SidebarGroup label={t('tasks.dialog.parent')}>
        <ParentField taskId={taskId} parentId={fields.parent_task_id} onChange={(parent_task_id) => onChange({ parent_task_id })} onOpen={onOpenParent} />
      </SidebarGroup>

      <SidebarGroup label={t('nav.tags')}>{tags}</SidebarGroup>

      {/* The same name as the entry sidebar's section for the same thing. */}
      <SidebarGroup label={t('properties.linkedEntries')}>
        <LinksField taskId={taskId} links={links} onLinkOpened={onLinkOpened} onAdd={onAddLink} onRemove={onRemoveLink} />
      </SidebarGroup>

      {linkedFrom && <SidebarGroup label={t('properties.linkedFrom')}>{linkedFrom}</SidebarGroup>}
    </div>
  );
}

/** The parent task: its chip (a click shows it, "×" makes the task a top-level one), else a search over the tasks. */
function ParentField({ taskId, parentId, onChange, onOpen }: {
  taskId: string | null;
  parentId: string | null;
  onChange: (id: string | null) => void;
  onOpen?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const tasks = useTaskStore((s) => s.tasks);
  const [query, setQuery] = useState('');
  const parent = parentId ? tasks.find((x) => x.id === parentId) : undefined;

  const results = useMemo(() => {
    // Not the task itself or one of its subtasks: the branch would leave the tree.
    const own = new Set(taskId ? subtreeIds(tasks, taskId) : []);
    const q = query.trim().toLowerCase();
    return tasks
      .filter((x) => !own.has(x.id) && displayTitle(t, 'task', x.title).toLowerCase().includes(q))
      .slice(0, RESULT_LIMIT);
  }, [tasks, taskId, query, t]);

  if (parent) {
    return (
      <div className="flex flex-wrap gap-1.5">
        <LinkedEntryChip
          icon={<Square size={12} className="text-subtle flex-shrink-0" />}
          label={displayTitle(t, 'task', parent.title)}
          labelMaxWidth="max-w-[200px]"
          // Shown in this dialog — not through the list's deep link, which would reset its filters.
          onClick={onOpen ? () => onOpen(parent.id) : undefined}
          onRemove={() => onChange(null)}
          removeTitle={t('tasks.dialog.removeParent')}
        />
      </div>
    );
  }
  return (
    <LinkedEntryPicker<Task>
      results={results}
      resultKey={(x) => x.id}
      onSelect={(x) => onChange(x.id)}
      query={query}
      onQueryChange={setQuery}
      placeholder={t('tasks.dialog.parentPlaceholder')}
      fieldIcon={<Search size={14} />}
      renderResult={(x) => (
        <>
          <Square size={12} className="text-subtle flex-shrink-0" />
          <span className="flex-1 truncate">{displayTitle(t, 'task', x.title)}</span>
        </>
      )}
    />
  );
}

/** The task's links: hand-set ones with "×", those of the description marked; a click opens the target (#133). */
function LinksField({ taskId, links, onLinkOpened, onAdd, onRemove }: {
  taskId: string | null;
  links: TaskLinkTarget[];
  onLinkOpened?: () => void;
  onAdd: (item: SuggestionItem) => void;
  onRemove: (link: TaskLinkTarget) => void;
}) {
  const { t } = useTranslation();
  const items = useLinkItems();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    // Already set by hand: no second time. One only in the text may be set by hand too.
    const taken = new Set(links.filter((l) => l.link).map(taskLinkKey));
    const q = query.trim().toLowerCase();
    return items
      .filter((i) => !taken.has(linkItemKey(i)) && !(i.targetKind === 'task' && i.id === taskId) && i.label.toLowerCase().includes(q))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
      .slice(0, RESULT_LIMIT);
  }, [items, links, query, taskId]);

  return (
    <>
      {links.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {links.map((link) => (
            <LinkTarget
              key={taskLinkKey(link)}
              target={taskLinkTarget(link, t('properties.linkGone'))}
              // Set by hand: "×". Only in the description: marked, it goes with the text.
              onRemove={link.link ? () => onRemove(link) : undefined}
              openable={!!onLinkOpened}
              onOpen={onLinkOpened}
              fromText={link.link ? undefined : t('tasks.dialog.fromDescription')}
            />
          ))}
        </div>
      )}
      <LinkedEntryPicker
        results={results}
        resultKey={linkItemKey}
        onSelect={onAdd}
        query={query}
        onQueryChange={setQuery}
        placeholder={t('properties.linkEntry')}
        fieldIcon={<Search size={14} />}
        renderResult={(item) => {
          const TypeIcon = TARGET_KIND_ICONS[item.targetKind];
          return (
            <>
              <LinkItemIcon item={item} />
              <span className="flex-1 truncate">{item.label}</span>
              <TypeIcon size={12} className="text-subtle flex-shrink-0" />
              <span className="text-subtle flex-shrink-0">{t(TARGET_KIND_LABEL_KEYS[item.targetKind])}</span>
            </>
          );
        }}
      />
    </>
  );
}

/**
 * The entries and tasks outside the trash that link to the task — in a text,
 * a link field, a description or by hand (the link directory,
 * `useLinkSources`) —, as chips like the task's own links; a click opens one
 * and closes the dialog.
 */
function LinkedFromField({ taskId, onLinkOpened }: { taskId: string; onLinkOpened: () => void }) {
  const { t } = useTranslation();
  const sources = useLinkSources('task', taskId);
  const byKey = linkItemsByKey(useLinkItems());
  const items = useMemo(() => sources
    .flatMap((s) => byKey.get(linkItemKey({ id: s.id, targetKind: s.kind })) ?? [])
    .sort((a, b) => a.label.localeCompare(b.label)), [sources, byKey]);

  if (!items.length) return <p className="sidebar-empty text-[13px]">{t('properties.noLinkedFrom')}</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <LinkTarget
          key={linkItemKey(item)}
          target={{ id: item.id, targetKind: item.targetKind, label: item.label }}
          openable
          onOpen={onLinkOpened}
        />
      ))}
    </div>
  );
}
