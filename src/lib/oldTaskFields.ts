/**
 * The fields a task had once and has no more — due date, priority, subtasks —
 * written into its description, so that nothing of them is lost: the one way
 * for both sources that still carry them, the 0.1.x converter and a backup of
 * an earlier 0.2.0 build (`vaultContentOf`). Pure, without a DOM.
 *
 * A description then reads: "Due: May 12, 2026", "Priority: High", what stood
 * there, and "Subtasks:" with a tick list. A subtask is a row of that list, no
 * task of its own: its own due date and priority behind its title, its
 * description and its own subtasks below it. Its tags and links go to the
 * task it is now part of.
 */
import { isoLocalDate } from './formatDate';
import { escapeHtml, isBlankContent } from './internalLinkHtml';

/** A task as it was, the description already as HTML. Rows of a file may hold anything in the old fields. */
export interface OldTask {
  id: string;
  description: string;
  tags: string[];
  title?: unknown;
  completed?: unknown;
  sort_order?: unknown;
  created_at?: unknown;
  deleted_at?: unknown;
  parent_task_id?: unknown;
  priority?: unknown;
  due_date?: unknown;
}

export interface OldTaskLink {
  id: string;
  task_id: string;
  target_id: string;
  target_type: string;
}

interface Words { locale: string; due: string; priority: string; levels: Record<string, string>; subtasks: string; untitled: string }

// Text of the vault once written, so not in the app's locale files: the names the app had for these fields.
const WORDS: Record<'de' | 'en' | 'es' | 'fr', Words> = {
  de: { locale: 'de', due: 'Fällig: ', priority: 'Priorität: ', levels: { high: 'Hoch', medium: 'Mittel', low: 'Niedrig' }, subtasks: 'Unteraufgaben:', untitled: 'Unbenannte Aufgabe' }, // lang-ok
  en: { locale: 'en', due: 'Due: ', priority: 'Priority: ', levels: { high: 'High', medium: 'Medium', low: 'Low' }, subtasks: 'Subtasks:', untitled: 'Untitled Task' },
  es: { locale: 'es', due: 'Vence: ', priority: 'Prioridad: ', levels: { high: 'Alta', medium: 'Media', low: 'Baja' }, subtasks: 'Subtareas:', untitled: 'Tarea sin título' }, // lang-ok
  fr: { locale: 'fr', due: 'Échéance : ', priority: 'Priorité : ', levels: { high: 'Haute', medium: 'Moyenne', low: 'Basse' }, subtasks: 'Sous-tâches :', untitled: 'Tâche sans titre' }, // lang-ok
};

const hasOwn = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);

/** The words in `language` (`de-AT` → `de`), English for any other. */
function wordsOf(language: string): Words {
  const base = (language || '').toLowerCase().split(/[-_]/)[0];
  return hasOwn(WORDS, base) ? WORDS[base as keyof typeof WORDS] : WORDS.en;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** The day written out; French writes the first of a month "1er". */
function longDate(day: Date, words: Words): string {
  const date = new Intl.DateTimeFormat(words.locale, { dateStyle: 'long' }).format(day);
  return words.locale === 'fr' ? date.replace(/^1 /, '1er ') : date;
}

/** "Due: …" and "Priority: …" as plain text, each only where there was one; a value the app does not know as it stood. */
function fieldLines(task: OldTask, words: Words): string[] {
  const lines: string[] = [];
  const due = text(task.due_date);
  if (due) {
    const day = isoLocalDate(due);
    lines.push(words.due + (day ? longDate(day, words) : due));
  }
  const priority = text(task.priority);
  if (priority) lines.push(words.priority + (hasOwn(words.levels, priority) ? words.levels[priority] : priority));
  return lines;
}

// Appended, not joined: `join` copies every list inside a list again, and a file nested
// some thousand levels deep would run out of memory.
const tickList = (items: string[]) => items.reduce((list, item) => list + item, '<ul data-type="taskList">') + '</ul>';

function tickItem(task: OldTask, words: Words, below: string): string {
  const done = !!task.completed;
  const extra = fieldLines(task, words).join(' · ');
  const line = escapeHtml(`${text(task.title) || words.untitled}${extra ? ` – ${extra}` : ''}`);
  return `<li data-type="taskItem" data-checked="${done}"><label><input type="checkbox"${done ? ' checked="checked"' : ''}><span></span></label>`
    + `<div><p>${line}</p>${isBlankContent(task.description) ? '' : task.description}${below}</div></li>`;
}

/** The order the app listed subtasks in: by place, the newest first among equals. */
const inOldOrder = (a: OldTask, b: OldTask) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0)
  || (text(a.created_at) < text(b.created_at) ? 1 : text(a.created_at) > text(b.created_at) ? -1 : 0);

/**
 * `tasks` without the old fields, everything they held in the descriptions,
 * and `links` following. `foldedInto`: per subtask that is now a row in a
 * description, the task it is in — where a link to it has to point.
 *
 * A subtask stays a task of its own, linked to the one it hung under, where a
 * row would hide or lose it: a live one under a trashed task, a trashed one
 * under a live task, and the tasks of a circle (a broken file).
 */
export function foldOldTasks<T extends OldTask, L extends OldTaskLink>(
  tasks: readonly T[], links: readonly L[], language: string, makeLink: (taskId: string, parentId: string) => L,
): { tasks: T[]; links: L[]; foldedInto: Map<string, string> } {
  const words = wordsOf(language);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const parentOf = (task: T): T | undefined => {
    const parent = byId.get(text(task.parent_task_id));
    return parent === task ? undefined : parent;
  };
  /** The task whose description takes `task` in, if any. */
  const foldParent = (task: T): T | undefined => {
    const parent = parentOf(task);
    return parent && !!task.deleted_at === !!parent.deleted_at ? parent : undefined;
  };

  const children = new Map<string, T[]>();
  for (const task of tasks) {
    const parent = foldParent(task);
    if (!parent) continue;
    const list = children.get(parent.id);
    if (list) list.push(task);
    else children.set(parent.id, [task]);
  }

  // From the innermost subtasks outwards; the tasks of a circle never come up and stay.
  const open = new Map([...children].map(([id, list]) => [id, list.length]));
  const items = new Map<string, string>();
  const direct = new Map<string, string>();
  const subtaskList = (task: T) => {
    const rows = [...(children.get(task.id) ?? [])].sort(inOldOrder).flatMap((child) => items.get(child.id) ?? []);
    return rows.length ? tickList(rows) : '';
  };
  const queue = tasks.filter((task) => !open.has(task.id));
  for (let task = queue.pop(); task; task = queue.pop()) {
    const parent = foldParent(task);
    if (!parent) continue;
    items.set(task.id, tickItem(task, words, subtaskList(task)));
    direct.set(task.id, parent.id);
    const left = open.get(parent.id)! - 1;
    open.set(parent.id, left);
    if (left === 0) queue.push(parent);
  }

  /** The task a folded subtask ended up in, at any depth. */
  const foldedInto = new Map<string, string>();
  // Children came before their parents: backwards, a parent's own place is known already.
  for (const [id, parent] of [...direct].reverse()) foldedInto.set(id, foldedInto.get(parent) ?? parent);
  const home = (id: string) => foldedInto.get(id) ?? id;

  const tagsOf = new Map<string, Set<string>>();
  for (const task of [...tasks].sort((a, b) => Number(foldedInto.has(a.id)) - Number(foldedInto.has(b.id)))) {
    const tags = tagsOf.get(home(task.id)) ?? new Set();
    task.tags.forEach((tag) => tags.add(tag));
    tagsOf.set(home(task.id), tags);
  }

  const kept = tasks.filter((task) => !foldedInto.has(task.id)).map((task): T => {
    const { parent_task_id: _parent, priority: _priority, due_date: _due, ...rest } = task;
    const list = subtaskList(task);
    const lines = fieldLines(task, words).map((line) => `<p>${escapeHtml(line)}</p>`).join('');
    return {
      ...rest,
      description: lines + (lines + list && isBlankContent(task.description) ? '' : task.description)
        + (list && `<p>${escapeHtml(words.subtasks)}</p>${list}`),
      tags: [...tagsOf.get(task.id)!],
    } as T;
  });

  const seen = new Set<string>();
  const follow = [
    ...links.map((link) => ({ ...link, task_id: home(link.task_id), target_id: link.target_type === 'task' ? home(link.target_id) : link.target_id })),
    ...tasks.flatMap((task) => {
      const parent = parentOf(task);
      return parent && !foldedInto.has(task.id) ? [makeLink(task.id, home(parent.id))] : [];
    }),
  ].filter((link) => {
    const key = JSON.stringify([link.task_id, link.target_id, link.target_type]);
    if (seen.has(key) || (link.target_type === 'task' && link.task_id === link.target_id)) return false;
    seen.add(key);
    return true;
  });
  return { tasks: kept, links: follow, foldedInto };
}
