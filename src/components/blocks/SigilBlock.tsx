import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { sigilDrawingProfile, type CanvasBackground } from '../editors/canvas';
import {
  shownSigilPartList, shownSigilParts, sigilCharge, sigilPartBlock, sigilPartId, sigilPartLabelKey, sigilTextKey, withSigilPart,
  type SigilPartName,
} from '../../lib/blocks/sigil';
import { withBlockBackground } from '../../lib/blocks/toolkit';
import { blockDisplayOf } from '../../lib/blocks/display';
import { FIGURE_VIEWS } from '../../lib/blocks/figureDisplay';
import type { BlockInstance } from '../../lib/blocks/types';
import DrawingBlock from './DrawingBlock';
import { inkFor, INK_PALETTE } from './drawingInk';
import { parseDrawing } from '../../lib/blocks/paint';
import BlockFieldRow, { BlockFields } from './BlockFieldRow';
import SigilCalc, { SigilCalcValues } from './SigilCalc';
import SigilCharge, { SigilChargeActions, SigilChargeValues } from './SigilCharge';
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
  /** Choosing the background in the drawing's bar. */
  onBackgroundChange: (background: CanvasBackground | null) => void;
}

/** The drawing: the paint editor while editing, its stored picture while reading. */
function DrawingPart({ value, isEditing, locked, onChange, onPersist, background, onBackgroundChange }: PartProps) {
  const { t } = useTranslation();
  return (
    <DrawingBlock
      block={value}
      isEditing={isEditing}
      onBlockChange={onChange}
      onPersist={onPersist}
      locked={locked}
      profile={sigilDrawingProfile}
      background={background}
      onBackgroundChange={onBackgroundChange}
      palette={INK_PALETTE}
      startColor={inkFor(background)}
      startSize={START_SIZE}
      texts={{
        empty: t(sigilTextKey('emptyDrawing')),
        locked: t(sigilTextKey('locked')),
        saveFailed: t(sigilTextKey('saveFailed')),
        loadFailed: t(sigilTextKey('loadFailed')),
      }}
    />
  );
}

/**
 * "The picture alone": the drawing — and a loaded charge with it, which must
 * stay where it can be unloaded (`shownSigilParts`). A sigil without a
 * drawing switched on reads in full.
 */
function pictureParts(parts: SigilPartName[], loaded: boolean): SigilPartName[] {
  if (!parts.includes('drawing')) return parts;
  return parts.filter((part) => part === 'drawing' || (part === 'charge' && loaded));
}

/** Each part's view. */
const PART_VIEWS: Record<SigilPartName, (props: PartProps) => ReactNode> = {
  calc: (p) => <SigilCalc value={p.value} isEditing={p.isEditing} locked={p.locked} onChange={p.onChange} />,
  drawing: (p) => <DrawingPart {...p} />,
  // Only while editing: reading, the charge's values and actions stand among the sigil's values.
  charge: (p) => <SigilCharge value={p.value} onChange={p.onChange} />,
};

/**
 * The sigil block: calculator, drawing and charge, as the block's settings
 * switch them on (`shownSigilParts`) — while editing each under its own
 * heading; while reading the drawing at the left and the parts' values beside
 * it, in the form every block's values take. Read in the view "the picture alone"
 * (`FIGURE_VIEWS`) it shows the drawing only, where it has one (and a loaded
 * charge, to unload it). Each
 * part reads and writes its own block-shaped value; what it writes goes back
 * into the block (`withSigilPart`) — while editing through `onBlockChange`,
 * in read mode (charging, a drawing saved late) through `onPersist`.
 *
 * The drawing lies on the block's background, chosen with the canvas
 * editor's background button at the end of the drawing's bar while editing
 * (`DrawingBlock`'s `onBackgroundChange`; `useBlockBackground` parses it);
 * its stored picture carries it.
 *
 * What the charge does — lock and conceal calculator and drawing — the view
 * reads from the entry's effects like every other view, by the part's ID: a
 * concealed part shows `SigilConcealed` in its place, in both modes — while
 * reading once for all concealed parts, above the values.
 */
export default function SigilBlock({ block, isEditing, onBlockChange, onPersist, effects }: BlockViewProps) {
  const { t } = useTranslation();
  // Three parts and the background write into one block: two writes before
  // the next render (a drawing saved while typing in the calculator) must
  // build on each other, not both on the block of the last render.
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
  const background = useBlockBackground(block);
  const changeBackground = (next: CanvasBackground | null) => change(withBlockBackground(latest.current, next));

  const shownParts = shownSigilPartList(block);
  const pictureView = !isEditing && blockDisplayOf(block).view === FIGURE_VIEWS.picture;
  const parts = pictureView ? pictureParts(shownParts, sigilCharge(block).loaded) : shownParts;
  if (parts.length === 0) {
    return isEditing ? <p className="block-field-hint">{t(sigilTextKey('noParts'))}</p> : null;
  }
  const shown = shownSigilParts(block);
  const concealed = (part: SigilPartName) => effects.concealed.has(sigilPartId(block.id, part));

  const body = (part: SigilPartName) => {
    const id = sigilPartId(block.id, part);
    // Concealed in both modes: otherwise "Edit" (lock "only this sigil") would show it early.
    if (concealed(part)) return <SigilConcealed revealDate={effects.concealed.get(id) ?? null} />;
    const merged = (next: BlockInstance) => withSigilPart(latest.current, part, next);
    return PART_VIEWS[part]({
      value: sigilPartBlock(block, part),
      isEditing,
      locked: effects.locked.has(id),
      onChange: (next) => change(merged(next)),
      onPersist: persist && ((next) => persist(merged(next))),
      background,
      onBackgroundChange: changeBackground,
    });
  };

  // One shape for a part in both modes — keyed by part, a heading slot, then
  // its body — in one keyed list in the root's first slot: so the same
  // `DrawingBlock` goes on from editing to reading and a save on its way
  // after Done still lands.
  const partSlot = (part: SigilPartName, className: string, heading: ReactNode) => (
    <div key={part} className={className}>{heading}{body(part)}</div>
  );
  if (isEditing) {
    return (
      <div className="block-sigil">
        {parts.map((part) => partSlot(part, 'block-sigil-part', <div className="label-xs">{t(sigilPartLabelKey(part))}</div>))}
      </div>
    );
  }

  // Reading: the drawing at the left, the values beside it in the shared form
  // (`BlockFields`) — the calculator's, "Drawing: none yet" where it is still
  // empty, the charge's, then the timer in a line of its own and "Load sigil"
  // under it. The drawing stays mounted where it is shown and not concealed,
  // empty or not, since a save after Done may still bring its picture.
  const drawingShown = parts.includes('drawing') && !concealed('drawing');
  const hasPicture = drawingShown && parseDrawing(sigilPartBlock(block, 'drawing')).render !== null;
  const calcShown = parts.includes('calc') && !concealed('calc');
  const chargeShown = parts.includes('charge');
  const concealedPart = parts.find((part) => part !== 'charge' && concealed(part));
  const charge = sigilPartBlock(block, 'charge');
  const persistCharge = persist && ((next: BlockInstance) => persist(withSigilPart(latest.current, 'charge', next)));
  const values = (
    <>
      {calcShown && <SigilCalcValues value={sigilPartBlock(block, 'calc')} />}
      {drawingShown && !hasPicture && (
        <BlockFieldRow label={t(sigilPartLabelKey('drawing'))}>
          <span className="block-field-empty">{t(sigilTextKey('noDrawingShort'))}</span>
        </BlockFieldRow>
      )}
      {chargeShown && <SigilChargeValues value={charge} />}
      {chargeShown && persistCharge && (
        <SigilChargeActions value={charge} hides={{ calc: shown.calc, drawing: shown.drawing }} onPersist={persistCharge} />
      )}
    </>
  );
  const hasValues = calcShown || chargeShown || (drawingShown && !hasPicture);
  return (
    <div className={hasPicture && hasValues ? 'block-sigil block-sigil--read block-figure-beside' : 'block-sigil block-sigil--read'}>
      {[
        drawingShown && partSlot('drawing', hasPicture ? 'block-sigil-part block-figure-beside-picture' : 'block-sigil-part block-sigil-picture--empty', null),
        (hasValues || concealedPart) && (
          <div key="values" className="block-sigil-values">
            {concealedPart && body(concealedPart)}
            {hasValues && <BlockFields>{values}</BlockFields>}
          </div>
        ),
      ]}
    </div>
  );
}
