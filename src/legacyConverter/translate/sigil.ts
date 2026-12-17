/**
 * An operation's (or creation's) sigil columns as a sigil block, written
 * straight in today's form: calculator, drawing and charge.
 */
import { createSigilBlock, sigilPartBlock, withSigilPart } from '../../lib/blocks/sigil';
import { implementedIn, letterList, serializeSigilCalc } from '../../lib/blocks/sigilCalc';
import { serializeSigilCharge } from '../../lib/blocks/sigilCharge';
import { withDrawingImage } from '../../lib/blocks/paint';
import { BLOCK_ATTR, type BlockInstance } from '../../lib/blocks/types';
import { SIGIL_CATEGORY_ID } from '../../lib/schema';
import type { PictureResolver } from '../types';
import { chipHtml, type ChipTarget } from './content';
import { flag, str, stringList, type OldRow } from './old';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;

/** Whether the row has a sigil: the category "Sigils", or any sigil column set. */
export function hasSigil(row: OldRow, categoryId: string | null): boolean {
  return categoryId === SIGIL_CATEGORY_ID
    || !!str(row.drawing_data)
    || !!str(row.intention_text).trim()
    || stringList(row.letter_bank).length > 0
    || flag(row.is_loaded)
    || !!str(row.target_reveal_date)
    || !!str(row.charging_technique_wiki_id);
}

export async function sigilBlock(
  row: OldRow,
  pictures: PictureResolver,
  technique: (id: string) => ChipTarget | undefined,
): Promise<BlockInstance> {
  let block = createSigilBlock();

  const letters = letterList(stringList(row.letter_bank));
  block = withSigilPart(block, 'calc', serializeSigilCalc(sigilPartBlock(block, 'calc'), {
    intention: str(row.intention_text),
    letters,
    implemented: implementedIn(letters, letterList(stringList(row.implemented_letters))),
  }));

  const drawing = str(row.drawing_data);
  const file = drawing ? await pictures.picture(drawing) : null;
  if (file) block = withSigilPart(block, 'drawing', withDrawingImage(sigilPartBlock(block, 'drawing'), file));

  const loaded = flag(row.is_loaded);
  const reveal = str(row.target_reveal_date);
  const target = str(row.charging_technique_wiki_id) ? technique(str(row.charging_technique_wiki_id)) : undefined;
  block = withSigilPart(block, 'charge', serializeSigilCharge(sigilPartBlock(block, 'charge'), {
    loaded,
    revealDate: ISO_DAY.test(reveal) ? reveal.slice(0, 10) : null,
    lock: 'entry',
    technique: target ? chipHtml(target) : null,
  }));

  // "Show sigil" off: the drawing goes out of sight, as it was — unless the
  // sigil is loaded, whose charge always shows.
  if (row.show_sigil != null && !flag(row.show_sigil) && !loaded) {
    block = { ...block, attrs: { ...block.attrs, [BLOCK_ATTR.settings]: JSON.stringify({ calc: true, drawing: false, charge: true }) } };
  }
  return block;
}
