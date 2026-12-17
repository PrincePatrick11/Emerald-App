import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import BlockCheckbox from '../../blocks/BlockCheckbox';
import { KINDS, vaultKindCounts, type BackupOptions, type EntryFact, type KindCounts } from '../../../lib/dbBackup';
import { useCategoryStore } from '../../../store/categoryStore';
import { categoryLabel } from '../../../lib/categories';
import { getDb } from '../../../lib/db';
import { listImageFiles } from '../../../lib/images';
import { formatBytes } from '../../../lib/helpers';
import { chosenFacts, entryNeeds } from '../../../lib/kindNeeds';
import DateField from '../../ui/DateField';
import KindCards, { type CardKind, type KindCard } from '../KindCards';

/**
 * What a database export takes along, under "Advanced": the packing list as
 * cards — the entries by category, every other kind on its own, the
 * settings —, then the trash and a period. Under "Normal" all of it goes,
 * except the trash.
 */
export default function VaultExportOptions({ options, onChange }: {
  options: BackupOptions;
  onChange: (next: BackupOptions) => void;
}) {
  const { t } = useTranslation();
  const vaultCategories = useCategoryStore((s) => s.categories);
  const [numbers, setNumbers] = useState<{ counts: KindCounts; entryFacts: EntryFact[] } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const found = await vaultKindCounts(await getDb(), await listImageFiles().catch(() => []));
      if (live) setNumbers(found);
    })().catch((err: unknown) => console.warn('[export] counting the vault failed', err));
    return () => { live = false; };
  }, []);

  const facts = numbers?.entryFacts ?? [];
  const limits = { includeDeleted: options.includeDeleted, dateFrom: options.dateFrom, dateTo: options.dateTo };
  const inScope = chosenFacts(facts, { categoryIds: null, includeUncategorized: true }, limits);
  const chosen = chosenFacts(facts, options, limits);
  const countIn = (id: string | null) => inScope.filter((f) => f.category === id).length;
  const isOn = (id: string) => options.categoryIds === null || options.categoryIds.includes(id);
  const uncategorized = countIn(null);
  // Only categories with entries to take: an empty one has nothing to choose.
  const chips = [
    ...vaultCategories.map((c) => ({ id: c.id, label: categoryLabel(t, c), emoji: c.emoji, count: countIn(c.id), on: isOn(c.id) })),
    { id: '', label: t('categories.uncategorized'), count: uncategorized, on: options.includeUncategorized },
  ].filter((chip) => chip.count > 0);
  const needs = entryNeeds(chosen, options);

  const toggleChip = (id: string) => {
    if (id === '') {
      onChange({ ...options, includeUncategorized: !options.includeUncategorized });
      return;
    }
    const on = vaultCategories.filter((c) => isOn(c.id)).map((c) => c.id);
    const next = isOn(id) ? on.filter((c) => c !== id) : [...on, id];
    onChange({ ...options, categoryIds: next.length === vaultCategories.length ? null : next });
  };
  const allEntries = (on: boolean): Partial<BackupOptions> => ({ categoryIds: on ? null : [], includeUncategorized: on });
  const toggle = (kind: CardKind) => onChange({ ...options, [kind]: !options[kind] });
  const setAll = (on: boolean) => onChange({
    ...options,
    ...allEntries(on),
    ...Object.fromEntries(KINDS.map((key) => [key, on])),
    includeSettings: on,
  });

  const counts = numbers?.counts;
  const number = (kind: (typeof KINDS)[number]) => {
    if (!counts) return '…';
    if (kind === 'includeImages' && counts.imageBytes) return `${counts.includeImages} · ${formatBytes(counts.imageBytes, [t('common.bytes'), t('common.kilobytes'), t('common.megabytes')])}`;
    return String(counts[kind]);
  };
  const cards: KindCard[] = [
    ...KINDS.map((kind) => {
      const need = needs.find((n) => n.kind === kind && n.missing);
      return {
        kind,
        chosen: options[kind],
        detail: number(kind),
        warn: need ? t(`packing.warn.${kind}`, { count: need.losing }) : undefined,
      };
    }),
    { kind: 'includeSettings', chosen: !!options.includeSettings, detail: t('packing.allGroups') },
  ];

  return (
    <div className="space-y-5">
      <KindCards
        title={t('packing.title.export')}
        entries={{
          chosen: chosen.length,
          total: inScope.length,
          chips,
          onChip: toggleChip,
          onAll: (on) => onChange({ ...options, ...allEntries(on) }),
          needs,
        }}
        cards={cards}
        onToggle={toggle}
        onAll={setAll}
      >
        {/* The one row that takes along what was thrown away gets the warning colour. */}
        <div className="pt-1">
          <BlockCheckbox
            checked={options.includeDeleted}
            onChange={() => onChange({ ...options, includeDeleted: !options.includeDeleted })}
            label={t('settings.includeDeleted')}
            tone="danger"
          />
        </div>
      </KindCards>

      <div className="space-y-2">
        <p className="label-xs">{t('settings.exportPeriod')}</p>
        <VaultPeriod options={options} onChange={onChange} />
      </div>
    </div>
  );
}

function VaultPeriod({ options, onChange }: {
  options: BackupOptions;
  onChange: (next: BackupOptions) => void;
}) {
  const { t } = useTranslation();
  // Presentation only: the export reads just `dateFrom`/`dateTo`, and empty
  // means "no limit" there. On ⇒ both fields empty; off ⇒ they may stay empty
  // and then still include everything — the checkbox only enables the fields.
  const [allTime, setAllTime] = useState(options.dateFrom === '' && options.dateTo === '');
  return (
    <>
      <BlockCheckbox
        checked={allTime}
        onChange={(next) => {
          setAllTime(next);
          if (next) onChange({ ...options, dateFrom: '', dateTo: '' });
        }}
        label={t('settings.exportAllTime')}
        hint={t('settings.exportAllTimeHint')}
        tone="warning"
      />
      <div className={`flex gap-3 items-center ${allTime ? 'opacity-50' : ''}`}>
        {(['dateFrom', 'dateTo'] as const).map((key) => (
          <div key={key} className="flex-1">
            <label className="label-xs block mb-2">{t(key === 'dateFrom' ? 'settings.dateFrom' : 'settings.dateTo')}</label>
            <DateField
              value={options[key]}
              disabled={allTime}
              onChange={(iso) => onChange({ ...options, [key]: iso })}
              ariaLabel={t(key === 'dateFrom' ? 'settings.dateFrom' : 'settings.dateTo')}
              className="input-field settings-field w-full"
            />
          </div>
        ))}
      </div>
    </>
  );
}

/** How many of a database export's kinds are chosen — the entries, eight kinds, the settings and the trash. */
export function vaultKindsChosen(options: BackupOptions): { chosen: number; total: number } {
  const entries = options.includeUncategorized || options.categoryIds === null || options.categoryIds.length > 0;
  // The Trash is a choice about the entries, not a kind of its own.
  const flags = [entries, ...KINDS.map((key) => options[key]), !!options.includeSettings];
  return { chosen: flags.filter(Boolean).length, total: flags.length };
}
