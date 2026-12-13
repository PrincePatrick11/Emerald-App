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

/** The drawing: the paint editor while editing, its stored picture while reading. */
function DrawingPart({ value, isEditing, locked, onChange, onPersist, background }: PartProps) {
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

/** Reading: one concealment line stands for all concealed parts — the first one shows it, the others are left out. */
function oneConcealmentLine(parts: SigilPartName[], concealed: (part: SigilPartName) => boolean): SigilPartName[] {
  const first = parts.find(concealed);
  return parts.filter((part) => part === first || !concealed(part));
}

/** Each part's view. */
const PART_VIEWS: Record<SigilPartName, (props: PartProps) => ReactNode> = {
  calc: (p) => <SigilCalc value={p.value} isEditing={p.isEditing} locked={p.locked} onChange={p.onChange} />,
  drawing: (p) => <DrawingPart {...p} />,
  charge: (p) => <SigilCharge value={p.value} isEditing={p.isEditing} onChange={p.onChange} onPersist={p.onPersist} hides={{ calc: p.shown.calc, drawing: p.shown.drawing }} />,
};

/**
 * The sigil block: calculator, drawing and charge, as the block's settings
 * switch them on (`shownSigilParts`) — while editing each under its own
 * heading, while reading without: the page reads as one text, and what the
 * parts show says what they are. Read in the view "the picture alone"
 * (`FIGURE_VIEWS`) it shows the drawing only, where it has one (and a loaded
 * charge, to unload it). Each
 * part reads and writes its own block-shaped value; what it writes goes back
 * into the block (`withSigilPart`) — while editing through `onBlockChange`,
 * in read mode (charging, a drawing saved late) through `onPersist`.
 *
 * The drawing lies on the block's background, chosen with "Background …"
 * from the block's menu while editing (`useBlockBackground`); its stored
 * picture carries it.
 *
 * What the charge does — lock and conceal calculator and drawing — the view
 * reads from the entry's effects like every other view, by the part's ID: a
 * concealed part shows `SigilConcealed` in its place, in both modes — while
 * reading once for all concealed parts, since no heading tells them apart.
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
  const { background, dialog } = useBlockBackground({
    block,
    isEditing,
    title: t(sigilTextKey('backgroundTitle')),
    onChange: (next) => change(withBlockBackground(latest.current, next)),
  });

  const shownParts = shownSigilPartList(block);
  const pictureView = !isEditing && blockDisplayOf(block).view === FIGURE_VIEWS.picture;
  const parts = pictureView ? pictureParts(shownParts, sigilCharge(block).loaded) : shownParts;
  if (parts.length === 0) {
    return isEditing ? <p className="block-field-hint">{t(sigilTextKey('noParts'))}</p> : null;
  }
  const shown = shownSigilParts(block);

  const body = (part: SigilPartName) => {
    const id = sigilPartId(block.id, part);
    // Concealed in both modes: otherwise "Edit" (lock "only this sigil") would show it early.
    if (effects.concealed.has(id)) return <SigilConcealed revealDate={effects.concealed.get(id) ?? null} />;
    const merged = (next: BlockInstance) => withSigilPart(latest.current, part, next);
    return PART_VIEWS[part]({
      value: sigilPartBlock(block, part),
      isEditing,
      locked: effects.locked.has(id),
      onChange: (next) => change(merged(next)),
      onPersist: persist && ((next) => persist(merged(next))),
      background,
      shown,
    });
  };

  const rendered = isEditing ? parts : oneConcealmentLine(parts, (part) => effects.concealed.has(sigilPartId(block.id, part)));
  return (
    <div className="block-sigil">
      {rendered.map((part) => (
        // Keyed by part: the drawing keeps its place across the modes and views, so a save on its way still lands.
        <div key={part} className="block-sigil-part">
          {isEditing && <div className="label-xs">{t(sigilPartLabelKey(part))}</div>}
          {body(part)}
        </div>
      ))}
      {dialog}
    </div>
  );
}
