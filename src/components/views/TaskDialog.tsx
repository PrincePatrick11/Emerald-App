import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from '../../lib/emeraldIconSet';
import { useTaskStore, type TaskFields } from '../../store/taskStore';
import { deleteTaskWithUndo } from '../../store/entryActions';
import { reportSaveError } from '../../store/saveNoticeStore';
import { viewOfLinkTarget } from '../../store/entryViews';
import { useShowHere } from '../layout/areas/AreaContext';
import { useLinkItems } from '../../hooks/useLinkItems';
import { useDiscardGuard } from '../../hooks/useDiscardGuard';
import { isImeComposing } from '../../lib/helpers';
import { formatEntryDate } from '../../lib/formatDate';
import { linkItemKey, linkItemsByKey, resolveLink } from '../../lib/linkItems';
import { isValidLinkTarget, linkTargetKindOf } from '../../lib/internalLinkHtml';
import { linksOfTask, taskLinkKey, type TaskLinkTarget } from '../../lib/tasks';
import type { LinkTargetKind, Task, TaskLink } from '../../types';
import ItemWindow from '../ui/ItemWindow';
import { ENTRY_TITLE_INPUT_CLASSES } from '../ui/EntryDetailFrame';
import EditDialogFooter from '../ui/EditDialogFooter';
import { commitDraftTags, type DraftTag } from '../ui/TagInput';
import { DraftTagsField } from '../sidebar/fields/TagsField';
import { SidebarGroup } from '../ui/SidebarColumn';
import { EditSidebarBody } from '../sidebar/fields/EditProperties';
import { CategoryEditRow } from '../sidebar/fields/CategoryFields';
import { PropertiesSection } from '../sidebar/fields/EntryReadSections';
import LinkedFromSection from '../sidebar/fields/LinkedFromSection';
import SidebarSection, { SidebarEmpty, SidebarItemRow, SidebarRowRemove } from '../sidebar/fields/SidebarSection';
import TaskCheck from './TaskCheck';
import LinkedEntryPicker, { LinkItemIcon } from '../sidebar/fields/LinkedEntryPicker';
import { TARGET_KIND_ICONS, TARGET_KIND_LABEL_KEYS, type SuggestionItem } from '../editors/text/SuggestionList';
import { TextEditor, TextEditorHostContext, useTextEditorHost } from '../editors/text';

/** What the dialog shows: a task to be created (with what it starts with) or an existing one. */
export type TaskDialogTarget =
  | { mode: 'new'; init: Partial<TaskFields> }
  | { mode: 'edit'; id: string };

/** As many hits as the search fields list; the menu scrolls. */
const RESULT_LIMIT = 50;
/** The key the description's editor reports to its host under. */
const DESCRIPTION_KEY = 'task-description';
/** Open/closed state of the links section, shared with an entry's properties. */
const LINKS_OPEN_KEY = 'entry-sidebar-links-open';

/** The fields the dialog edits, tags apart. */
type Fields = Omit<TaskFields, 'tags'>;
const FIELD_KEYS = ['title', 'description', 'category_id'] as const satisfies readonly (keyof Fields)[];
type FieldKey = (typeof FIELD_KEYS)[number];

/** The same ids in the same order. */
const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);

/** A description with nothing in it — never written, or emptied in the editor. */
const isEmptyHtml = (html: string | null | undefined) => !html || html === '<p></p>';

/** A link chosen in the dialog, written on Save. */
interface DraftLink { target_id: string; target_type: LinkTargetKind }

/**
 * The Tasks module's one dialog, for a new task and for an existing one, in
 * the collections' window (`ItemWindow`): the title as the heading, the
 * description on the left; category, links, who links to it (an
 * existing task) and tags on the right, built like an entry's properties.
 *
 * Every change is a draft until "Save" ("Create" for a new task); Cancel, the
 * X and Escape ask before they let go of unsaved changes (`useDiscardGuard`),
 * and so does following a link. Only the tick acts at once. Links come in two kinds
 * (`linksOfTask`): set by hand, with "×", and those in the description,
 * marked and removed with the text.
 */
export default function TaskDialog({ target, onClose, onCreated }: {
  target: TaskDialogTarget;
  onClose: () => void;
  onCreated?: (task: Task) => void;
}) {
  return target.mode === 'new'
    ? <TaskWindow init={target.init} onClose={onClose} onCreated={onCreated} />
    : <ExistingTask key={target.id} id={target.id} onClose={onClose} />;
}

/** An existing task: its window, as long as the task is there. */
function ExistingTask({ id, onClose }: { id: string; onClose: () => void }) {
  const task = useTaskStore((s) => s.tasks.find((x) => x.id === id));
  // Gone (deleted here, from the list, or by an undo of its creation): nothing left to show.
  useEffect(() => { if (!task) onClose(); }, [task, onClose]);
  return task ? <TaskWindow task={task} onClose={onClose} /> : null;
}

function TaskWindow({ task, init = {}, onClose, onCreated }: {
  /** The task being edited; absent for a new one. */
  task?: Task;
  /** What a new task starts with. */
  init?: Partial<TaskFields>;
  onClose: () => void;
  onCreated?: (task: Task) => void;
}) {
  const { t } = useTranslation();
  const createTask = useTaskStore((s) => s.createTask);
  const updateTask = useTaskStore((s) => s.updateTask);
  const addLink = useTaskStore((s) => s.addLink);
  const removeLink = useTaskStore((s) => s.removeLink);
  const storeLinks = useTaskStore((s) => s.links);
  const showHere = useShowHere();

  // What the dialog started from — what "unsaved" is measured against. Kept
  // as it was when the dialog opened, so a change made elsewhere meanwhile
  // is not reported as the user's.
  const [start] = useState<Fields & { tags: string[] }>(() => ({
    title: task?.title ?? init.title ?? '',
    description: task?.description ?? init.description ?? '',
    category_id: task?.category_id ?? init.category_id ?? null,
    tags: task?.tags ?? init.tags ?? [],
  }));
  const [fields, setFields] = useState<Fields>(start);
  const [tags, setTags] = useState<string[]>(start.tags);
  const [draftTags, setDraftTags] = useState<DraftTag[]>([]);
  // A tag name typed but not confirmed: an unsaved change; Save takes it where Enter would.
  const [pendingTag, setPendingTag] = useState('');
  const [added, setAdded] = useState<DraftLink[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // The task a first Create made, so a retry after a failed link adds the links instead of a second task.
  const createdRef = useRef<Task | null>(null);
  const patch = (next: Partial<Fields>) => setFields((prev) => ({ ...prev, ...next }));

  // An emptied description reads `<p></p>` from the editor: as empty as one never written.
  const same = (key: FieldKey) => fields[key] === start[key]
    || (key === 'description' && isEmptyHtml(fields.description) && isEmptyHtml(start.description));
  const changed = FIELD_KEYS.filter((key) => !same(key));
  const hasPendingTag = !!pendingTag.trim();
  const tagsChanged = hasPendingTag || !sameIds(tags, start.tags);
  const dirty = changed.length > 0 || tagsChanged || added.length > 0 || removed.length > 0;
  const { guard, close: askClose, question } = useDiscardGuard(dirty, onClose);
  // While Save runs nothing closes: a failed save keeps the draft, a late close cannot hit another task.
  const close = () => { if (!busy) askClose(); };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const finalTags = await commitDraftTags(tags, draftTags, pendingTag);
      let id: string;
      if (task) {
        const update: Partial<TaskFields> = Object.fromEntries(changed.map((key) => [key, fields[key]]));
        if (changed.includes('title')) update.title = fields.title.trim();
        if (tagsChanged) update.tags = finalTags;
        if (Object.keys(update).length) await updateTask(task.id, update);
        id = task.id;
        for (const linkId of removed) await removeLink(linkId);
      } else {
        let created = createdRef.current;
        const draft = { ...fields, title: fields.title.trim(), tags: finalTags };
        if (!created) {
          created = await createTask(draft);
          createdRef.current = created;
          onCreated?.(created);
        } else {
          // A retry after a failed link: what was edited since the first Create is saved too.
          const before = created;
          const update: Partial<TaskFields> = Object.fromEntries(
            FIELD_KEYS.filter((key) => draft[key] !== before[key]).map((key) => [key, draft[key]]));
          if (!sameIds(draft.tags, before.tags)) update.tags = draft.tags;
          if (Object.keys(update).length) {
            await updateTask(before.id, update);
            createdRef.current = { ...before, ...update };
          }
        }
        id = created.id;
      }
      for (const link of added) {
        await addLink(id, link.target_id, link.target_type);
        setAdded((prev) => prev.filter((l) => l !== link));
      }
    } catch (e) {
      reportSaveError(e, '[TaskDialog] saving the task');
      setBusy(false);
      return;
    }
    onClose();
  };

  // The links as they will be once saved: the stored ones not removed, the chosen ones, the description's.
  const draftLinks: TaskLink[] = [
    ...storeLinks.filter((l) => l.task_id === task?.id && !removed.includes(l.id)),
    ...added.map((l) => ({ ...l, id: '', task_id: task?.id ?? '' })),
  ];
  const links = linksOfTask({ id: task?.id ?? '', description: fields.description }, draftLinks);
  const removeDraftLink = (link: TaskLinkTarget) => {
    if (!link.link) return;
    if (link.link.id) setRemoved((prev) => [...prev, link.link!.id]);
    else setAdded((prev) => prev.filter((l) => taskLinkKey(l) !== taskLinkKey(link)));
  };

  // Leaving for a link's target asks first, like closing.
  const openLink = task
    ? (link: TaskLinkTarget) => guard(() => { showHere(viewOfLinkTarget(link.target_type, link.target_id)); onClose(); })
    : undefined;

  return (
    <ItemWindow
      title={task ? t('tasks.dialog.title') : t('tasks.newTask')}
      onClose={close}
      footer={(
        <EditDialogFooter
          onDelete={task ? () => { void deleteTaskWithUndo(task.id); onClose(); } : undefined}
          note={task && t('tasks.dialog.created', { date: formatEntryDate(task.created_at) })}
          onCancel={close}
          onSave={() => void save()}
          saveDisabled={busy}
          saveLabel={task ? undefined : t('tasks.dialog.create')}
          discard={question}
        />
      )}
      heading={(
        <TitleRow
          value={fields.title}
          onChange={(title) => patch({ title })}
          onEnter={() => void save()}
          autoFocus={!task}
          task={task}
        />
      )}
      main={(
        <>
          {/* No chip navigation in the description: a click or middle click would leave the unsaved draft
              behind without the question. The side column lists the same links, and opens them guarded. */}
          <DescriptionEditor
            contentKey={task?.id ?? 'new'}
            initial={start.description}
            onChange={(description) => patch({ description })}
            navigate={false}
          />
        </>
      )}
      side={(
        <EditSidebarBody>
          <PropertiesSection>
            <CategoryEditRow value={fields.category_id} onChange={(category_id) => patch({ category_id })} />
          </PropertiesSection>
          <LinksField
            taskId={task?.id ?? null}
            links={links}
            onOpen={openLink}
            onAdd={(item) => setAdded((prev) => [...prev, { target_id: item.id, target_type: linkTargetKindOf(item.targetKind) }])}
            onRemove={removeDraftLink}
          />
          {task && (
            <LinkedFromSection
              target={{ kind: 'task', id: task.id }}
              onOpen={openLink && ((item) => openLink({ target_id: item.id, target_type: linkTargetKindOf(item.targetKind), label: item.label }))}
            />
          )}
          <DraftTagsField tags={tags} onChange={setTags} drafts={draftTags} onDraftsChange={setDraftTags} pending={pendingTag} onPendingChange={setPendingTag} />
        </EditSidebarBody>
      )}
    />
  );
}

// ── The parts ──────────────────────────────────────────────────────────

/** The title as the window's heading — with the tick in front for an existing task. */
function TitleRow({ value, onChange, onEnter, autoFocus, task }: {
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  autoFocus?: boolean;
  /** The task whose tick stands in front; none while it is being created. */
  task?: Task;
}) {
  const { t } = useTranslation();
  return (
    <>
      {task && <TaskCheck task={task} />}
      <input
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || isImeComposing(e)) return;
          e.preventDefault();
          onEnter();
        }}
        placeholder={t('tasks.untitled')}
        aria-label={t('tasks.dialog.taskTitle')}
        className={`${ENTRY_TITLE_INPUT_CLASSES}${task?.completed ? ' line-through' : ''}`}
      />
    </>
  );
}

/**
 * The description in the app's text editor, with the host every text editor
 * needs for its toolbar, link picker and drops (`useTextEditorHost`). Always
 * editable; a middle click on a chip opens its target in a new tab, unless `navigate` is off.
 */
function DescriptionEditor({ contentKey, initial, onChange, navigate }: {
  contentKey: string;
  initial: string;
  onChange: (html: string) => void;
  /** Whether a chip click may open its target (`useTextEditorHost`). */
  navigate: boolean;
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

/**
 * The task's links, as an entry's properties list them: a row each, its
 * category (or kind) on the right; hand-set ones with "×", those of the
 * description marked as such. A click opens the target (`onOpen`), the
 * search field below adds one.
 */
function LinksField({ taskId, links, onOpen, onAdd, onRemove }: {
  taskId: string | null;
  links: TaskLinkTarget[];
  onOpen?: (link: TaskLinkTarget) => void;
  onAdd: (item: SuggestionItem) => void;
  onRemove: (link: TaskLinkTarget) => void;
}) {
  const { t } = useTranslation();
  const items = useLinkItems();
  const byKey = linkItemsByKey(items);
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
    <SidebarSection storageKey={LINKS_OPEN_KEY} label={t('properties.linkedEntries')} count={links.length}>
      {links.length === 0 && <SidebarEmpty>{t('properties.noLinkedEntries')}</SidebarEmpty>}
      {links.map((link) => {
        const { item, gone } = resolveLink(byKey, { id: link.target_id, targetKind: link.target_type, label: link.label }, t);
        const meta = gone
          ? t('properties.linkGone')
          : link.link ? item.categoryLabel || t(TARGET_KIND_LABEL_KEYS[item.targetKind]) : t('tasks.dialog.inDescription');
        return (
          <SidebarItemRow
            key={taskLinkKey(link)}
            icon={<LinkItemIcon item={item} />}
            label={item.label}
            meta={meta}
            title={link.link ? item.label : t('tasks.dialog.fromDescription')}
            gone={gone}
            onClick={() => { if (onOpen && !gone && isValidLinkTarget({ id: link.target_id, targetKind: link.target_type })) onOpen(link); }}
            // Set by hand: "×". Only in the description: it goes with the text, the space stays.
            action={<SidebarRowRemove title={t('properties.removeLink')} onClick={link.link ? () => onRemove(link) : undefined} />}
          />
        );
      })}
      <div className="mt-1 pl-[9px] pr-3">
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
      </div>
    </SidebarSection>
  );
}
