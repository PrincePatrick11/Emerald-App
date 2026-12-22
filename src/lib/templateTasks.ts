import type Database from './sqlite';
import { generateId, isRecord } from './helpers';
import { jsonArray } from './row';
import type { TemplateTask } from './blocks/templates';

/**
 * The tasks of templates (table `template_tasks`): read, written and taken
 * from foreign sources. What an entry gets of them is made by the task store
 * (`planLinkedTasks`).
 *
 * DOM-free and without stores — it also runs in node (`scripts/schema-check.mjs`).
 */

/** The tasks of every template, or of the one with `templateId` only, in their order. Templates without any are missing from the map. */
export async function readTemplateTasks(db: Database, templateId?: string): Promise<Map<string, TemplateTask[]>> {
  const rows = await db.select<{ id: string; template_id: string; title: string }[]>(
    `SELECT id, template_id, title FROM template_tasks${templateId ? ' WHERE template_id=$1' : ''} ORDER BY position, rowid`,
    templateId ? [templateId] : [],
  );
  const byTemplate = new Map<string, TemplateTask[]>();
  for (const { id, template_id, title } of rows) {
    const list = byTemplate.get(template_id);
    if (list) list.push({ id, title });
    else byTemplate.set(template_id, [{ id, title }]);
  }
  return byTemplate;
}

/** The statements that make `tasks` the template's tasks, in that order — for a `batch` with the template's own write. */
export function templateTaskStatements(templateId: string, tasks: readonly TemplateTask[]): [string, unknown[]][] {
  return [
    ['DELETE FROM template_tasks WHERE template_id=$1', [templateId]],
    ...tasks.map((task, i): [string, unknown[]] => [
      'INSERT INTO template_tasks (id, template_id, title, position) VALUES ($1,$2,$3,$4)',
      [task.id, templateId, task.title, i],
    ]),
  ];
}

/** Template tasks with these titles, under new IDs; empty titles are left out. */
export function newTemplateTasks(titles: readonly string[]): TemplateTask[] {
  return titles.map((title) => title.trim()).filter(Boolean).map((title) => ({ id: generateId(), title }));
}

/**
 * The tasks of a template from a foreign source (a file's row): a list, or
 * its JSON, of objects with a title. Their IDs are given anew, since the file's
 * may be taken here.
 */
export function templateTasksFrom(raw: unknown): TemplateTask[] {
  const list = Array.isArray(raw) ? raw : jsonArray<unknown>(raw);
  return newTemplateTasks(list.flatMap((task) => (isRecord(task) && typeof task.title === 'string' ? [task.title] : [])));
}
