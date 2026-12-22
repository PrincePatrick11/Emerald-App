import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from '../../../../lib/emeraldIconSet';
import SearchField from '../../../ui/SearchField';
import { SYMBOL_PACKS, type SymbolDef } from './packs';
import { OWN_PACK, useSymbolLibrary } from './library';

/** The pack shown last, for the next time the library opens. */
let lastPack = SYMBOL_PACKS[0].id;

/** A symbol's name: its own, or the translation of its id `pack.name`. */
export function symbolName(id: string, t: (key: string) => string, own?: string): string {
  return own ?? t(`symbols.${id}`);
}

/**
 * A symbol drawn small, in the current text colour. With `fit` the drawing
 * fills the square instead of sitting where it was drawn in its 100 × 100 box —
 * for previews of the collection, where a small drawing would otherwise be a speck.
 */
export function SymbolGlyph({ d, solid, weight = 5, size = 28, fit = false }: {
  d: string;
  solid?: string;
  weight?: number;
  size?: number;
  fit?: boolean;
}) {
  const ref = useRef<SVGGElement>(null);
  const [viewBox, setViewBox] = useState('0 0 100 100');
  const stroke = Math.max(2.5, weight * 1.2);
  useLayoutEffect(() => {
    if (!fit || !ref.current) return;
    const box = ref.current.getBBox();
    if (!box.width && !box.height) return;
    // Room for half the stroke on every side, so its edges are not cut off.
    const side = Math.max(box.width, box.height) + stroke + 4;
    setViewBox(`${box.x + box.width / 2 - side / 2} ${box.y + box.height / 2 - side / 2} ${side} ${side}`);
  }, [fit, d, solid, stroke]);
  return (
    <svg viewBox={viewBox} width={size} height={size} aria-hidden>
      <g ref={ref}>
        {solid && <path d={solid} fill="currentColor" />}
        <path d={d} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/**
 * The symbol library: the packs as tabs, a search over every pack by name,
 * and the symbols in a grid. A click picks one.
 */
export default function SymbolPicker({ onPick, current }: { onPick: (symbol: SymbolDef) => void; current?: string }) {
  const { t } = useTranslation();
  const library = useSymbolLibrary();
  const packs = useMemo(
    () => (library ? [{ id: OWN_PACK, symbols: library.own }, ...SYMBOL_PACKS] : SYMBOL_PACKS),
    [library],
  );
  const [pack, setPack] = useState(() => (packs.some((p) => p.id === lastPack) ? lastPack : SYMBOL_PACKS[0].id));
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return packs.find((p) => p.id === pack)?.symbols ?? [];
    return packs.flatMap((p) => p.symbols).filter((s) => symbolName(s.id, t, s.name).toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
  }, [packs, pack, query, t]);

  return (
    <div className="canvas-symbols">
      <SearchField
        value={query}
        onValueChange={setQuery}
        placeholder={t('symbols.search')}
        // The canvas editor's letters pick tools; typing here must not.
        onKeyDown={(e) => e.stopPropagation()}
        autoFocus
      />
      {!query.trim() && (
        <div className="canvas-symbols-packs" role="tablist">
          {packs.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={pack === p.id}
              className={`canvas-symbols-pack${pack === p.id ? ' canvas-symbols-pack--active' : ''}`}
              onClick={() => { setPack(p.id); lastPack = p.id; }}
            >
              {t(`symbols.packs.${p.id}`)}
            </button>
          ))}
        </div>
      )}
      <div className="canvas-symbols-grid">
        {shown.map((s) => (
          <div key={s.id} className="canvas-symbols-cell">
            <button
              type="button"
              className={`canvas-symbols-item${current === s.id ? ' canvas-symbols-item--active' : ''}`}
              title={symbolName(s.id, t, s.name)}
              onClick={() => onPick(s)}
            >
              <SymbolGlyph d={s.d} solid={s.solid} weight={s.weight} />
            </button>
            {library && s.id.startsWith(`${OWN_PACK}.`) && (
              <button
                type="button"
                className="canvas-symbols-remove"
                title={t('symbols.remove')}
                onClick={() => library.remove(s.id.slice(OWN_PACK.length + 1))}
              >
                <Trash2 size={10} />
              </button>
            )}
          </div>
        ))}
        {!shown.length && (
          <p className="canvas-symbols-empty">{t(!query.trim() && pack === OWN_PACK ? 'symbols.ownEmpty' : 'symbols.none')}</p>
        )}
      </div>
    </div>
  );
}
