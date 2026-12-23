/**
 * Bringing a template into an existing entry — what happens for that outside the
 * block stack: title and tags via the entry's store (like the
 * properties sidebar in edit mode; the views take the title over through
 * their sync effect and read the tags from the store), its tasks via the task
 * store, and "Save as template". The blocks are set by the stack itself
 * (`applyTemplate` in `BlockStack`) — it holds the live content.
 *
 * Import rule: this store reads the content stores, the task store and
 * the template store, none of them imports back.
 */
import { useEntryStore } from './entryStore';
import { useTemplateStore } from './templateStore';
import { baselineOf, isDiscarding } from './entryEdit';
import { createLinkedTasks, useTaskStore } from './taskStore';
import { rememberTemplateTasks, withdrawTemplateTasks } from './templateTasks';
import { getDb } from '../lib/db';
import { linkSourcesOf } from '../lib/linkDirectory';
import { tasksOfEntry } from '../lib/tasks';
import { newTemplateTasks } from '../lib/templateTasks';
import { editingSessionOf } from './blockSessionStore';
import { withUsableTags } from '../lib/templateTags';
import { serializeBlocks } from '../lib/blocks/blockHtml';
import {
  fieldsWithoutTemplate, fieldsWithTemplate,
  type Template, type TemplateFields,
} from '../lib/blocks/templates';

function entryFields(id: string): (TemplateFields & { content: string }) | undefined {
  return useEntryStore.getState().getEntry(id);
}

/** Writes only what has changed in title or tags. */
async function writeChangedFields(id: string, before: TemplateFields, after: TemplateFields): Promise<void> {
  const patch: Partial<TemplateFields> = {};
  if (after.title !== before.title) patch.title = after.title;
  // Not just the length: swapping for the same number of tags does not change it.
  if (after.tags.length !== before.tags.length || after.tags.some((tag, i) => tag !== before.tags[i])) patch.tags = after.tags;
  if (Object.keys(patch).length) await useEntryStore.getState().updateEntry(id, patch);
}

/**
 * Title and tags of the template into the entry (`fieldsWithTemplate`), and
 * its tasks as new ones linked from it, in its category. The
 * caller first saves whatever is not yet saved in the editor — otherwise
 * this would read an older title, and the view's sync would overwrite the
 * current input.
 */
export async function applyTemplateFields(
  id: string,
  template: Pick<Template, 'title' | 'tags' | 'tasks'>,
): Promise<void> {
  const fields = entryFields(id);
  if (!fields) return;
  await writeChangedFields(id, fields, fieldsWithTemplate(fields, withUsableTags(template)));
  // Cancel came first: what it takes back gets no tasks any more.
  if (isDiscarding(id)) return;
  // Read anew: the category may have changed while the fields were written.
  const entry = useEntryStore.getState().getEntry(id);
  if (!entry) return;
  const taskIds = await createLinkedTasks(template.tasks.map((task) => task.title), entry);
  // "Done" came first: they are the entry's now, a later Cancel leaves them.
  if (baselineOf(id)) rememberTemplateTasks(id, taskIds);
}

/**
 * Undo after an automatically applied template (`fieldsWithoutTemplate`)
 * — for a freshly created entry it carried none of the template's tags beforehand,
 * and a view's start tag (`keep`) stays even if the template has it too.
 * The tasks it brought go to the trash. The stack clears the blocks.
 */
export async function undoTemplateFields(
  id: string,
  template: Pick<Template, 'title' | 'tags'>,
  keep: readonly string[] = [],
): Promise<void> {
  const fields = entryFields(id);
  if (!fields) return;
  await writeChangedFields(id, fields, fieldsWithoutTemplate(fields, template, keep));
  await withdrawTemplateTasks(id);
}

/**
 * Save an entry as a new template — its title becomes the name, content
 * and tags come along, and of its tasks, open and done, the titles — in the
 * order of the task list, not the done ones last, so that an entry made from a
 * template gives that template's order back. If the entry is currently open in edit mode, the
 * live content of its stack counts, not the last autosave.
 */
export async function saveEntryAsTemplate(id: string): Promise<Template | undefined> {
  // Also from the context menu, for an entry never opened since startup.
  await useEntryStore.getState().ensureEntryContent(id);
  const entry = entryFields(id);
  if (!entry) return undefined;
  const session = editingSessionOf(id);
  const content = session ? serializeBlocks(session.api.liveBlocks()) : entry.content;
  const sources = await linkSourcesOf(await getDb(), { kind: 'entry', id });
  const taskState = useTaskStore.getState();
  const tasks = tasksOfEntry(id, taskState.tasks, taskState.links, sources);
  return useTemplateStore.getState().createTemplate(entry.title, {
    content,
    tags: entry.tags,
    tasks: newTemplateTasks(tasks.map((task) => task.title)),
  });
}
