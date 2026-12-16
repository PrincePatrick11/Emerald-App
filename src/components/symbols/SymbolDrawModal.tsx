import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import EditDialogFooter from '../ui/EditDialogFooter';
import { SymbolGlyph } from '../editors/canvas/symbols/SymbolPicker';
import { symbolFromDrawing } from '../editors/canvas/symbols/fromDrawing';
import {
  CanvasEditor, CANVAS_SWATCHES, emptyPaintDoc, paintOnlyProfile, PAINT_HEIGHT, PAINT_WIDTH,
  type CanvasElement, type DrawingProps,
} from '../editors/canvas';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import { useSymbolStore } from '../../store/symbolStore';
import { SYMBOL_NAME_MAX } from '../../lib/userSymbols';
import { useDiscardGuard } from '../../hooks/useDiscardGuard';
import { reportSaveError } from '../../store/saveNoticeStore';

const DRAWING_ID = 'symbol-drawing';
const START_SIZE = 8;
const NO_SELECTION: string[] = [];
const ignore = () => {};
// A symbol has one colour and one sheet: no layers, no colour picking — what
// `symbolFromDrawing` makes of the drawing leaves colours and layers out anyway.
const PROFILE = paintOnlyProfile({}, { layers: false, picker: false, customColor: false });

/**
 * A new symbol, drawn right here: the paint editor of the canvas on one
 * sheet, a live preview of what the symbol will look like (`symbolFromDrawing`,
 * the same conversion as "Save as symbol" on a canvas), and a name. Saving
 * puts it into the vault's symbols; "Cancel" changes nothing, and asks first
 * once something is drawn or named (`useDiscardGuard`).
 */
export default function SymbolDrawModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const addSymbol = useSymbolStore((s) => s.addSymbol);
  const [doc, setDoc] = useState(emptyPaintDoc);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const symbol = useMemo(() => symbolFromDrawing(doc), [doc]);
  const { close: askClose, question } = useDiscardGuard(!!symbol || !!name.trim(), onClose);
  // While saving nothing closes — Cancel included, as the X and Escape (`dismissible`).
  const close = () => { if (!busy) askClose(); };

  const elements = useMemo<CanvasElement[]>(() => [{
    id: DRAWING_ID, type: 'drawing', x: PAINT_WIDTH / 2, y: PAINT_HEIGHT / 2, width: PAINT_WIDTH, height: PAINT_HEIGHT,
    rotation: 0, opacity: 1, locked: true, hidden: false, z: 0, props: { doc } satisfies DrawingProps,
  }], [doc]);

  const handleChange = useCallback((next: CanvasElement[]) => {
    const drawing = next.find((el) => el.id === DRAWING_ID);
    if (drawing) setDoc((drawing.props as DrawingProps).doc);
  }, []);

  const save = async () => {
    if (!symbol || busy) return;
    setBusy(true);
    try {
      await addSymbol({ ...symbol, name: name.trim() || t('symbols.ownDefault') });
      onClose();
    } catch (err) {
      reportSaveError(err, '[SymbolDrawModal] saving the symbol');
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t('symbols.newTitle')}
      onClose={close}
      // While saving, a close would look like a cancel although the symbol is written anyway.
      dismissible={!busy}
      widthClassName="w-full max-w-3xl"
      bodyClassName="modal-body space-y-3"
      footer={<EditDialogFooter onCancel={close} onSave={() => void save()} saveDisabled={!symbol || busy} discard={question} />}
    >
      <p className="label-xs -mb-1">{t('symbols.namePlaceholder')}</p>
      <div className="flex items-center gap-3">
        <div className="panel rounded-xl w-12 h-12 flex-shrink-0 flex items-center justify-center text-soft">
          {symbol ? <SymbolGlyph d={symbol.d} solid={symbol.solid} weight={symbol.weight} fit size={32} /> : null}
        </div>
        <input
          autoFocus
          value={name}
          maxLength={SYMBOL_NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          // The editor's letters pick tools; typing a name must not. Escape still has to reach the window.
          onKeyDown={(e) => {
            if (e.key === 'Escape') return;
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); void save(); }
          }}
          placeholder={t('symbols.ownDefault')}
          aria-label={t('symbols.namePlaceholder')}
          className={`${OP_PROP_SELECT_CLASSES} selectable flex-1 min-w-0`}
        />
      </div>
      <p className="text-xs text-subtle">{t('symbols.drawHint')}</p>
      <CanvasEditor
        {...PROFILE}
        layout="inline"
        width={PAINT_WIDTH}
        height={PAINT_HEIGHT}
        elements={elements}
        onChange={handleChange}
        selectedIds={NO_SELECTION}
        onSelectionChange={ignore}
        editable
        paintElementId={DRAWING_ID}
        historyKey="new-symbol"
        paint={{ ...PROFILE.paint, palette: [...CANVAS_SWATCHES], startColor: CANVAS_SWATCHES[0], startSize: START_SIZE }}
        background={<div className="canvas-paper h-full w-full" />}
      />
    </Modal>
  );
}
