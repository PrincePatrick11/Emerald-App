import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CanvasEditor, drawCanvasBackground, hasBackground, layerImageRefs, loadLayerImages, paintOnlyProfile, renderPaintPng,
  type CanvasBackground, type CanvasElement, type CanvasProfile, type DrawingProps, type DrawingTypeOptions, type LayerImages,
} from '../editors/canvas';
import { canvasImageSrc, imageSrc, loadCanvasImage, saveImage } from '../../lib/images';
import { parseDrawing, withDrawing } from '../../lib/blocks/paint';
import { discardRenders } from '../../store/imageStore';
import { emptyPaintDoc, isPaintDocEmpty, PAINT_HEIGHT, PAINT_WIDTH, type PaintDoc } from '../../lib/paint/document';
import { BLOCK_BACKGROUND_IMAGES } from './toolkit';
import type { BlockViewProps } from './blockViews';

// Strokes in quick succession are saved together, once the hand rests.
const SAVE_DELAY = 300;

/** What the drawing says in its own words: the paint block's, the sigil's. */
interface DrawingTexts {
  empty: string;
  /** Shown above the picture while editing is not allowed (a loaded sigil). */
  locked: string;
  saveFailed: string;
  loadFailed: string;
}

/**
 * Something drawn between the background and the strokes, owned by the
 * place (the bindrune's runes): behind the editor's sheet while painting,
 * and into the stored picture.
 */
export interface DrawingUnderlay {
  /** Stands for what it draws: when it changes while painting, the stored picture is made anew. */
  key: string;
  /** It draws nothing: an empty drawing on it then stores no picture. */
  empty: boolean;
  /** Laid over the background behind the editor's sheet, filling it. */
  view: ReactNode;
  /** Drawn into the stored picture, over the background and under the strokes. */
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
}

/**
 * A drawing, painted in the canvas editor: the paint block, the sigil's
 * drawing part, which puts its concealment around it, and the bindrune's
 * drawing, which lays its runes under it (`underlay`). The block keeps the
 * vector document as its data and the rendered image as a stored file
 * (`saveImage`, see `parseDrawing`); base64 never enters the content.
 * The undo list lives only in the editor while editing; rendered images
 * that were saved in between are cleaned up by "Delete unused images"
 * (Settings → Storage).
 *
 * Saving is asynchronous:
 * - It can outlast the mode switch: the editor hands over what is still
 *   waiting when it closes, and if the file name only comes back after
 *   "Done", the drawing goes directly into the entry via `onPersist`. This
 *   part therefore stays mounted across both modes (the stack keeps its tree).
 * - Two saves may run in parallel; only the result of the most recent one
 *   counts (`seq`), otherwise an older one finishing late would overwrite the newer.
 * - After teardown (other entry, cancel) nothing is written any more.
 */
export default function DrawingBlock({
  block, isEditing, onBlockChange, onPersist, locked = false, profile = paintOnlyProfile, background = null, onBackgroundChange, underlay, readView, onReadyChange, palette, startColor, startSize, texts,
}: Pick<BlockViewProps, 'block' | 'isEditing' | 'onBlockChange' | 'onPersist'> & {
  /** Editing not allowed: the picture, with `texts.locked` above it while editing. */
  locked?: boolean;
  /** The tools the editor offers (a paint-only profile); all of them unless the place says otherwise. */
  profile?: (drawing: DrawingTypeOptions) => CanvasProfile;
  /** What the drawing lies on, in the editor and in the stored picture; none: the paper while painting, transparent in the picture. */
  background?: CanvasBackground | null;
  /**
   * Choosing it while painting: the canvas editor's own background button and
   * panel at the end of its bar, a change a step of its history; the new
   * background, `null` for none. Absent: no button (the paint block).
   */
  onBackgroundChange?: (background: CanvasBackground | null) => void;
  /** Drawn between the background and the strokes; none: nothing. */
  underlay?: DrawingUnderlay;
  /** What read mode shows instead of the stored picture (the place draws it itself); none: the stored picture. */
  readView?: ReactNode;
  /**
   * Whether the editor is open and can store a picture now — false while its
   * images load, when they cannot be loaded, and outside editing. A place that
   * changes what the picture shows (the underlay) waits for it.
   */
  onReadyChange?: (ready: boolean) => void;
  palette: readonly string[];
  startColor: string;
  startSize: number;
  texts: DrawingTexts;
}) {
  const [saveFailed, setSaveFailed] = useState(false);

  const latest = useRef({ block, isEditing, onBlockChange, onPersist });
  latest.current = { block, isEditing, onBlockChange, onPersist };
  // Set in the effect, not only in cleanup: React (StrictMode) mounts twice in
  // development mode, and a `false` set only in cleanup would stick.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const seq = useRef(0);

  // Every picture rendered while editing goes when editing ends, the one the
  // block shows then and the one the entry was saved with excepted
  // (`discardRenders`): a stroke at a time would leave a file behind each.
  const made = useRef(new Set<string>());
  const wasEditing = useRef(isEditing);
  useEffect(() => {
    if (wasEditing.current && !isEditing) {
      const files = new Set(made.current);
      made.current.clear();
      // A render still on its way after Done lands in the block within the delay.
      discardRenders(files, () => parseDrawing(latest.current.block).render);
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  const store = useCallback(async (doc: PaintDoc, toPng: () => string, underlayEmpty: boolean) => {
    const mine = ++seq.current;
    const empty = isPaintDocEmpty(doc) && underlayEmpty;
    let name: string | null = null;
    if (!empty) {
      try {
        name = await saveImage(toPng());
        made.current.add(name);
      } catch (e) {
        console.error('[DrawingBlock] save failed:', e);
        if (mounted.current && mine === seq.current) setSaveFailed(true);
        return;
      }
    }
    if (!mounted.current || mine !== seq.current) return;
    setSaveFailed(false);
    const { block: current, isEditing: editing, onBlockChange: change, onPersist: persist } = latest.current;
    const next = withDrawing(current, name, empty ? null : doc);
    if (editing) change(next);
    else persist?.(next);
  }, []);

  const waiting = useRef<{ doc: PaintDoc; toPng: () => string; underlayEmpty: boolean } | null>(null);
  const timer = useRef(0);
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const next = waiting.current;
    waiting.current = null;
    // The PNG is rendered now, while the editor and its images are still there.
    if (next) void store(next.doc, next.toPng, next.underlayEmpty);
  }, [store]);
  const handleChange = useCallback((doc: PaintDoc, toPng: () => string, underlayEmpty: boolean) => {
    waiting.current = { doc, toPng, underlayEmpty };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_DELAY);
  }, [flush]);

  if (!isEditing || locked) {
    const render = parseDrawing(block).render;
    return (
      <div className="space-y-2">
        {isEditing && <p className="block-field-hint">{texts.locked}</p>}
        {readView ?? (render
          ? <img src={imageSrc(render)} alt="" className="block-drawing-image" />
          : <p className="block-field-hint">{texts.empty}</p>)}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <DrawingEditor
        block={block}
        profile={profile}
        background={hasBackground(background) ? background : null}
        underlay={underlay}
        onReadyChange={onReadyChange}
        onBackgroundChange={onBackgroundChange}
        palette={palette}
        startColor={startColor}
        startSize={startSize}
        loadFailed={texts.loadFailed}
        onChange={handleChange}
        onClose={flush}
      />
      {saveFailed && <p className="block-field-error">{texts.saveFailed}</p>}
    </div>
  );
}

/** The one element of a sigil drawing: the drawing over the whole artboard. */
const DRAWING_ID = 'sigil-drawing';

/**
 * The adapter between block and canvas editor: a scene of one drawing over
 * the whole artboard, fixed in the paint mode, so the editor is a plain paint
 * editor here (a paint-only profile: `paintOnlyProfile`, the sigil's
 * `sigilDrawingProfile`). The document the block holds (an old image as its
 * first layer), the palette, the brush it starts with, and the background it
 * lies on — behind the editor and under the stored PNG; changed while
 * painting, the PNG is made anew.
 *
 * Layer images are loaded as data URLs first (`canvasImageSrc`): the PNG the
 * block stores is rendered from them, and a canvas with an `emerald-img`
 * source could not be read back. If one cannot be loaded the editor is not
 * shown, since its next save would lose that image.
 */
function DrawingEditor({ block, profile: makeProfile, background, onBackgroundChange, underlay, onReadyChange, palette, startColor, startSize, loadFailed, onChange, onClose }: {
  block: BlockViewProps['block'];
  profile: (drawing: DrawingTypeOptions) => CanvasProfile;
  background: CanvasBackground | null;
  underlay: DrawingUnderlay | undefined;
  onReadyChange: ((ready: boolean) => void) | undefined;
  onBackgroundChange: ((background: CanvasBackground | null) => void) | undefined;
  palette: readonly string[];
  startColor: string;
  loadFailed: string;
  startSize: number;
  onChange: (doc: PaintDoc, toPng: () => string, underlayEmpty: boolean) => void;
  onClose: () => void;
}) {
  // The drawing it was opened with; afterwards the editor itself is the truth.
  const [doc, setDoc] = useState(() => parseDrawing(block).doc ?? emptyPaintDoc());
  const [images, setImages] = useState<{ urls: Map<string, string>; loaded: LayerImages } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => onClose, [onClose]);

  useEffect(() => {
    let cancelled = false;
    const refs = layerImageRefs(doc);
    Promise.all(refs.map(async (ref) => [ref, await canvasImageSrc(ref)] as const))
      .then(async (pairs) => {
        const urls = new Map(pairs);
        const loaded = await loadLayerImages(refs, async (ref) => urls.get(ref) ?? '');
        if (!cancelled) setImages({ urls, loaded });
      })
      .catch((e: unknown) => {
        console.error('[DrawingBlock] layer image failed to load:', e);
        if (!cancelled) setFailed(true);
      });
    return () => { cancelled = true; };
    // Only the images the block opened with: new ones never come in while painting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The background as it is now, with its picture loaded for the stored PNG
  // (as a data URL, like the layer images). `ready` once that picture is in;
  // a PNG made before (a stroke meanwhile) lacks it and is made anew then.
  const backgroundKey = background ? JSON.stringify(background) : '';
  const [backdrop, setBackdrop] = useState<{ key: string; image: HTMLImageElement | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const src = background?.image?.src;
    if (!src) {
      setBackdrop({ key: backgroundKey, image: null });
      return;
    }
    void loadCanvasImage(src).then((image) => {
      if (!cancelled) setBackdrop({ key: backgroundKey, image });
    });
    return () => { cancelled = true; };
    // The key stands for the background.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backgroundKey]);
  const ready = backdrop?.key === backgroundKey;

  // What lies under the strokes, as the stored picture shows it: the
  // background and the place's underlay.
  const underlayKey = underlay?.key ?? '';
  const underlayEmpty = underlay?.empty ?? true;
  const renderKey = JSON.stringify([backgroundKey, underlayKey]);
  const latestUnderlay = useRef(underlay);
  latestUnderlay.current = underlay;

  const toPng = useCallback((next: PaintDoc) => renderOn(
    next,
    images?.loaded ?? new Map(),
    background,
    ready ? backdrop?.image ?? null : null,
    latestUnderlay.current,
    // The keys stand for the background and the underlay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [images, backgroundKey, underlayKey, backdrop, ready]);

  // A background or underlay changed while painting: the stored picture is
  // made anew, once the background's picture is in. The one the editor
  // opened with needs nothing.
  const renderedWith = useRef(renderKey);
  const latestDoc = useRef(doc);
  latestDoc.current = doc;
  useEffect(() => {
    if (!images || !ready || renderedWith.current === renderKey) return;
    renderedWith.current = renderKey;
    const current = latestDoc.current;
    onChange(current, () => toPng(current), underlayEmpty);
  }, [images, ready, renderKey, underlayEmpty, onChange, toPng]);

  // Closed (Done) before a changed background's picture was in: that render
  // is finished anyway — the block stays mounted after Done and stores it
  // through `onPersist`; after Cancel it is torn down and nothing is written.
  const closing = useRef({ background, renderKey, images, onChange });
  closing.current = { background, renderKey, images, onChange };
  useEffect(() => () => {
    const { background: bg, renderKey: key, images: loaded, onChange: change } = closing.current;
    if (!loaded || renderedWith.current === key) return;
    renderedWith.current = key;
    const current = latestDoc.current;
    const under = latestUnderlay.current;
    void loadCanvasImage(bg?.image?.src).then((image) => change(current, () => renderOn(current, loaded.loaded, bg, image, under), under?.empty ?? true));
  }, []);

  const profile = useMemo(
    () => makeProfile({ resolveImage: (ref) => images?.urls.get(ref) ?? '' }),
    [makeProfile, images],
  );
  const elements = useMemo<CanvasElement[]>(() => [{
    id: DRAWING_ID, type: 'drawing', x: PAINT_WIDTH / 2, y: PAINT_HEIGHT / 2, width: PAINT_WIDTH, height: PAINT_HEIGHT,
    rotation: 0, opacity: 1, locked: true, hidden: false, z: 0, props: { doc } satisfies DrawingProps,
  }], [doc]);

  const handleChange = useCallback((next: CanvasElement[]) => {
    const drawing = next.find((el) => el.id === DRAWING_ID);
    if (!drawing) return;
    const nextDoc = (drawing.props as DrawingProps).doc;
    setDoc(nextDoc);
    onChange(nextDoc, () => toPng(nextDoc), latestUnderlay.current?.empty ?? true);
  }, [onChange, toPng]);

  // Not `ready` above (the current background's picture is in): whether a picture can be stored at all.
  const canStore = !failed && !!images && !!backdrop;
  useEffect(() => { onReadyChange?.(canStore); }, [canStore, onReadyChange]);
  // Closed (Done, Cancel): nothing can be stored from here any more.
  useEffect(() => () => onReadyChange?.(false), [onReadyChange]);

  if (failed) return <p className="paint-error">{loadFailed}</p>;
  // The background it opened with is loaded first, so no stroke is stored without it.
  if (!images || !backdrop) return null;
  return (
    <CanvasEditor
      {...profile}
      layout="inline"
      width={PAINT_WIDTH}
      height={PAINT_HEIGHT}
      elements={elements}
      onChange={handleChange}
      selectedIds={NO_SELECTION}
      onSelectionChange={ignore}
      editable
      paintElementId={DRAWING_ID}
      historyKey={block.id}
      paint={{ ...profile.paint, palette: [...palette], startColor, startSize }}
      // The artboard's background is the canvas editor's own: it draws it,
      // offers its button and panel, and an undo hands an earlier one back
      // here. None is stored as none (`null`). The paper (where there is no
      // background) and the place's underlay lie over it.
      canvasBackground={background}
      onCanvasBackgroundChange={onBackgroundChange && ((next) => onBackgroundChange(hasBackground(next) ? next : null))}
      backgroundImages={BLOCK_BACKGROUND_IMAGES}
      background={(
        <div className={`relative h-full w-full ${background ? '' : 'canvas-paper'}`}>
          {underlay?.view}
        </div>
      )}
    />
  );
}

/** The drawing's PNG, on its background if it has one (with that background's picture, loaded) and the underlay over that. */
function renderOn(
  doc: PaintDoc, images: LayerImages, background: CanvasBackground | null, image: HTMLImageElement | null, underlay: DrawingUnderlay | undefined,
): string {
  if (!background && !underlay) return renderPaintPng(doc, images);
  return renderPaintPng(doc, images, (ctx, w, h) => {
    if (background) drawCanvasBackground(ctx, background, w, h, image);
    underlay?.draw(ctx, w, h);
  });
}

const NO_SELECTION: string[] = [];
const ignore = () => {};
