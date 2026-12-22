/**
 * The model as the manifest of an `.emerald` (kind `items`): what
 * an old single-entry file becomes, imported then into the open vault like
 * any current file. Built like `writeEmeraldFile` builds one, from the model
 * instead of the stores.
 */
import { serializeBlocks } from '../../lib/blocks/blockHtml';
import { toBlockRow } from '../../lib/blocks/blockRows';
import type { BlockInstance } from '../../lib/blocks/types';
import { extractInternalLinks } from '../../lib/internalLinkHtml';
import {
  EMERALD_FORMAT_VERSION, manifestBlockTags, manifestCategoryOf, parseManifest,
  type EmeraldManifest, type ManifestBlock, type ManifestItem, type ManifestLink,
} from '../../lib/emerald/manifest';
import type { Model } from '../types';

function manifestBlocks(blocks: readonly BlockInstance[]): ManifestBlock[] {
  return blocks.map((block) => {
    const { text: _text, ...row } = toBlockRow(block);
    return row;
  });
}

export function buildItemsManifest(model: Model): EmeraldManifest {
  const categoryById = new Map(model.categories.map((c) => [c.id, c]));
  const liveTag = new Map(model.tags.filter((t) => !t.deleted_at).map((t) => [t.id, t.name]));
  const tagNames = (ids: readonly string[]) => ids.map((id) => liveTag.get(id)).filter((n): n is string => !!n);
  const titleById = new Map(model.entries.map((e) => [e.id, e.title]));

  const items: ManifestItem[] = [];
  const contents: string[] = [];
  for (const entry of model.entries) {
    const category = entry.category_id ? categoryById.get(entry.category_id) : undefined;
    items.push({
      kind: 'entry',
      id: entry.id,
      title: entry.title,
      number: entry.entry_number,
      createdAt: entry.created_at,
      updatedAt: entry.updated_at,
      icon: entry.icon ?? '',
      // A built-in or starter is found by its ID in every vault, any other by this name.
      category: category ? manifestCategoryOf(category, category.name) : null,
      tags: tagNames(entry.tags),
      blocks: manifestBlocks(entry.blocks),
    });
    contents.push(serializeBlocks(entry.blocks));
  }
  for (const template of model.templates) {
    items.push({
      kind: 'template',
      id: template.id,
      name: template.name,
      title: template.title,
      createdAt: template.created_at,
      updatedAt: template.updated_at,
      icon: template.icon,
      tags: tagNames(template.tags),
      // 0.1.x routines had none.
      tasks: [],
      blocks: manifestBlocks(template.blocks),
    });
    contents.push(serializeBlocks(template.blocks));
  }

  // Every chip's target with its title, as `collectContentLinks` gives it — the title from the model, else the chip's own.
  const links: ManifestLink[] = [];
  const seen = new Set<string>();
  for (const content of contents) {
    for (const link of extractInternalLinks(content)) {
      const kind = link.targetKind === 'task' ? 'task' : 'entry';
      const key = `${kind}:${link.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({ id: link.id, kind, title: (kind === 'entry' && titleById.get(link.id)) || link.label });
    }
  }

  const manifest: EmeraldManifest = {
    format: 'emerald',
    version: EMERALD_FORMAT_VERSION,
    kind: 'items',
    exportedAt: new Date().toISOString(),
    items,
    links,
    omittedImages: [],
    blockDefinitions: model.blockDefinitions,
    images: model.images.map((image) => ({ file: image.file, name: image.name, note: image.note, tags: tagNames(image.tags) })),
    blockTags: manifestBlockTags(contents, (id) => liveTag.get(id)),
    blockCategories: [],
  };
  // What the import will read first: a file it would refuse is a fault of the conversion.
  const problem = parseManifest(JSON.stringify(manifest));
  if (typeof problem === 'string') throw new Error(`converted file refused by the import: ${problem}`);
  return manifest;
}
