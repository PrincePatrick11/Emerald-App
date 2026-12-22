import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Circle, Eraser, FlipHorizontal2, Grid3x3, Hexagon, Lasso, Layers, Minus, Move, MousePointer2, PaintBucket, PenTool, Pipette,
  Square, SquareDashed, Star, Trash2, type LucideIcon,
} from '../../../../lib/emeraldIconSet';
import {
  isBoxShape, MAX_RAYS, MAX_SIDES, MIN_RAYS, MIN_SIDES, PAINT_SIZE_MAX, PAINT_SIZE_MIN, type Symmetry,
} from '../../../../lib/paint/document';
import PopoverButton from '../../shared/PopoverButton';
import BackgroundPanel, { type CanvasBackgroundImages } from '../BackgroundPanel';
import type { CanvasBackground } from '../background';
import {
  ToolbarBtn, ToolbarDivider, ToolbarGroup, ToolbarStepper, ToolRail, ToolRailGroup, UndoRedoGroup,
} from '../../shared/toolbarParts';
import type { PaintFeatures } from './features';
import { MAX_GRID_CELLS, MIN_GRID_CELLS, type EditorTool, type PaintControls, type PaintGrid } from './usePaintTools';

interface ToolDef {
  tool: EditorTool;
  icon: LucideIcon;
  /** The key that picks it while the drawing has the focus. */
  key: string;
}

/** The tools that work on what is drawn, before the ones that draw. */
const EDIT_TOOL_DEFS: readonly ToolDef[] = [
  { tool: 'select', icon: MousePointer2, key: 'v' },
  { tool: 'lasso', icon: Lasso, key: 'q' },
  { tool: 'move', icon: Move, key: 'm' },
];

const DRAW_TOOL_DEFS: readonly ToolDef[] = [
  { tool: 'pen', icon: PenTool, key: 'p' },
  { tool: 'line', icon: Minus, key: 'l' },
  { tool: 'ellipse', icon: Circle, key: 'o' },
  { tool: 'rect', icon: Square, key: 'r' },
  { tool: 'polygon', icon: Hexagon, key: 'g' },
  { tool: 'star', icon: Star, key: 's' },
  { tool: 'fill', icon: PaintBucket, key: 'b' },
  { tool: 'eraser', icon: Eraser, key: 'e' },
  { tool: 'picker', icon: Pipette, key: 'i' },
];

export const PAINT_TOOL_DEFS: readonly ToolDef[] = [...EDIT_TOOL_DEFS, ...DRAW_TOOL_DEFS];

/** Is the tool offered with these features? */
export function toolEnabled(tool: EditorTool, features: PaintFeatures): boolean {
  switch (tool) {
    case 'pen': return true;
    case 'eraser': return features.eraser;
    case 'picker': return features.picker;
    case 'fill': return features.fill;
    case 'select': case 'lasso': case 'move': return features.select;
    case 'line': return features.line;
    default: return features.shapes;
  }
}

/** The tools in a column, laid over the drawing's left edge: what works on the drawing, what draws, and the bucket, eraser and picker. */
export function PaintToolRail({ api, features }: { api: PaintControls; features: PaintFeatures }) {
  const { t } = useTranslation();
  const groups = [
    EDIT_TOOL_DEFS,
    DRAW_TOOL_DEFS.filter((d) => d.tool !== 'fill' && d.tool !== 'eraser' && d.tool !== 'picker'),
    DRAW_TOOL_DEFS.filter((d) => d.tool === 'fill' || d.tool === 'eraser' || d.tool === 'picker'),
  ].map((defs) => defs.filter((d) => toolEnabled(d.tool, features))).filter((defs) => defs.length);
  return (
    <ToolRail label={t('editor.paint.toolsLabel')}>
      {groups.map((defs, i) => (
        <ToolRailGroup key={i} divider={i > 0}>
          {defs.map(({ tool, icon: Icon, key }) => (
            <ToolbarBtn
              key={tool}
              onClick={() => api.setTool(tool)}
              active={api.tool === tool}
              title={`${t(`editor.paint.tools.${tool}`)} (${key.toUpperCase()})`}
            >
              <Icon size={15} />
            </ToolbarBtn>
          ))}
        </ToolRailGroup>
      ))}
    </ToolRail>
  );
}

/**
 * The canvas editor's bar in the paint mode, in the app's toolbar style
 * (`.editor-toolbar`, shared buttons from `editors/shared/`); the tools
 * themselves are in `PaintToolRail`. What is always there keeps its place:
 * undo and redo, the colours and the size slider of the brush (right in the
 * bar, no click to open them), symmetry. What only the picked tool has
 * (filled or outlined, the corners of a polygon or points of a star) comes
 * after them, so showing it moves nothing. The far end is ordered as the
 * scene bar's (`CanvasToolbar`): the background, the helper for laying out
 * (the grid, as the rulers there), the layers (as the element list), then
 * emptying, and `end` (the shortcuts, leaving the paint mode).
 */
export default function PaintToolbar({ api, features, palette, layersOpen, onToggleLayers, background, end }: {
  api: PaintControls;
  features: PaintFeatures;
  palette: readonly string[];
  layersOpen: boolean;
  onToggleLayers: () => void;
  /** The artboard's background, where this bar sets it (a paint-only editor): the scene bar's own button and panel, first at the far end. */
  background?: { value: CanvasBackground; onChange: (background: CanvasBackground) => void; images?: CanvasBackgroundImages };
  /** At the far end, after clearing: the shortcuts, leaving the paint mode. */
  end?: ReactNode;
}) {
  const { t } = useTranslation();
  const boxShape = features.shapes && isBoxShape(api.tool);
  const cornered = features.shapes && (api.tool === 'polygon' || api.tool === 'star');

  return (
    <div className="editor-toolbar paint-toolbar">
      <UndoRedoGroup undo={api.undo} redo={api.redo} canUndo={api.canUndo} canRedo={api.canRedo} />

      <ToolbarDivider />
      <ToolbarGroup>
        {/* Not `ColorSwatches`: no "none" swatch, a wrapping grid, the custom colour at its end. */}
        <div className="paint-swatches" role="radiogroup" aria-label={t('editor.paint.color')}>
          {palette.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={api.color === c}
              className={`color-swatch${api.color === c ? ' color-swatch--active' : ''}`}
              style={{ background: c }}
              title={c}
              onClick={() => api.setColor(c)}
            />
          ))}
          {features.customColor && (
            <label
              className={`paint-custom-color${palette.includes(api.color) ? '' : ' paint-custom-color--active'}`}
              title={t('editor.paint.customColor')}
              style={palette.includes(api.color) ? undefined : { background: api.color }}
            >
              <input type="color" value={api.color} onChange={(e) => api.setColor(e.target.value.toLowerCase())} />
            </label>
          )}
        </div>
      </ToolbarGroup>

      <ToolbarDivider />
      <ToolbarGroup>
        <label className="paint-size-inline" title={t('editor.paint.size')}>
          <span className="paint-size-dot">
            <span style={{ width: Math.max(2, Math.min(api.size, 18)), height: Math.max(2, Math.min(api.size, 18)), backgroundColor: api.tool === 'eraser' ? undefined : api.color }} />
          </span>
          <input
            type="range"
            min={PAINT_SIZE_MIN}
            max={PAINT_SIZE_MAX}
            value={api.size}
            onChange={(e) => api.setSize(Number(e.target.value))}
            className="paint-size-slider accent-accent"
            aria-label={t('editor.paint.size')}
          />
          <span className="paint-size-value">{api.size}</span>
        </label>
      </ToolbarGroup>

      {features.symmetry && (<>
        <ToolbarDivider />
        <ToolbarGroup>
          <PopoverButton
            icon={<FlipHorizontal2 size={14} />}
            title={t('editor.paint.symmetry.title')}
            active={api.symmetry.kind !== 'off'}
          >
            {(close) => <SymmetryPanel value={api.symmetry} onChange={api.setSymmetry} close={close} />}
          </PopoverButton>
        </ToolbarGroup>
      </>)}

      {boxShape && (<>
        <ToolbarDivider />
        <ToolbarGroup>
          <ToolbarBtn
            onClick={() => api.setFilled(!api.filled)}
            active={api.filled}
            title={t(api.filled ? 'editor.paint.filled' : 'editor.paint.outlined')}
          >
            {api.filled ? <Square size={14} fill="currentColor" /> : <SquareDashed size={14} />}
          </ToolbarBtn>
          {cornered && (
            <ToolbarStepper
              value={api.sides}
              min={MIN_SIDES}
              max={MAX_SIDES}
              onChange={api.setSides}
              label={t(api.tool === 'star' ? 'editor.paint.points' : 'editor.paint.corners')}
            />
          )}
        </ToolbarGroup>
      </>)}

      <div className="editor-toolbar-end">
        {background && <BackgroundPanel value={background.value} onChange={background.onChange} images={background.images} />}
        <PopoverButton icon={<Grid3x3 size={14} />} title={t('editor.paint.grid.title')} active={api.grid.visible || api.grid.snap}>
          {() => <GridPanel value={api.grid} onChange={api.setGrid} />}
        </PopoverButton>
        {features.layers && (
          <ToolbarBtn onClick={onToggleLayers} active={layersOpen} title={t('editor.paint.layers')}>
            <Layers size={14} />
            {api.doc.layers.length > 1 && <span className="editor-toolbar-btn-label tabular-nums">{api.doc.layers.length}</span>}
          </ToolbarBtn>
        )}
        {features.clear && (
          <ToolbarBtn onClick={api.clear} title={t('editor.paint.clear')}>
            <Trash2 size={14} />
          </ToolbarBtn>
        )}
        {end}
      </div>
    </div>
  );
}

/** Off, mirrored, four quarters, or radial with its number of rays. */
function SymmetryPanel({ value, onChange, close }: { value: Symmetry; onChange: (value: Symmetry) => void; close: () => void }) {
  const { t } = useTranslation();
  const rays = value.kind === 'radial' ? value.rays : 6;
  const options: { kind: Symmetry['kind']; label: string }[] = [
    { kind: 'off', label: t('editor.paint.symmetry.off') },
    { kind: 'mirror', label: t('editor.paint.symmetry.mirror') },
    { kind: 'quad', label: t('editor.paint.symmetry.quad') },
    { kind: 'radial', label: t('editor.paint.symmetry.radial') },
  ];
  return (
    <div className="paint-symmetry">
      {options.map((o) => (
        <button
          key={o.kind}
          type="button"
          className={`paint-symmetry-option${value.kind === o.kind ? ' paint-symmetry-option--active' : ''}`}
          onClick={() => {
            onChange(o.kind === 'radial' ? { kind: 'radial', rays } : { kind: o.kind } as Symmetry);
            if (o.kind !== 'radial') close();
          }}
        >
          {o.label}
        </button>
      ))}
      {value.kind === 'radial' && (
        <div className="paint-symmetry-rays">
          <span>{t('editor.paint.symmetry.rays')}</span>
          <ToolbarStepper value={rays} min={MIN_RAYS} max={MAX_RAYS} onChange={(n) => onChange({ kind: 'radial', rays: n })} label={t('editor.paint.symmetry.rays')} />
        </div>
      )}
    </div>
  );
}

/** Showing the grid, snapping to it, and its cells across. */
function GridPanel({ value, onChange }: { value: PaintGrid; onChange: (value: PaintGrid) => void }) {
  const { t } = useTranslation();
  return (
    <div className="paint-symmetry">
      <label className="paint-check">
        <input type="checkbox" checked={value.visible} onChange={(e) => onChange({ ...value, visible: e.target.checked })} className="accent-accent" />
        <span>{t('editor.paint.grid.show')}</span>
      </label>
      <label className="paint-check">
        <input type="checkbox" checked={value.snap} onChange={(e) => onChange({ ...value, snap: e.target.checked })} className="accent-accent" />
        <span>{t('editor.paint.grid.snap')}</span>
      </label>
      <div className="paint-symmetry-rays">
        <span>{t('editor.paint.grid.cells')}</span>
        <ToolbarStepper
          value={value.cells}
          min={MIN_GRID_CELLS}
          max={MAX_GRID_CELLS}
          onChange={(cells) => onChange({ ...value, cells })}
          label={t('editor.paint.grid.cells')}
        />
      </div>
    </div>
  );
}
