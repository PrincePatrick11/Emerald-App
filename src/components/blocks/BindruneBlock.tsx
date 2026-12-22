import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from '../../lib/emeraldIconSet';
import {
  hasBackground, layerImageRefs, loadLayerImages, renderPaintPng, sigilDrawingProfile,
} from '../editors/canvas';
import { canvasImageSrc, imageSrc } from '../../lib/images';
import { parseDrawing } from '../../lib/blocks/paint';
import { isPaintDocEmpty } from '../../lib/paint/document';
import { RangeField } from '../editors/canvas/elements/controlParts';
import { PAINT_HEIGHT, PAINT_WIDTH } from '../../lib/paint/document';
import {
  BINDRUNE_BLOCK_TYPE, BINDRUNE_MAX_OPACITY, BINDRUNE_MAX_WEIGHT, BINDRUNE_MIN_OPACITY, BINDRUNE_MIN_WEIGHT,
  bindruneDrawing, bindruneNamesLine, ELDER_FUTHARK, parseBindrune, runeNameKey, shownRunes,
  withBindrune, withBindruneDrawing, type BindruneRunes, type Rune,
} from '../../lib/blocks/bindrune';
import { blockTypeTextKey, withBlockBackground } from '../../lib/blocks/toolkit';
import { blockDisplayOf } from '../../lib/blocks/display';
import { FIGURE_VIEWS } from '../../lib/blocks/figureDisplay';
import type { BlockInstance } from '../../lib/blocks/types';
import Button from '../ui/Button';
import DrawingBlock, { type DrawingUnderlay } from './DrawingBlock';
import { drawBindrune, runeBox, runePath, runeShift } from './bindruneLayer';
import { DARK_INK, inkFor, INK_PALETTE } from './drawingInk';
import { useBlockBackground } from './useBlockBackground';
import BlockFieldRow, { BlockFields } from './BlockFieldRow';
import type { BlockViewProps } from './blockViews';

/** The brush's size to start with. */
const START_SIZE = 8;

/**
 * The bindrune block: the 24 runes of the elder futhark as a bank — a click
 * chooses a rune or takes it out again, the chosen ones are highlighted —,
 * one opacity and one stroke weight for all of them, a switch hiding or
 * showing all runes at once, and the drawing: the chosen runes on a shared
 * stave as a layer under the strokes, painted with the sigil's tools on the
 * block's background ("Background …" in the block's menu). Read mode shows
 * the drawing's stored picture, which carries the runes, and the shown runes'
 * names below it — in the view "the picture alone" the picture only.
 *
 * The runes' colour: on a background the ink that stands out on it. Without
 * one they follow the design's text colour on screen — while painting and in
 * read mode, which then draws runes and strokes itself (`BindruneSheet`) — and
 * are dark in the stored picture, which goes on the export's paper.
 *
 * While the drawing's editor cannot store a picture yet (its images still
 * loading, or not loadable) the bank and the controls wait: a rune chosen
 * then would be in the data and not in the picture.
 *
 * Runes and drawing write into one block: two writes before the next render
 * (a drawing saved while a rune is switched) build on each other.
 *
 * The drawing keeps its place in the tree in both modes (the parts only
 * editing shows are empty slots while reading): its save may still be on its
 * way when editing ends, and lands only if it stays mounted.
 */
export default function BindruneBlock({ block, isEditing, onBlockChange, onPersist }: BlockViewProps) {
  const { t } = useTranslation();
  const latest = useRef(block);
  latest.current = block;
  const [drawingReady, setDrawingReady] = useState(false);
  const { background, dialog: backgroundDialog } = useBlockBackground({
    block,
    isEditing,
    title: t(blockTypeTextKey(BINDRUNE_BLOCK_TYPE, 'backgroundTitle')),
    // Like the bank, the background waits for the drawing: changed before it can store a picture, the picture would not show it.
    ready: drawingReady,
    onChange: (next) => write(withBlockBackground(latest.current, next)),
  });
  const hasOwnBackground = hasBackground(background);
  /** On screen: the background's ink, or the design's text colour. In the stored picture: the background's ink, or dark. */
  const screenInk = hasOwnBackground ? inkFor(background) : 'currentColor';
  const pictureInk = hasOwnBackground ? inkFor(background) : DARK_INK;
  const model = parseBindrune(block);
  const shown = shownRunes(block);

  const write = (next: BlockInstance) => {
    latest.current = next;
    onBlockChange(next);
  };
  const update = (patch: Partial<BindruneRunes>) => {
    const { runes, visible, opacity, weight } = parseBindrune(latest.current);
    const next = { runes, visible, opacity, weight, ...patch };
    // With no rune left there is nothing to hide: the next one chosen shows.
    if (!next.runes.length) next.visible = true;
    write(withBindrune(latest.current, next, t));
  };
  const toggle = (rune: Rune) => {
    const { runes } = parseBindrune(latest.current);
    update({ runes: runes.includes(rune) ? runes.filter((r) => r !== rune) : [...runes, rune] });
  };
  const writeDrawing = (next: BlockInstance) => write(withBindruneDrawing(latest.current, next));
  const persistDrawing = onPersist
    ? (next: BlockInstance) => {
      latest.current = withBindruneDrawing(latest.current, next);
      onPersist(latest.current);
    }
    : undefined;

  const layerKey = JSON.stringify([shown.map((r) => r.id), model.opacity, model.weight, screenInk, pictureInk]);
  const underlay = useMemo<DrawingUnderlay>(() => ({
    key: layerKey,
    empty: shown.length === 0,
    view: <BindruneLayer runes={shown} opacity={model.opacity} weight={model.weight} color={screenInk} />,
    draw: (ctx, width, height) => drawBindrune(ctx, width, height, shown, model.opacity, model.weight, pictureInk),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for runes, opacity, weight and inks
  }), [layerKey]);

  // "The picture alone" (`FIGURE_VIEWS`): the drawing without the runes beside it.
  const pictureView = !isEditing && blockDisplayOf(block).view === FIGURE_VIEWS.picture;
  const names = bindruneNamesLine(shown, t);
  // Reading in full: the picture at the left, the shown runes beside it as the block's value.
  const beside = !isEditing && !pictureView && shown.length > 0;
  const drawing = bindruneDrawing(block);
  const emptyText = t('blocks.types.bindrune.empty');
  const chosen = new Set(model.runes);
  return (
    <div className={beside ? 'block-bindrune block-figure-beside' : 'block-bindrune'}>
      {isEditing && (
        <fieldset className="block-bindrune-part" disabled={!drawingReady}>
          <div className="label-xs">{t('blocks.types.bindrune.runes')}</div>
          {/* Toggles in the content, not actions: tiles like the sigil's letter bank. */}
          <div className="flex flex-wrap gap-1.5">
            {ELDER_FUTHARK.map((rune) => (
              <button
                key={rune.id}
                type="button"
                onClick={() => toggle(rune)}
                aria-pressed={chosen.has(rune)}
                title={t(runeNameKey(rune))}
                aria-label={t(runeNameKey(rune))}
                className={`block-letter-tile block-bindrune-tile ${chosen.has(rune) ? 'block-letter-tile--on' : ''}`}
              >
                <RuneShape rune={rune} />
              </button>
            ))}
          </div>
          {model.runes.length > 0 && (
            <div className="block-bindrune-controls">
              <div className="block-bindrune-range">
                <RangeField
                  label={t('blocks.types.bindrune.opacity')}
                  value={model.opacity}
                  min={BINDRUNE_MIN_OPACITY}
                  max={BINDRUNE_MAX_OPACITY}
                  onChange={(opacity) => update({ opacity })}
                  format={(v) => `${v} %`}
                />
              </div>
              <div className="block-bindrune-range">
                <RangeField
                  label={t('blocks.types.bindrune.weight')}
                  value={model.weight}
                  min={BINDRUNE_MIN_WEIGHT}
                  max={BINDRUNE_MAX_WEIGHT}
                  onChange={(weight) => update({ weight })}
                />
              </div>
              <Button tone="neutral" small onClick={() => update({ visible: !model.visible })} aria-pressed={!model.visible}>
                {/* As the blocks panel: the open eye hides, the struck one shows. */}
                {model.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                {t(model.visible ? 'blocks.types.bindrune.hideAll' : 'blocks.types.bindrune.showAll')}
              </Button>
            </div>
          )}
        </fieldset>
      )}
      <div className={beside ? 'block-bindrune-part block-figure-beside-picture' : 'block-bindrune-part'}>
        {isEditing && <div className="label-xs">{t('blocks.types.bindrune.drawing')}</div>}
        <DrawingBlock
          block={drawing}
          isEditing={isEditing}
          onBlockChange={writeDrawing}
          onPersist={persistDrawing}
          profile={sigilDrawingProfile}
          background={background}
          underlay={underlay}
          onReadyChange={setDrawingReady}
          readView={hasOwnBackground ? undefined : (
            <BindruneSheet
              drawing={drawing}
              runes={shown}
              opacity={model.opacity}
              weight={model.weight}
              empty={emptyText}
            />
          )}
          palette={INK_PALETTE}
          startColor={inkFor(background)}
          startSize={START_SIZE}
          texts={{
            empty: emptyText,
            locked: '',
            saveFailed: t('blocks.types.bindrune.saveFailed'),
            loadFailed: t('blocks.types.bindrune.loadFailed'),
          }}
        />
      </div>
      {beside && (
        <BlockFields>
          <BlockFieldRow label={t('blocks.types.bindrune.runes')}>
            {/* The signs as drawn; their names for the pointer and for screen readers. */}
            <span className="block-bindrune-signs" title={names} aria-hidden="true">{shown.map((r) => r.sign).join(' ')}</span>
            <span className="sr-only">{names}</span>
          </BlockFieldRow>
        </BlockFields>
      )}
      {backgroundDialog}
    </div>
  );
}

/** One rune's shape in its box, in the current text colour — a tile of the bank. */
function RuneShape({ rune }: { rune: Rune }) {
  return (
    <svg viewBox="0 0 100 100" className="block-bindrune-shape" aria-hidden="true">
      <path d={runePath(rune)} />
    </svg>
  );
}

/**
 * The runes over the artboard, behind the editor's sheet: what `drawBindrune`
 * draws into the picture, the opacity on the group, so overlaps are no darker.
 */
function BindruneLayer({ runes, opacity, weight, color }: { runes: readonly Rune[]; opacity: number; weight: number; color: string }) {
  const box = runeBox(PAINT_WIDTH, PAINT_HEIGHT);
  return (
    <svg viewBox={`0 0 ${PAINT_WIDTH} ${PAINT_HEIGHT}`} className="block-bindrune-layer" aria-hidden="true">
      <g
        transform={`translate(${box.x} ${box.y}) scale(${box.scale})`}
        opacity={opacity / 100}
        fill="none"
        stroke={color}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {runes.map((r) => <path key={r.id} d={runePath(r)} transform={`translate(${runeShift(r)} 0)`} />)}
      </g>
    </svg>
  );
}

/**
 * Read mode without a background: the runes in the design's text colour and
 * the strokes over them, drawn here from the paint document — the stored
 * picture has its runes dark for the export's paper, which a dark design
 * would swallow. Where the strokes cannot be drawn (a layer image that does
 * not load), the stored picture stands in, so nothing goes missing.
 */
function BindruneSheet({ drawing, runes, opacity, weight, empty }: {
  drawing: BlockInstance;
  runes: readonly Rune[];
  opacity: number;
  weight: number;
  empty: string;
}) {
  const strokes = useStrokesPicture(drawing);
  if (strokes.state === 'failed') {
    const stored = parseDrawing(drawing).render;
    return stored ? <img src={imageSrc(stored)} alt="" className="block-drawing-image" /> : <p className="block-field-hint">{empty}</p>;
  }
  if (!runes.length && strokes.state === 'none') return <p className="block-field-hint">{empty}</p>;
  return (
    <div className="block-bindrune-sheet">
      <BindruneLayer runes={runes} opacity={opacity} weight={weight} color="currentColor" />
      {strokes.state !== 'none' && strokes.src && <img src={strokes.src} alt="" className="block-bindrune-strokes" />}
    </div>
  );
}

type StrokesPicture =
  | { state: 'none' }
  /** Being drawn; `src` is the picture before, kept so the strokes do not blink. */
  | { state: 'drawing' | 'ready'; src: string }
  | { state: 'failed' };

/**
 * The drawing's strokes alone as a picture (a data URL), rendered from its
 * paint document and layer images. Keyed by the document, not the stored
 * picture's name: a save landing after Done renames that picture without
 * changing the strokes.
 */
function useStrokesPicture(drawing: BlockInstance): StrokesPicture {
  const { doc } = parseDrawing(drawing);
  const docKey = doc && !isPaintDocEmpty(doc) ? JSON.stringify(doc) : '';
  const [picture, setPicture] = useState<{ key: string; src: string; failed: boolean }>({ key: '', src: '', failed: false });
  useEffect(() => {
    if (!docKey || !doc) return;
    let cancelled = false;
    loadLayerImages(layerImageRefs(doc), canvasImageSrc)
      .then((loaded) => {
        if (!cancelled) setPicture({ key: docKey, src: renderPaintPng(doc, loaded), failed: false });
      })
      .catch((e: unknown) => {
        console.error('[BindruneBlock] strokes failed to draw:', e);
        if (!cancelled) setPicture((prev) => ({ key: docKey, src: prev.src, failed: true }));
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the document
  }, [docKey]);
  if (!docKey) return { state: 'none' };
  if (picture.key !== docKey) return { state: 'drawing', src: picture.src };
  return picture.failed ? { state: 'failed' } : { state: 'ready', src: picture.src };
}
