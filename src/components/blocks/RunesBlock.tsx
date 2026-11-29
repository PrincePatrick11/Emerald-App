import { GripVertical, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePointerReorder } from '../../hooks/usePointerReorder';
import {
  canAddRune, parseRunes, runeLine, runeMeaningKey, runeNameKey, runeSigns, shownRuneParts, withRunes, type Rune,
} from '../../lib/blocks/runes';
import GlyphPicker from '../ui/GlyphPicker';
import type { BlockViewProps } from './blockViews';

/**
 * The runes block (`core.runes`): the chosen runes in their order, each its
 * sign with — as the block's settings say — its name and meaning. While
 * editing a rune is added from a picker of its alphabet, moved by its grip
 * and removed by its ×; the same rune may come more than once. Read mode with
 * neither names nor meanings shows the signs in one line.
 */
export default function RunesBlock({ block, isEditing, onBlockChange }: BlockViewProps) {
  const { t, i18n } = useTranslation();
  const { alphabet, runes } = parseRunes(block);
  const shown = shownRuneParts(block);
  // A rune may come twice: the position is what tells two apart.
  const items = runes.map((rune, index) => ({ id: String(index), index, rune }));
  const write = (next: readonly Rune[]) => onBlockChange(withRunes(block, next, t));
  const { listRef, visualItems, draggingId, startDrag } = usePointerReorder(items, (ordered) => write(ordered.map((item) => item.rune)));

  if (!isEditing) {
    if (!runes.length) return null;
    if (!shown.names && !shown.meanings) {
      return <p className="runes-block-signs" title={runes.map((r) => t(runeNameKey(alphabet, r))).join(' · ')}>{runeSigns(block)}</p>;
    }
  }

  // English is bundled with the app, so a search in English finds the meanings in every language.
  const english = i18n.getFixedT('en');
  const matches = (rune: Rune, query: string) => !query
    || [rune.name, t(runeNameKey(alphabet, rune)), t(runeMeaningKey(alphabet, rune)), english(runeMeaningKey(alphabet, rune))]
      .some((text) => text.toLowerCase().includes(query));

  return (
    <div className="runes-block">
      {runes.length > 0 && (
        <div ref={listRef} className="runes-block-list">
          {visualItems.map((item) => (
            <div key={item.id} className={draggingId === item.id ? 'opacity-50' : undefined}>
              <div className="runes-block-row">
                {isEditing && (
                  <span
                    onPointerDown={(e) => startDrag(e, item.id)}
                    title={t('blocks.dragToMove')}
                    className="block-row-action cursor-grab active:cursor-grabbing touch-none"
                  >
                    <GripVertical size={12} />
                  </span>
                )}
                <span className="runes-block-sign" aria-hidden="true">{item.rune.sign}</span>
                <span className="runes-block-text">
                  {shown.names && <span className="runes-block-name">{t(runeNameKey(alphabet, item.rune))}</span>}
                  {shown.meanings && <span className="runes-block-meaning">{t(runeMeaningKey(alphabet, item.rune))}</span>}
                  {/* Neither shown: the name stays for a screen reader. */}
                  {!shown.names && !shown.meanings && <span className="sr-only">{t(runeNameKey(alphabet, item.rune))}</span>}
                </span>
                {isEditing && (
                  <button
                    type="button"
                    className="block-row-action"
                    onClick={() => write(runes.filter((_, i) => i !== item.index))}
                    title={t('blocks.types.runes.remove')}
                    aria-label={t('blocks.types.runes.remove')}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {/* Beyond the limit the block would no longer be readable. */}
      {isEditing && canAddRune(runes) && (
        <GlyphPicker
          size="lg"
          wrapperClassName="relative self-start"
          searchPlaceholder={t('blocks.types.runes.search')}
          emptyText={t('blocks.types.runes.noResults')}
          cells={(query) => alphabet.runes.filter((rune) => matches(rune, query)).map((rune) => ({
            key: rune.id,
            content: rune.sign,
            active: false,
            label: runeLine(alphabet, rune, t),
            onPick: () => write([...runes, rune]),
          }))}
          trigger={({ toggle }) => (
            <button type="button" className="block-insert-btn" onClick={toggle}>
              <Plus size={12} />
              <span>{t('blocks.types.runes.add')}</span>
            </button>
          )}
        />
      )}
    </div>
  );
}
