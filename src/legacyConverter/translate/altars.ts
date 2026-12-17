/**
 * Altars as entries of the "Altars" category (after v62's
 * `altarConversion.ts`): each under its own ID, an altar block — its items
 * where they stood, its background, at its resolution — and a text for its
 * notes. The library's pictures become pictures of "Images" under the altar
 * block's storage tag and a tag of their old altar category.
 */
import { createTextBlock } from '../../lib/blocks/blockHtml';
import { ALTAR_BLOCK_TYPE, createCanvasBlock, parseCanvasBlock, storedCanvasElement, withCanvasScene } from '../../lib/blocks/canvas';
import type { BlockInstance } from '../../lib/blocks/types';
import { escapeHtml } from '../../lib/internalLinkHtml';
import type { ModelImage, PictureResolver } from '../types';
import { altarCanvasBackground, DEFAULT_ALTAR_RESOLUTION, placementToElement, resolveResolutionPixels, type ItemPlacement } from './altarParts';
import { textParagraphs } from './content';
import { entryTitle, flag, num, str, strOrNull, type OldData, type OldRow } from './old';
import { ALTAR_LIBRARY_TAG, type Tags } from './tags';

export interface ConvertedAltar {
  id: string;
  title: string;
  icon: string | null;
  created_at: string;
  updated_at: string;
  blocks: BlockInstance[];
}

/** The title 0.1.x gave the altar it made for placements without one (v4). */
const PRIMARY_ALTAR_TITLE = 'Primary Altar';

/** The IDs of the converted content, fixed by the altar's. */
function altarBlockIds(altarId: string): { altar: string; notes: string } {
  return { altar: `altar-${altarId}`.slice(0, 64), notes: `notes-${altarId}`.slice(0, 64) };
}

export async function convertAltars(
  old: OldData,
  pictures: PictureResolver,
  tags: Tags,
  newId: () => string,
  now: string,
): Promise<{ altars: ConvertedAltar[]; images: ModelImage[] }> {
  // The library's pictures as stored names; an item without one shows its emoji.
  const itemById = new Map<string, OldRow>();
  const itemFile = new Map<string, string | null>();
  await Promise.all(old.altarItems.map(async (item) => {
    const id = str(item.id);
    if (!id) return;
    itemById.set(id, item);
    const raw = str(item.image_data);
    itemFile.set(id, raw ? await pictures.picture(raw) : null);
  }));

  // An item's altar category: by ID, else by name (v22/v23 stored the name), else "Other".
  const categoryOf = (item: OldRow): OldRow | undefined => {
    const ref = str(item.category);
    return old.altarCategories.find((c) => str(c.id) === ref) ?? old.altarCategories.find((c) => str(c.name) === ref);
  };

  // "Images": one row per file, in the items' order.
  const images: ModelImage[] = [];
  const byFile = new Set<string>();
  for (const item of old.altarItems) {
    const id = str(item.id);
    const file = itemFile.get(id);
    if (!file || byFile.has(file)) continue;
    byFile.add(file);
    const category = categoryOf(item);
    const imageTags = [tags.named(ALTAR_LIBRARY_TAG.name)];
    // "Other" goes nowhere, as it does for the other categories.
    if (category && str(category.id) !== 'other' && str(category.name).trim()) imageTags.push(tags.named(str(category.name)));
    const created = str(item.created_at) || now;
    images.push({
      id,
      file,
      name: str(item.name).trim(),
      note: str(item.note),
      created_at: created,
      updated_at: str(item.updated_at) || created,
      deleted_at: strOrNull(item.deleted_at),
      tags: [...new Set(imageTags)],
    });
  }

  // Placements without an altar (the v4 damage of 0.1.0–0.1.2) go to the
  // first altar; without any, to one made for them, as normalizeSchema did.
  // So do the daily intentions and the emoji items when every altar was
  // deleted (0.1.3.6 allowed that): they go into the notes of the first.
  const altars = [...old.altars];
  const altarIds = new Set(altars.map((a) => str(a.id)));
  const homeless = old.altarPlacements.filter((p) => !altarIds.has(str(p.altar_id)) && itemById.has(str(p.item_id)));
  const forNotes = old.altarIntentions.some((row) => str(row.text).trim())
    || old.altarItems.some((item) => !itemFile.get(str(item.id)));
  if ((homeless.length > 0 || forNotes) && altars.length === 0) {
    const latest = old.altarIntentions[old.altarIntentions.length - 1];
    altars.push({ id: newId(), title: PRIMARY_ALTAR_TITLE, intention: str(latest?.text), created_at: now, updated_at: now });
  }
  const firstAltarId = altars.length ? str(altars[0].id) : null;
  const placedOn = (p: OldRow) => (altarIds.has(str(p.altar_id)) ? str(p.altar_id) : firstAltarId);

  const placedItems = new Set<string>();
  const out: ConvertedAltar[] = [];
  for (const altar of altars) {
    const id = str(altar.id);
    if (!id) continue;
    const { w: width, h: height } = resolveResolutionPixels(str(altar.resolution) || DEFAULT_ALTAR_RESOLUTION);
    const elements = old.altarPlacements
      .filter((p) => placedOn(p) === id && itemById.has(str(p.item_id)))
      .map((p) => {
        const item = itemById.get(str(p.item_id))!;
        placedItems.add(str(p.item_id));
        const placement: ItemPlacement = {
          id: str(p.id),
          emoji: str(item.emoji) || '✨',
          file: itemFile.get(str(p.item_id)) ?? null,
          x: num(p.x, 50),
          y: num(p.y, 50),
          z: Math.round(num(p.z_index, 0)),
          width: num(p.width, 8),
          height: num(p.height, 8),
          rotation: num(p.rotation, 0),
          opacity: num(p.opacity, 1),
          locked: flag(p.locked),
          hidden: flag(p.hidden),
        };
        return storedCanvasElement(placementToElement(placement, width, height));
      });

    const rawBackground = str(altar.background_image_data);
    const backgroundFile = rawBackground ? await pictures.picture(rawBackground) : null;
    const background = altarCanvasBackground({
      preset: str(altar.background_preset) || 'midnight',
      image: backgroundFile,
      overlay: altar.background_overlay == null ? null : num(altar.background_overlay, 0.2),
      overlayColor: strOrNull(altar.background_overlay_color),
    });

    const ids = altarBlockIds(id);
    const block: BlockInstance = { ...createCanvasBlock(ALTAR_BLOCK_TYPE), id: ids.altar };
    const altarBlock = withCanvasScene(block, {
      ...parseCanvasBlock(block).scene,
      width,
      height,
      elements,
      background,
      guides: [],
      guidesLocked: false,
    }, null);

    const icon = str(altar.icon_data);
    const created = str(altar.created_at) || now;
    out.push({
      id,
      title: entryTitle(altar.title),
      icon: icon ? await pictures.icon(icon) : null,
      created_at: created,
      updated_at: str(altar.updated_at) || created,
      blocks: [altarBlock, { ...createTextBlock(textParagraphs(str(altar.intention))), id: ids.notes }],
    });
  }

  // The first altar's notes take what has no altar of its own: the daily
  // intentions of old ("date — text"), and the library's emoji items that
  // stand on no altar, as a list. One was made for them above if there was none.
  const first = out[0];
  if (first) {
    const intentions = old.altarIntentions
      .filter((row) => str(row.text).trim())
      .map((row) => `<p>${escapeHtml(`${str(row.date)} — ${str(row.text)}`)}</p>`)
      .join('');
    const unplaced = old.altarItems
      .filter((item) => !placedItems.has(str(item.id)) && !itemFile.get(str(item.id)))
      .map((item) => {
        const note = str(item.note).trim();
        const line = [str(item.emoji), str(item.name).trim()].filter(Boolean).join(' ') + (note ? ` — ${note}` : '');
        return `<li><p>${escapeHtml(line)}</p></li>`;
      })
      .join('');
    const added = intentions + (unplaced ? `<ul>${unplaced}</ul>` : '');
    if (added) {
      // The notes by their ID, not their place among the blocks.
      const at = first.blocks.findIndex((b) => b.id === altarBlockIds(first.id).notes);
      const notes = first.blocks[at];
      first.blocks[at] = { ...notes, html: notes.html + added };
    }
  }
  return { altars: out, images };
}
