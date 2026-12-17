import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Box, CopyPlus, Files, FolderOpen, Images, Languages, LayoutGrid, Link2, Lock, Settings, SquareCheckBig, Tag,
  type LucideIcon,
} from 'lucide-react';
import type { KindSelection } from '../../lib/dbBackup';

/**
 * The packing list of a whole vault as cards — the export's "What comes
 * along" and the restore's "What comes back". The entries are
 * one wide card whose categories are tapped; every other kind is a card of
 * its own in three columns, with its number. A kind that chosen entries need
 * but that is left out gets an amber edge; the entries card names what they
 * need and adds a kind with a click. What each card says about the vault
 * ("comes along", "stays", "is deleted") is the caller's: `badge`.
 */

/** The kinds the cards show besides the entries: the eight of `KindSelection` and the settings. */
export type CardKind = keyof KindSelection | 'includeSettings';

export const KIND_ICONS: Record<CardKind, LucideIcon> = {
  includeTasks: SquareCheckBig,
  includeCategories: FolderOpen,
  includeTemplates: CopyPlus,
  includeViews: LayoutGrid,
  includeBlocks: Box,
  includeTags: Tag,
  includeImages: Images,
  includeLexicon: Languages,
  includeSettings: Settings,
};

/** What a card says about the vault: comes along, stays as it is, comes back from the file, is deleted. */
export type KindBadge = 'add' | 'keep' | 'back' | 'reset' | 'lose';

export interface KindCard {
  kind: CardKind;
  chosen: boolean;
  /** The number, or a word ("all groups"). */
  detail: string;
  /** The file does not carry it: the card cannot be chosen. */
  unavailable?: boolean;
  badge?: KindBadge;
  /** Chosen entries need it and it is left out: amber edge and this line. */
  warn?: string;
}

export interface CategoryChip {
  id: string;
  label: string;
  emoji?: string;
  count: number;
  on: boolean;
}

/** One thing the chosen entries need — "Categories", "Tags fehlt", "Images (here already)". */
export interface EntryNeed {
  kind: CardKind;
  /** Left out, and the entries lose it. */
  missing: boolean;
  /** Left out, but the vault has what they need. */
  here?: boolean;
}

/** The label of a kind. */
export function kindLabel(t: (key: string) => string, kind: CardKind | 'entries'): string {
  return t(`packing.kind.${kind}`);
}

export default function KindCards({ title, entries, cards, onToggle, onAll, children }: {
  title: string;
  entries: {
    chosen: number;
    total: number;
    chips: CategoryChip[];
    onChip: (id: string) => void;
    onAll: (on: boolean) => void;
    needs: EntryNeed[];
    /** A line under the chips in place of the needs — the restore's "replaced: …". */
    note?: ReactNode;
  };
  cards: KindCard[];
  onToggle: (kind: CardKind) => void;
  onAll: (on: boolean) => void;
  /** Below the cards — the export's trash and period. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const entriesState = entries.chosen === 0 ? 'none' : entries.chosen === entries.total ? 'all' : 'some';
  return (
    <section className="space-y-2">
      <div className="flex items-center">
        <p className="label-xs">{title}</p>
        <span className="kind-cards-all">
          <button type="button" onClick={() => onAll(true)}>{t('packing.all')}</button>
          {' · '}
          <button type="button" onClick={() => onAll(false)}>{t('packing.none')}</button>
        </span>
      </div>

      <div className={`kind-card kind-card--wide${entriesState === 'none' ? '' : ' kind-card--on'}`}>
        <label className="kind-card-head">
          <Files size={16} className="shrink-0" />
          <span className="kind-card-title">{kindLabel(t, 'entries')}</span>
          <span className="kind-card-detail">{t('packing.ofTotal', { chosen: entries.chosen, total: entries.total })}</span>
          <input
            type="checkbox"
            className="block-checkbox ml-auto"
            checked={entriesState !== 'none'}
            ref={(el) => { if (el) el.indeterminate = entriesState === 'some'; }}
            onChange={() => entries.onAll(entriesState !== 'all')}
            aria-label={kindLabel(t, 'entries')}
          />
        </label>
        {entries.chips.length > 0 && (
          <div className="kind-card-chips">
            {entries.chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={chip.on}
                className={`kind-chip${chip.on ? ' kind-chip--on' : ''}`}
                onClick={() => entries.onChip(chip.id)}
              >
                {chip.emoji && <span>{chip.emoji}</span>}
                {chip.label}
                <em>{chip.count}</em>
              </button>
            ))}
          </div>
        )}
        {entries.note ?? (entries.needs.length > 0 && (
          <p className="kind-card-needs">
            <Link2 size={12} className="shrink-0" />
            {t('packing.needs')}
            {entries.needs.map((need, i) => (
              <span key={need.kind} className="inline-flex items-center gap-1.5">
                {i > 0 && <span aria-hidden>·</span>}
                {need.missing ? (
                  <button type="button" className="kind-need kind-need--missing" onClick={() => onToggle(need.kind)} title={t('packing.addKind')}>
                    {t('packing.missing', { kind: kindLabel(t, need.kind) })}
                  </button>
                ) : (
                  <b className="kind-need">
                    {kindLabel(t, need.kind)}
                    {need.here && <span className="kind-need-here"> {t('packing.here')}</span>}
                  </b>
                )}
              </span>
            ))}
          </p>
        ))}
      </div>

      <div className="kind-cards">
        {cards.map((card) => {
          const Icon = KIND_ICONS[card.kind];
          const tone = card.unavailable ? ' kind-card--off' : card.chosen ? ' kind-card--on' : card.warn ? ' kind-card--warn' : '';
          return (
            <label key={card.kind} className={`kind-card${tone}`}>
              <span className="kind-card-head">
                <Icon size={16} className="shrink-0" />
                <input
                  type="checkbox"
                  className="block-checkbox ml-auto"
                  checked={card.chosen && !card.unavailable}
                  disabled={card.unavailable}
                  onChange={() => onToggle(card.kind)}
                  aria-label={kindLabel(t, card.kind)}
                />
              </span>
              <span className="kind-card-title">{kindLabel(t, card.kind)}</span>
              <span className="kind-card-detail">{card.detail}</span>
              {card.warn && <span className="kind-card-warn">{card.warn}</span>}
              {card.badge && (
                <span className={`kind-badge kind-badge--${card.badge}`}>
                  {card.badge === 'keep' && <Lock size={12} />}
                  {t(`packing.badge.${card.badge}`)}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {children}
    </section>
  );
}
