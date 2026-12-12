import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { sigilDrawingProfile, type CanvasBackground } from '../editors/canvas';
import { parseDrawing } from '../../lib/blocks/paint';
import {
  shownSigilParts, sigilCharge, sigilPartBlock, sigilPartId, sigilTextKey, withSigilPart, type SigilPartName,
} from '../../lib/blocks/sigil';
import { serializeSigilCharge } from '../../lib/blocks/sigilCharge';
import { withBlockBackground } from '../../lib/blocks/toolkit';
import type { BlockInstance } from '../../lib/blocks/types';
import { imageSrc } from '../../lib/images';
import DrawingBlock from './DrawingBlock';
import { inkFor, INK_PALETTE } from './drawingInk';
import SigilCalc from './SigilCalc';
import SigilCharge from './SigilCharge';
import SigilConcealed from './SigilConcealed';
import { useBlockBackground } from './useBlockBackground';
import type { BlockViewProps } from './blockViews';

/** The brush's size to start with. */
const START_SIZE = 8;

/** What a part's view gets: its own block-shaped value and where its writes go. */
interface PartProps {
  value: BlockInstance;
  isEditing: boolean;
  /** Read-only even while editing: a loaded charge locks calculator and drawing. */
  locked: boolean;
  onChange: (next: BlockInstance) => void;
  /** Read mode: write at once; absent if the entry allows no change. */
  onPersist?: (next: BlockInstance) => void;
  background: CanvasBackground | null;
  /** The parts the block shows: what loading would hide. */
  shown: Record<SigilPartName, boolean>;
}

/** The drawing: the paint editor with its bar floating over the sheet while editing, the picture large while reading. */
function DrawingPart({ value, isEditing, locked, onChange, onPersist, background }: PartProps) {
  const { t } = useTranslation();
  const render = parseDrawing(value).render;
  return (
    <DrawingBlock
      block={value}
      isEditing={isEditing}
      onBlockChange={onChange}
      onPersist={onPersist}
      locked={locked}
      profile={sigilDrawingProfile}
      background={background}
      palette={INK_PALETTE}
      startColor={inkFor(background)}
      startSize={START_SIZE}
      toolbar="floating"
      readView={render ? <img src={imageSrc(render)} alt="" className="block-sigil-picture" /> : false}
      texts={{
        empty: t(sigilTextKey('emptyDrawing')),
        locked: t(sigilTextKey('locked')),
        saveFailed: t(sigilTextKey('saveFailed')),
        loadFailed: t(sigilTextKey('loadFailed')),
      }}
    />
  );
}

/** Each part's view. */
const PART_VIEWS: Record<SigilPartName, (props: PartProps) => ReactNode> = {
  calc: (p) => <SigilCalc value={p.value} isEditing={p.isEditing} locked={p.locked} onChange={p.onChange} />,
  drawing: (p) => <DrawingPart {...p} />,
  charge: (p) => <SigilCharge value={p.value} isEditing={p.isEditing} onChange={p.onChange} onPersist={p.onPersist} hides={{ calc: p.shown.calc, drawing: p.shown.drawing }} />,
};

/**
 * The sigil block, of one piece, without frame or headings: the parts the
 * block's settings switch on (`shownSigilParts`), each reading and writing
 * its own block-shaped value; what it writes goes back into the block
 * (`withSigilPart`) — while editing through `onBlockChange`, in read mode
 * (loading, a drawing saved late) through `onPersist`.
 *
 * Editing: the statement of intent with its letters, the drawing with its
 * bar floating over the sheet, then target date, lock and technique. Reading:
 * centred — the drawing large, the statement and the letters under it, then
 * "Load" and a quiet line with date and lock. The parts keep one order in the
 * tree in both modes (drawing, calculator, charge; editing moves the
 * calculator up with CSS), so the drawing stays mounted across Done and a
 * save still on its way lands.
 *
 * Loaded and concealing — the entry's effects say so for calculator and
 * drawing, in both modes — the block is one cover (`SigilConcealed`) with
 * "Unload". The drawing lies on the block's background, chosen with
 * "Background …" from the block's menu while editing (`useBlockBackground`).
 */
export default function SigilBlock({ block, isEditing, onBlockChange, onPersist, effects }: BlockViewProps) {
  const { t } = useTranslation();
  // Three parts and the background write into one block: two writes before
  // the next render (a drawing saved while typing the statement) must build
  // on each other, not both on the block of the last render.
  const latest = useRef(block);
  latest.current = block;
  const change = (next: BlockInstance) => {
    latest.current = next;
    onBlockChange(next);
  };
  const persist = onPersist && ((next: BlockInstance) => {
    latest.current = next;
    onPersist(next);
  });
  const { background, dialog } = useBlockBackground({
    block,
    isEditing,
    title: t(sigilTextKey('backgroundTitle')),
    onChange: (next) => change(withBlockBackground(latest.current, next)),
  });

  const shown = shownSigilParts(block);
  if (!shown.calc && !shown.drawing && !shown.charge) {
    return isEditing ? <p className="block-field-hint">{t(sigilTextKey('noParts'))}</p> : null;
  }

  const calcId = sigilPartId(block.id, 'calc');
  const drawingId = sigilPartId(block.id, 'drawing');
  const concealed = effects.concealed.has(calcId) || effects.concealed.has(drawingId);
  // A loaded sigil reads like read mode even while editing: its calculator is locked.
  const editLayout = isEditing && !effects.locked.has(calcId);
  // Unloading from the cover: an edit while editing, a write at once while reading.
  const commit = isEditing ? change : persist;
  const unload = commit && (() => {
    const part = sigilPartBlock(latest.current, 'charge');
    const { broken: _broken, ...charge } = sigilCharge(latest.current);
    commit(withSigilPart(latest.current, 'charge', serializeSigilCharge(part, { ...charge, loaded: false })));
  });

  const body = (part: SigilPartName) => {
    const merged = (next: BlockInstance) => withSigilPart(latest.current, part, next);
    return PART_VIEWS[part]({
      value: sigilPartBlock(block, part),
      isEditing,
      locked: effects.locked.has(sigilPartId(block.id, part)),
      onChange: (next) => change(merged(next)),
      onPersist: persist && ((next) => persist(merged(next))),
      background,
      shown,
    });
  };

  return (
    <div className={`block-sigil ${editLayout ? 'block-sigil--edit' : 'block-sigil--read'}`}>
      {concealed ? (
        <SigilConcealed
          key="cover"
          revealDate={effects.concealed.get(calcId) ?? effects.concealed.get(drawingId) ?? null}
          onUnload={unload}
        />
      ) : (<>
        {/* In `SIGIL_READ_ORDER`, the order the export follows too. */}
        {shown.drawing && <div key="drawing" className="block-sigil-drawing">{body('drawing')}</div>}
        {shown.calc && <div key="calc" className="block-sigil-calc-slot">{body('calc')}</div>}
        {shown.charge && <div key="charge" className="block-sigil-charge-slot">{body('charge')}</div>}
      </>)}
      {dialog}
    </div>
  );
}
