/**
 * Routines as templates (after the history's
 * `migrateRoutinesToTemplates.ts`): same ID, name, emoji as icon, the
 * Markdown text as HTML — raw HTML escaped, links and images only with
 * http/https/mailto — and a link block per linked operation and wiki article.
 */
import { Marked } from 'marked';
import { DEFAULT_TEMPLATE_ICON, isTemplateId } from '../../lib/blocks/templates';
import { parseBlocks, neutralizeSectionTags } from '../../lib/blocks/blockHtml';
import { escapeHtml } from '../../lib/internalLinkHtml';
import type { ModelTemplate } from '../types';
import { linkBlockHtml, type ChipTarget } from './content';
import { str, stringList, type OldRow } from './old';
import type { Tags } from './tags';

const SAFE_URL_RE = /^(?:https?:|mailto:)/i;

/** Markdown as inserting a routine rendered it, without raw HTML and foreign link schemes. */
const markdown = new Marked({
  async: false,
  renderer: {
    html({ text }) {
      return escapeHtml(text);
    },
    link({ href, text }) {
      return SAFE_URL_RE.test(href) ? false : escapeHtml(text);
    },
    image({ href, text }) {
      return SAFE_URL_RE.test(href) ? false : escapeHtml(text);
    },
  },
});

/** A link target of a routine, with the heading of its block. */
export type RoutineTarget = (kind: 'operation' | 'wiki', id: string) => { chip: ChipTarget; heading: string } | undefined;

export function routineTemplates(routines: readonly OldRow[], target: RoutineTarget, tags: Tags): ModelTemplate[] {
  const out: ModelTemplate[] = [];
  for (const routine of routines) {
    const id = str(routine.id);
    if (!isTemplateId(id)) continue;
    const source = str(routine.content);
    const body = source.trim() ? (markdown.parse(source) as string) : '';
    let links = '';
    let separator = body !== '';
    for (const [kind, column] of [['operation', 'operation_ids'], ['wiki', 'wiki_ids']] as const) {
      for (const targetId of stringList(routine[column])) {
        const found = target(kind, targetId);
        if (!found) continue; // Deleted, or in the trash.
        links += linkBlockHtml(found.chip, found.heading, { separator });
        separator = true;
      }
    }
    const created = str(routine.created_at);
    out.push({
      id,
      name: str(routine.name),
      icon: str(routine.emoji) || DEFAULT_TEMPLATE_ICON,
      title: '',
      sort_order: out.length,
      created_at: created,
      updated_at: str(routine.updated_at) || created,
      tags: tags.forRow(id, routine.tags),
      blocks: parseBlocks(neutralizeSectionTags(body + links)),
    });
  }
  return out;
}
