import { generateId } from '../helpers';
import { hasOwnTitle } from '../entryTitle';
import { parseBlocks, serializeBlocks } from './blockHtml';
import { isDefinitionId } from './definitions';
import { copiedBlock } from './blockTypes';
import { TEXT_BLOCK_TYPE, type BlockInstance } from './types';

/**
 * Templates (table `templates`): a prefilled entry —
 * optional title, block stack with content, tags, tasks — that is applied when
 * creating an entry or later on the entry page.
 *
 * A template is cross-type and knows no type-specific properties.
 * What it brings into an entry is a copy: changes to the template
 * never affect existing entries, and nothing in an entry remembers the template.
 *
 * Pure and DOM-free like the rest of `lib/blocks`: migrations and
 * `scripts/check-blocks.mjs` use it.
 */

/** A task a template brings (table `template_tasks`): each entry made from the template gets a new, open one of its own. */
export interface TemplateTask {
  id: string;
  title: string;
}

export interface Template {
  id: string;
  name: string;
  /** Emoji or an icon file in `icons/` (`lib/icons.ts`), as with custom blocks. */
  icon: string;
  /** The title a new entry gets — empty = the type's default title. */
  title: string;
  /** The block stack, in the same format as an entry's content. */
  content: string;
  /** Tag IDs, as with entries. */
  tags: string[];
  /** In their order. */
  tasks: TemplateTask[];
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const DEFAULT_TEMPLATE_ICON = '📄';

/** The built-in sigil template: the start template of the category Sigils. Editable and deletable; the fixed ID lets seed and import recognise it. */
export const SIGIL_TEMPLATE_ID = 'core-sigil';

/** The built-in altar template: the start template of the category Altars, editable and deletable like the sigil's. */
export const ALTAR_TEMPLATE_ID = 'core-altar';

/** The built-in journal template: the start template of the category Journal, editable and deletable like the sigil's. */
export const JOURNAL_TEMPLATE_ID = 'core-journal';

/** The built-in dream journal template: the start template of the starter category Dream Journal. Their blocks are in `BUILTIN_TEMPLATES` (`templateRows.ts`). */
export const DREAMS_TEMPLATE_ID = 'core-dreams';

/** The start templates of the starter categories Ritual, Bindrunes, Deities and Crystals — ordinary rows like the others. */
export const RITUAL_TEMPLATE_ID = 'core-ritual';
export const BINDRUNES_TEMPLATE_ID = 'core-bindrunes';
export const DEITIES_TEMPLATE_ID = 'core-deities';
export const CRYSTALS_TEMPLATE_ID = 'core-crystals';

/**
 * The IDs of every built-in template — what a restore into a new vault lets the
 * file's own version replace. Must name exactly the templates `seedBuiltinTemplates`
 * seeds (`BUILTIN_TEMPLATES` in `templateRows.ts`); `check:schema` compares them.
 */
export const BUILTIN_TEMPLATE_IDS: readonly string[] = [
  SIGIL_TEMPLATE_ID, ALTAR_TEMPLATE_ID, JOURNAL_TEMPLATE_ID, DREAMS_TEMPLATE_ID,
  RITUAL_TEMPLATE_ID, BINDRUNES_TEMPLATE_ID, DEITIES_TEMPLATE_ID, CRYSTALS_TEMPLATE_ID,
];

/** A template ID from a foreign source. The same rule as for definitions. */
export function isTemplateId(id: unknown): id is string {
  return isDefinitionId(id);
}

/** The template as a database row — without `tags`, `tasks` and `content`, which have tables of their own (`template_tags`, `template_tasks`, `blocks`). */
export function templateToRow(template: Template) {
  const { tags: _tags, tasks: _tasks, content: _content, ...row } = template;
  return row;
}

/**
 * The template a new entry starts with: its category's start template, else
 * the vault's default template — each only while it is active (in
 * `templates`, the active ones) — else none. A category whose template went
 * to the trash thus falls back to the default.
 */
export function resolveStartTemplate(
  templates: readonly Template[],
  category: { template_id: string | null } | null | undefined,
  defaultTemplateId: string | null,
): Template | null {
  for (const id of [category?.template_id ?? null, defaultTemplateId]) {
    const hit = activeTemplate(templates, id);
    if (hit) return hit;
  }
  return null;
}

/**
 * The template behind a stored id while it is active (`templates` holds only
 * the active ones) — one in the Trash or gone counts as none, the rule
 * `resolveStartTemplate` applies.
 */
export function activeTemplate(templates: readonly Template[], id: string | null | undefined): Template | undefined {
  return id ? templates.find((t) => t.id === id) : undefined;
}

/**
 * The template's blocks as new blocks for an entry: their own IDs (two
 * applications in the same entry do not interfere), each block copied as its
 * type says (`copiedBlock`: what it points at among them follows the new IDs).
 * Everything else comes as it is — a drawn or loaded sigil too.
 */
export function instantiateTemplateBlocks(template: Pick<Template, 'content'>): BlockInstance[] {
  const blocks = parseBlocks(template.content);
  const ids = new Map(blocks.map((b) => [b.id, generateId()]));
  return blocks.map((block) => copiedBlock({ ...block, id: ids.get(block.id)! }, { ids }));
}

/** Title, content, tags and tasks with which a new entry starts — and the template they came from. */
export interface EntryStart {
  title: string;
  content: string;
  tags: string[];
  /** The titles of the tasks it gets, in their order. */
  tasks: string[];
  templateId: string | null;
}

/** What a new entry starts with from the template — empty without a template, the title too. */
export function templateStart(template: Pick<Template, 'id' | 'title' | 'content' | 'tags' | 'tasks'> | null): EntryStart {
  // Without a title from the template it stays empty — "Untitled…" is shown (`displayTitle`).
  if (!template) return { title: '', content: '', tags: [], tasks: [], templateId: null };
  return {
    title: template.title.trim(),
    content: serializeBlocks(instantiateTemplateBlocks(template)),
    tags: [...template.tags],
    tasks: template.tasks.map((task) => task.title),
    templateId: template.id,
  };
}

/** Only paragraphs, line breaks and whitespace — what a fresh text block contains. */
const EMPTY_TEXT_RE = /^(?:\s|&nbsp;|<p>|<\/p>|<p\s[^<>]*>|<br\s*\/?>)*$/i;

/**
 * Are the blocks empty — none, or only empty, ordinary text blocks? Then
 * an entry counts as untouched, and a template replaces it instead of following it.
 */
export function areBlocksEmpty(blocks: readonly BlockInstance[]): boolean {
  return blocks.every(isTextBlockEmpty);
}

/** A text block without content — only empty paragraphs. In read mode it stays invisible. */
export function isTextBlockEmpty(block: BlockInstance): boolean {
  return block.type === TEXT_BLOCK_TYPE && EMPTY_TEXT_RE.test(block.html);
}

/** Append the template's tags (IDs) to a list — without duplicates. */
export function mergeTemplateTags(tags: readonly string[], added: readonly string[]): string[] {
  return [...new Set([...tags, ...added])];
}

/** Title and tags of an entry — what a template touches besides the blocks. */
export interface TemplateFields {
  title: string;
  tags: string[];
}

/**
 * Title and tags with the template: its title if the entry has none of its
 * own yet, its tags added.
 */
export function fieldsWithTemplate(
  fields: TemplateFields,
  template: Pick<Template, 'title' | 'tags'>,
): TemplateFields {
  return {
    title: !hasOwnTitle(fields.title) && template.title.trim() ? template.title.trim() : fields.title,
    tags: mergeTemplateTags(fields.tags, template.tags),
  };
}

/**
 * Title and tags without the template: the title becomes empty again if it is still
 * the template's; its tags are dropped — even one that the entry
 * already carried beforehand, except those in `keep` (a view's start tag).
 */
export function fieldsWithoutTemplate(
  fields: TemplateFields,
  template: Pick<Template, 'title' | 'tags'>,
  keep: readonly string[] = [],
): TemplateFields {
  const removed = new Set(template.tags.filter((tag) => !keep.includes(tag)));
  return {
    title: template.title.trim() && fields.title === template.title.trim() ? '' : fields.title,
    tags: fields.tags.filter((tag) => !removed.has(tag)),
  };
}
