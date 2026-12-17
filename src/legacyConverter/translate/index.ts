/**
 * The translation: a 0.1.x database at 0.1.3.6's schema (v31) as a model in
 * today's terms (`Documentation/architecture/converter.md`). Reads the old tables only, writes
 * nothing; the pictures it meets are registered with `pictures`.
 *
 * `language` picks the names the conversion writes (old built-in categories,
 * the status block, "Mood" …) from the frozen tables of 0.1.3.6
 * (`strings.ts`); English for any language that release did not have.
 */
import { createTextBlock, neutralizeSectionTags, parseBlocks } from '../../lib/blocks/blockHtml';
import { definitionToRow } from '../../lib/blocks/definitions';
import { createMoonBlock } from '../../lib/blocks/moon';
import { TEXT_BLOCK_TYPE, type BlockInstance } from '../../lib/blocks/types';
import { ALTAR_CATEGORY_ID, JOURNAL_CATEGORY_ID, SIGIL_CATEGORY_ID, storedImageName } from '../../lib/schema';
import { isLegacyEmoji } from '../pictures';
import type { Model, ModelEntry, ModelTask, ModelTaskLink, PictureResolver, Sql } from '../types';
import { convertAltars } from './altars';
import { buildCategories, type CategoryTable } from './categories';
import { chipHtml, rewriteContent, textParagraphs, type ChipTarget } from './content';
import { choiceField, fieldsBlock, hasStatus, propertyFields, statusBlock, statusDefinition, type FieldSpec } from './fields';
import { entryTitle, flag, num, readOld, str, strOrNull, stringList, type OldRow } from './old';
import { routineTemplates } from './routines';
import { hasSigil, sigilBlock } from './sigil';
import { legacyStrings } from './strings';
import { buildTags } from './tags';

type Source = 'journal' | 'wiki' | 'operation' | 'creation' | 'altar';

/** An entry before its blocks: what links to it need to know. */
interface Shell {
  id: string;
  source: Source;
  row: OldRow;
  title: string;
  /** The title as 0.1.x had it — what a chip to the entry shows until the app reads the live one. */
  oldTitle: string;
  category_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  tags: string[];
  entry_number: number;
}

/** The three journal fields of old, in the order they stood in the sidebar; the key is also their wiki category's ID. */
const JOURNAL_FIELDS = [
  { key: 'paradigm', emoji: '🌀' },
  { key: 'bannung', emoji: '🚫' },
  { key: 'meditation', emoji: '🧘' },
] as const;

const CUSTOM_PROPERTY_TYPES: Record<Source, readonly string[]> = {
  journal: ['journal'],
  wiki: ['wiki'],
  operation: ['operation'],
  creation: ['creation', 'operation'],
  altar: ['altar'],
};

export async function translate(oldDb: Sql, pictures: PictureResolver, language: string): Promise<Model> {
  const old = await readOld(oldDb);
  const strings = legacyStrings(language);
  const now = new Date().toISOString();
  const newId = () => crypto.randomUUID();
  const categories = buildCategories(old, strings);
  const tags = buildTags(old, newId);

  // ── Shells: every entry under its own ID; an ID in two tables: the first wins ──
  const shells: Shell[] = [];
  const shellById = new Map<string, Shell>();
  const addShell = (source: Source, row: OldRow, category_id: string | null) => {
    const id = str(row.id);
    if (!id || shellById.has(id)) return;
    const created = str(row.created_at) || now;
    const shell: Shell = {
      id,
      source,
      row,
      title: entryTitle(row.title),
      oldTitle: str(row.title),
      category_id,
      created_at: created,
      updated_at: str(row.updated_at) || created,
      deleted_at: strOrNull(row.deleted_at),
      tags: source === 'altar' ? [] : tags.forRow(id, row.tags),
      entry_number: 0,
    };
    shells.push(shell);
    shellById.set(id, shell);
  };
  for (const row of old.journal) addShell('journal', row, JOURNAL_CATEGORY_ID);
  for (const row of old.wiki) addShell('wiki', row, categories.of('wiki', row.category));
  for (const row of old.operations) addShell('operation', row, categories.of('operation', row.category_id));
  for (const row of old.creations) addShell('creation', row, SIGIL_CATEGORY_ID);

  const { altars, images } = await convertAltars(old, pictures, tags, newId, now);
  for (const altar of altars) {
    addShell('altar', { id: altar.id, title: altar.title, created_at: altar.created_at, updated_at: altar.updated_at }, ALTAR_CATEGORY_ID);
  }
  const altarById = new Map(altars.map((a) => [a.id, a]));

  // Numbered afresh: the old numbers were per table and collide.
  [...shells]
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .forEach((shell, i) => { shell.entry_number = i + 1; });

  // ── What links need ──
  const tableOf = (shell: Shell): CategoryTable | null => (shell.source === 'wiki' ? 'wiki' : shell.source === 'operation' ? 'operation' : null);
  const oldCategoryOf = (shell: Shell) => (shell.source === 'wiki' ? shell.row.category : shell.row.category_id);
  const chipOf = (shell: Shell): ChipTarget => {
    const table = tableOf(shell);
    const own = str(shell.row.icon);
    const icon = own && isLegacyEmoji(own) ? own : (table && categories.shown(table, oldCategoryOf(shell))?.emoji) || null;
    return { id: shell.id, label: shell.oldTitle || shell.title, icon, number: shell.entry_number };
  };
  const lookup = (id: string) => {
    const shell = shellById.get(id);
    return shell && chipOf(shell);
  };
  /** A live entry of that old kind: the old fields and routines linked only those. */
  const liveTarget = (kind: 'wiki' | 'operation', id: string) => {
    const shell = shellById.get(id);
    if (!shell || shell.deleted_at || shell.source !== kind) return undefined;
    return { shell, chip: chipOf(shell), heading: categories.shown(kind, oldCategoryOf(shell))?.label ?? '' };
  };

  // ── Custom properties by entry ──
  const propertiesOf = new Map<string, OldRow[]>();
  for (const row of old.customProperties) {
    const key = `${str(row.entry_type)}:${str(row.entry_id)}`;
    const list = propertiesOf.get(key) ?? [];
    list.push(row);
    propertiesOf.set(key, list);
  }
  const properties = (shell: Shell) => CUSTOM_PROPERTY_TYPES[shell.source].flatMap((type) => propertiesOf.get(`${type}:${shell.id}`) ?? []);

  // ── Blocks ──
  const status = statusDefinition(strings, now);
  let statusUsed = false;

  /**
   * What the old journal sidebar showed: paradigm, banishing, meditation and
   * its duration, the linked operations and articles — a link per article,
   * a flag without one as the word the old chip showed.
   */
  const journalFields = (row: OldRow): FieldSpec[] => {
    const out: FieldSpec[] = [];
    const flags: Record<(typeof JOURNAL_FIELDS)[number]['key'], { id: string; active: boolean }> = {
      paradigm: { id: str(row.paradigm_id), active: !!str(row.paradigm_id) },
      bannung: { id: str(row.bannung_type_wiki_id), active: flag(row.is_bannung) || !!str(row.bannung_type_wiki_id) },
      meditation: { id: str(row.meditation_type_wiki_id), active: flag(row.is_meditation) || !!str(row.meditation_type_wiki_id) },
    };
    for (const { key, emoji } of JOURNAL_FIELDS) {
      const { id, active } = flags[key];
      if (!active) continue;
      const label = strings.fields[key];
      const target = id ? liveTarget('wiki', id) : undefined;
      if (target) out.push({ kind: 'link', label, slot: chipHtml(target.chip) });
      else if (!id) {
        // A flag without an article: the old chip showed its category's word.
        const cat = categories.shown('wiki', key);
        const word = `${cat?.emoji || emoji} ${cat?.label || strings.wikiCategories[key]}`;
        out.push(choiceField(label, [word], 0));
      }
      // An article that is gone drops the field, as the old chip did.
      if (key === 'meditation' && row.meditation_duration != null && str(row.meditation_duration).trim()) {
        const minutes = Number(row.meditation_duration);
        out.push(Number.isFinite(minutes)
          ? { kind: 'number', label: strings.fields.duration, value: minutes }
          : { kind: 'shorttext', label: strings.fields.duration, value: str(row.meditation_duration) });
      }
    }
    for (const [kind, column, label] of [
      ['operation', 'linked_operation_ids', strings.fields.operations],
      ['wiki', 'linked_wiki_ids', strings.fields.wiki],
    ] as const) {
      const seen = new Set<string>();
      for (const id of stringList(row[column])) {
        const target = liveTarget(kind, id);
        // The old list left out paradigms: they had their own field.
        if (!target || seen.has(target.shell.id) || (kind === 'wiki' && str(target.shell.row.category) === 'paradigm')) continue;
        seen.add(target.shell.id);
        out.push({ kind: 'link', label, slot: chipHtml(target.chip) });
      }
    }
    return out;
  };

  const textBlocks = (html: string): BlockInstance[] => parseBlocks(neutralizeSectionTags(html));

  const blocksOf = async (shell: Shell): Promise<BlockInstance[]> => {
    const { row } = shell;
    if (shell.source === 'altar') return altarById.get(shell.id)!.blocks;
    const blocks: BlockInstance[] = [];
    const content = await rewriteContent(str(row.content), pictures, lookup);
    // What the old sidebar showed comes first (decided): the status, then one
    // fields block; then the moon or sigil block, then the text.
    if (shell.source === 'operation' && hasStatus(row)) {
      blocks.push(statusBlock(row, status, strings));
      statusUsed = true;
    }
    const fields: FieldSpec[] = [];
    if (shell.source === 'journal') {
      if (str(row.mood).trim()) fields.push({ kind: 'shorttext', label: strings.mood, value: str(row.mood).trim() });
      fields.push(...journalFields(row));
    }
    const notes = shell.source === 'operation' || shell.source === 'creation' ? textParagraphs(str(row.description)) : '';
    if (notes) fields.push({ kind: 'text', label: strings.fields.notes, slot: notes });
    fields.push(...propertyFields(properties(shell), strings));
    const props = fieldsBlock(fields, strings);
    if (props) blocks.push(props);
    if (shell.source === 'journal') {
      // The moon only where the old entry showed one: 0.1.x kept a phase per entry.
      if (str(row.moon_phase).trim()) blocks.push(createMoonBlock());
    } else if (shell.source !== 'wiki' && (shell.source === 'creation' || hasSigil(row, shell.category_id))) {
      // The old dropdown offered only live articles of "Sigil Charging": another one showed as none.
      blocks.push(await sigilBlock(row, pictures, (id) => {
        const target = liveTarget('wiki', id);
        return target && str(target.shell.row.category) === 'sigil_charging' ? target.chip : undefined;
      }));
    }
    blocks.push(...textBlocks(content));
    // Every entry has a text to write in, as every template gives one.
    if (!blocks.some((b) => b.type === TEXT_BLOCK_TYPE)) blocks.push(createTextBlock());
    return blocks;
  };

  const pictureOrName = async (raw: unknown): Promise<string | null> => {
    const ref = str(raw);
    if (!ref) return null;
    return (await pictures.picture(ref)) ?? storedImageName(ref);
  };

  /** An operation of the old "Sigils" category: 0.1.x opened it in the sigil view. */
  const isOldSigilView = (shell: Shell) => shell.source === 'operation' && str(shell.row.category_id) === 'sigils';

  // All at once: the pictures every entry names are asked for in one go.
  const entries: ModelEntry[] = await Promise.all(shells.map(async (shell): Promise<ModelEntry> => {
    const { row } = shell;
    const hasOwnIcon = shell.source === 'wiki' || shell.source === 'operation';
    const icon = shell.source === 'altar'
      ? altarById.get(shell.id)!.icon
      : hasOwnIcon && str(row.icon) ? await pictures.icon(str(row.icon)) : null;
    return {
      id: shell.id,
      title: shell.title,
      category_id: shell.category_id,
      entry_number: shell.entry_number,
      icon,
      // A sigil's old view showed no cover image.
      cover_image: hasOwnIcon && !isOldSigilView(shell) ? await pictureOrName(row.cover_image) : null,
      created_at: shell.created_at,
      updated_at: shell.updated_at,
      deleted_at: shell.deleted_at,
      tags: shell.tags,
      blocks: await blocksOf(shell),
    };
  }));

  // ── Templates, tasks ──
  const templates = routineTemplates(old.routines, (kind, id) => liveTarget(kind, id), tags);

  const taskIds = new Set(old.tasks.map((t) => str(t.id)).filter(Boolean));
  const tasks: ModelTask[] = old.tasks.filter((t) => str(t.id)).map((t) => {
    const created = str(t.created_at) || now;
    return {
      id: str(t.id),
      title: str(t.title),
      category_id: categories.of('task', t.category_id),
      parent_task_id: taskIds.has(str(t.parent_task_id)) && str(t.parent_task_id) !== str(t.id) ? str(t.parent_task_id) : null,
      priority: str(t.priority) || 'medium',
      completed: flag(t.completed) ? 1 : 0,
      completed_at: strOrNull(t.completed_at),
      sort_order: num(t.sort_order, 0),
      description: textParagraphs(str(t.description)),
      due_date: strOrNull(t.due_date),
      created_at: created,
      updated_at: str(t.updated_at) || created,
      deleted_at: strOrNull(t.deleted_at),
      // `tasks.tags` was never shown or set by any 0.1.x screen.
      tags: [],
    };
  });

  const taskLinks: ModelTaskLink[] = [];
  const linkSeen = new Set<string>();
  for (const link of old.taskLinks) {
    const taskId = str(link.task_id);
    const targetId = str(link.target_id);
    const key = `${taskId}:${targetId}`;
    if (!taskIds.has(taskId) || !shellById.has(targetId) || linkSeen.has(key)) continue;
    linkSeen.add(key);
    taskLinks.push({ id: str(link.id) || newId(), task_id: taskId, target_id: targetId, target_type: 'entry' });
  }

  return {
    categories: categories.rows,
    // Read last: the conversion makes tags as it meets their names.
    tags: tags.rows,
    entries,
    templates,
    tasks,
    taskLinks,
    images,
    blockDefinitions: statusUsed ? [definitionToRow(status)] : [],
  };
}
