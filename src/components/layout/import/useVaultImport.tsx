import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Info } from '../../../lib/emeraldIconSet';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import BlockCheckbox from '../../blocks/BlockCheckbox';
import { VaultLocationRow } from '../PickerRows';
import SettingsChoiceButton from '../settings/SettingsChoiceButton';
import { SettingsCheckboxGrid } from '../settings/SettingsSection';
import KindCards, { kindLabel, type CardKind, type KindBadge, type KindCard } from '../KindCards';
import { VAULT_KEY_CANCELLED } from '../../../store/vaultKeyStore';
import { useCategoryStore } from '../../../store/categoryStore';
import { useTagStore } from '../../../store/tagStore';
import { keyErrorOf } from '../../../lib/vaultKeys';
import { NEW_VAULT_TARGET_ERROR_KEY, newVaultBaseDir, newVaultTarget, probeNewVaultTarget } from '../../../lib/vaultManager';
import {
  KINDS, allTypesIncluded, importDatabase,
  type ImportMode, type ImportTypeFilters, type OpenedVaultFile,
} from '../../../lib/dbBackup';
import { EmeraldNotice } from '../../../lib/emerald/file';
import type { SettingsGroup } from '../../../lib/vaultSettings';
import { VAULT_SETTING_GROUPS } from '../../../lib/settings/catalog';
import { withoutAutoLock } from '../../../lib/autoLock';
import { resolveOpenEdits } from '../../../lib/openEdits';
import { categoryKey, categoryLabel } from '../../../lib/categories';
import { STARTER_CATEGORY_IDS } from '../../../lib/schema';
import { chosenFacts, entryNeeds, type NeedContext } from '../../../lib/kindNeeds';

/**
 * The three ways, from safe to destructive: a new vault from the file (chosen
 * for every file, touches nothing here), merging the chosen content in, and
 * replacing the vault — which empties it and brings back only what is chosen.
 */
const MODES: readonly [ImportMode, string, string][] = [
  ['add-vault', 'settings.modeAddVault', 'settings.modeAddVaultDesc'],
  ['merge', 'settings.modeMerge', 'settings.modeMergeDesc'],
  ['replace', 'settings.modeReplace', 'settings.modeReplaceDesc'],
];

/** What "Replace vault" leaves as a new vault has it when not chosen — the built-in and starter categories, the four views, the built-in templates. */
const RESET_KINDS: ReadonlySet<CardKind> = new Set(['includeCategories', 'includeViews', 'includeTemplates']);

/** Every kind the restore counts: the entries, the eight of `KINDS`, the settings. */
const KIND_TOTAL = KINDS.length + 2;

export interface VaultImport {
  /** The choices, for the import window's body. */
  part: ReactNode;
  /** The mode chosen — the window's button turns red for `replace`. */
  mode: ImportMode;
  /** Whether the import can start — the new vault's folder is known. */
  ready: boolean;
  /** The window's footer line: how many kinds come, stay, go. */
  summary: string;
  /**
   * Imports the file. `false`: nothing happened and the window stays (edits
   * kept open, the new vault's password cancelled, its folder not usable —
   * then `error` says why). Other failures throw.
   */
  run: () => Promise<boolean>;
  /** Why the last attempt did not start — shown by the window. */
  error: string;
}

/**
 * The import window's part for a vault's content or a raw backup (`file`, open;
 * `null` while the window holds another kind): as a new vault, merged, or
 * replacing the vault. `advanced` adds the packing list — which of the content
 * comes along, as cards (`KindCards`) — and, when merging, which settings.
 * Each file starts with "As a new vault"; `newVaultOnly` (the vault picker's
 * "From backup", no vault open) offers only that way.
 */
export function useVaultImport({ file, advanced, newVaultOnly = false }: {
  file: OpenedVaultFile | null;
  advanced: boolean;
  newVaultOnly?: boolean;
}): VaultImport {
  const { t } = useTranslation();
  const [mode, setMode] = useState<ImportMode>('add-vault');
  const [newVaultName, setNewVaultName] = useState(() => t('settings.importedVault'));
  // Target folder of the new vault — the same mechanism as in the vault picker:
  // `{Documents}/Emerald Vaults` as the base, a folder chosen by hand overrides it.
  const [vaultBaseDir, setVaultBaseDir] = useState<string | null>(null);
  const [vaultBaseResolved, setVaultBaseResolved] = useState(false);
  const [vaultCustomPath, setVaultCustomPath] = useState<string | null>(null);
  const [typeFilters, setTypeFilters] = useState<ImportTypeFilters>(allTypesIncluded);
  // When merging, without a choice everything stays as set in the vault.
  const [settingsGroups, setSettingsGroups] = useState<SettingsGroup[]>([]);
  const [error, setError] = useState('');
  const localCategories = useCategoryStore((s) => s.categories);
  const localTags = useTagStore((s) => s.tags);

  // Every file starts afresh, as a new vault.
  const ticket = file?.ticket;
  useEffect(() => {
    setMode('add-vault');
    setNewVaultName(t('settings.importedVault'));
    setVaultCustomPath(null);
    setTypeFilters(allTypesIncluded());
    setSettingsGroups([]);
    setError('');
    // Only a new file resets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket]);

  // Like `openCreateRow` in the vault picker: resolve once so the row shows a
  // real path from the start — and before the import becomes clickable,
  // otherwise a quick click runs into the fallback `{appDataDir}/vaults/{id}`.
  useEffect(() => {
    let live = true;
    void newVaultBaseDir()
      .catch(() => null)
      .then((dir) => {
        if (!live) return;
        setVaultBaseDir(dir);
        setVaultBaseResolved(true);
      });
    return () => { live = false; };
  }, []);

  const vaultName = newVaultName.trim() || t('settings.importedVault');

  async function run(): Promise<boolean> {
    if (!file) return false;
    // Replace and "New vault" close every tab — first settle what happens to
    // edits in progress. Merge leaves them open.
    if (mode !== 'merge' && !(await resolveOpenEdits())) return false;
    setError('');
    const vaultTarget = mode === 'add-vault' ? newVaultTarget(vaultBaseDir, vaultCustomPath, vaultName) : null;
    // The same check as when creating a vault — and before the import
    // touches anything: afterwards the new vault would already be in the
    // list while its folder can never come into being.
    if (vaultTarget) {
      const problem = await probeNewVaultTarget(vaultTarget);
      if (problem) {
        setError(t(NEW_VAULT_TARGET_ERROR_KEY[problem]));
        return false;
      }
    }
    // Normal brings everything; the choice of content is Advanced's.
    // On a merge the Settings card stands for the chosen groups, not for the switch.
    const mergeGroups = mode === 'merge' && advanced ? settingsGroups : [];
    const filters = !advanced ? allTypesIncluded()
      : mode === 'merge' ? { ...typeFilters, includeSettings: mergeGroups.length > 0 }
      : typeFilters;
    try {
      // No lock after a while without input in the middle of it.
      await withoutAutoLock(() => importDatabase(
        file,
        mode,
        mode === 'add-vault' ? { name: vaultName, path: vaultTarget ?? undefined } : undefined,
        filters,
        mergeGroups,
      ));
      return true;
    } catch (err) {
      // Cancelled at the new vault's password: not an error, just no import.
      if (keyErrorOf(err) === VAULT_KEY_CANCELLED) return false;
      throw err instanceof EmeraldNotice ? err : new EmeraldNotice(String(err));
    }
  }

  if (!file) return { part: null, mode, ready: false, summary: '', run, error };
  const { preview } = file;

  // ── The packing list ──
  const categories = preview.categories.filter((c) => preview.entryCounts[c.id]);
  const isOn = (id: string) => typeFilters.categoryIds === null || typeFilters.categoryIds.includes(id);
  const chosen = chosenFacts(preview.entryFacts, typeFilters);
  const entriesChosen = chosen.length > 0;
  // On a merge the vault's own categories of the same name take the file's,
  // tags only by ID (as `importTagsAndRemap` keeps them with Tags unticked).
  // A new or emptied vault has the built-in and starter categories, by ID.
  const fileCats = new Map(preview.categories.map((c) => [c.id, c]));
  const seeded = (id: string) => !!fileCats.get(id)?.is_builtin || STARTER_CATEGORY_IDS.has(id);
  const needContext: NeedContext = mode !== 'merge' ? { categoryHere: seeded } : (() => {
    const catIds = new Set(localCategories.map((c) => c.id));
    const catNames = new Set(localCategories.map((c) => categoryKey(categoryLabel(t, c))));
    const tagIds = new Set(localTags.map((tag) => tag.id));
    return {
      categoryHere: (id) => {
        const c = fileCats.get(id);
        return catIds.has(id) || (!!c && catNames.has(categoryKey(categoryLabel(t, c))));
      },
      tagHere: (id) => tagIds.has(id),
    };
  })();
  const needs = entryNeeds(chosen, typeFilters, needContext);
  const settingsChosen = mode === 'merge' ? settingsGroups.length > 0 : typeFilters.includeSettings;

  const badgeOf = (chosenKind: boolean, available: boolean, kind: CardKind): KindBadge | undefined => {
    const comes = chosenKind && available;
    if (mode === 'merge') return comes ? 'add' : 'keep';
    if (mode === 'replace') return comes ? 'back' : kind === 'includeSettings' ? 'keep' : RESET_KINDS.has(kind) ? 'reset' : 'lose';
    return undefined;
  };
  const cards: KindCard[] = [
    ...KINDS.map((kind) => {
      const need = needs.find((n) => n.kind === kind && n.missing);
      const available = preview.has[kind];
      return {
        kind,
        chosen: typeFilters[kind],
        unavailable: !available,
        detail: available ? String(preview.counts[kind]) : t('packing.notInFile'),
        badge: badgeOf(typeFilters[kind], available, kind),
        warn: need && available ? t(`packing.warn.${kind}`, { count: need.losing }) : undefined,
      };
    }),
    {
      kind: 'includeSettings',
      chosen: settingsChosen,
      unavailable: !preview.hasSettings,
      detail: preview.hasSettings ? t('packing.inFile') : t('packing.notInFile'),
      badge: badgeOf(settingsChosen, preview.hasSettings, 'includeSettings'),
    },
  ];

  const setEntries = (on: boolean) => setTypeFilters((f) => ({ ...f, categoryIds: on ? null : [], includeUncategorized: on }));
  const toggleChip = (id: string) => setTypeFilters((f) => {
    if (id === '') return { ...f, includeUncategorized: !f.includeUncategorized };
    // From the state of the moment: two quick taps both count.
    const onNow = (c: string) => f.categoryIds === null || f.categoryIds.includes(c);
    const on = categories.filter((c) => onNow(c.id)).map((c) => c.id);
    const next = onNow(id) ? on.filter((c) => c !== id) : [...on, id];
    return { ...f, categoryIds: next.length === categories.length ? null : next };
  });
  const toggleKind = (kind: CardKind) => {
    if (kind === 'includeSettings' && mode === 'merge') {
      setSettingsGroups((groups) => (groups.length ? [] : VAULT_SETTING_GROUPS.map((g) => g.id)));
      return;
    }
    setTypeFilters((f) => ({ ...f, [kind]: !f[kind] }));
  };
  const setAll = (on: boolean) => {
    const kinds = Object.fromEntries(KINDS.map((k) => [k, on]));
    setTypeFilters({ ...allTypesIncluded(), ...kinds, categoryIds: on ? null : [], includeUncategorized: on, includeSettings: on });
    if (mode === 'merge') setSettingsGroups(on && preview.hasSettings ? VAULT_SETTING_GROUPS.map((g) => g.id) : []);
  };

  // ── What comes, stays, goes ──
  const comes = cards.filter((c) => c.chosen && !c.unavailable);
  const comeCount = comes.length + (entriesChosen ? 1 : 0);
  // Not chosen on a replace: settings stay, categories, views and templates start as in a new vault, the rest is gone.
  const notComing = cards.filter((c) => c.kind !== 'includeSettings' && !(c.chosen && !c.unavailable));
  const resetKinds = notComing.filter((c) => RESET_KINDS.has(c.kind));
  const loseKinds = notComing.filter((c) => !RESET_KINDS.has(c.kind));
  const summary = !advanced ? t('exportMenu.wholeVault')
    : mode === 'merge' ? `${t('packing.footer.merge', { count: comeCount })} · ${t('packing.footer.keep', { count: KIND_TOTAL - comeCount })}`
    : mode === 'replace' ? `${t('packing.footer.replace', { count: comeCount })} · ${t('packing.footer.lose', { count: loseKinds.length + (entriesChosen ? 0 : 1) })}`
    : t('packing.footer.newVault', { chosen: comeCount, total: KIND_TOTAL });

  const list = (items: string[]) => items.join(' · ');
  const entriesText = typeFilters.categoryIds === null && typeFilters.includeUncategorized
    ? t('packing.entriesAll')
    : t('packing.entriesIn', {
      list: [...categories.filter((c) => isOn(c.id)).map((c) => categoryLabel(t, c)),
        ...(typeFilters.includeUncategorized && preview.uncategorizedCount ? [t('categories.uncategorized')] : [])].join(', '),
    });
  const backItems = [...(entriesChosen ? [entriesText] : []), ...comes.filter((c) => c.kind !== 'includeSettings').map((c) => kindLabel(t, c.kind))];
  const allEntriesChosen = chosen.length === preview.entriesCount;
  const loseItems = [
    ...(!entriesChosen ? [kindLabel(t, 'entries')] : !allEntriesChosen ? [t('packing.otherEntries')] : []),
    ...loseKinds.map((c) => kindLabel(t, c.kind)),
  ];
  const replaceText = !advanced
    ? t('packing.note.replaceAll')
    : [
      backItems.length ? t('packing.note.replaceBack', { list: list(backItems) }) : t('packing.note.replaceNothing'),
      loseItems.length ? t('packing.note.replaceLose', { list: list(loseItems) }) : '',
      resetKinds.length ? t('packing.note.replaceReset', { list: list(resetKinds.map((c) => kindLabel(t, c.kind))) }) : '',
    ].filter(Boolean).join(' ');

  const part = (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="label-xs mb-2">{t('settings.importMode')}</p>
        <div className="import-modes">
          {MODES.filter(([value]) => !newVaultOnly || value === 'add-vault').map(([value, labelKey, descKey]) => (
            <SettingsChoiceButton
              key={value}
              active={mode === value}
              onClick={() => { setMode(value); setError(''); }}
              layout="card"
              className={`block w-full text-left px-3 py-2${value === 'replace' ? ' import-mode-danger' : ''}`}
            >
              <span className="block text-xs font-medium import-mode-title">{t(labelKey)}</span>
              <span className="block text-xs mt-0.5 text-muted">{t(descKey)}</span>
            </SettingsChoiceButton>
          ))}
        </div>
      </div>

      {mode === 'add-vault' && (
        <div className="space-y-2">
          <div>
            <label className="label-xs block mb-2">{t('settings.newVaultName')}</label>
            <input
              type="text"
              value={newVaultName}
              onChange={(e) => setNewVaultName(e.target.value)}
              placeholder={t('vault.namePlaceholder')}
              className="input-field settings-field"
            />
          </div>
          <div>
            <label className="label-xs block mb-2">{t('settings.newVaultLocation')}</label>
            <VaultLocationRow
              target={newVaultTarget(vaultBaseDir, vaultCustomPath, vaultName)}
              customPath={vaultCustomPath}
              onPickFolder={async () => {
                const picked = await openDialog({ directory: true, multiple: false });
                if (typeof picked !== 'string') return;
                setVaultCustomPath(picked);
                // Like `pickFolder` in the vault picker: the correction
                // takes the old error message away immediately.
                setError('');
              }}
              onResetFolder={() => setVaultCustomPath(null)}
            />
          </div>
        </div>
      )}

      {advanced && (
        <KindCards
          title={t(mode === 'merge' ? 'packing.title.merge' : 'packing.title.import')}
          entries={{
            chosen: chosen.length,
            total: preview.entriesCount,
            chips: [
              ...categories.map((c) => ({ id: c.id, label: categoryLabel(t, c), emoji: c.emoji, count: preview.entryCounts[c.id], on: isOn(c.id) })),
              ...(preview.uncategorizedCount ? [{ id: '', label: t('categories.uncategorized'), count: preview.uncategorizedCount, on: typeFilters.includeUncategorized }] : []),
            ],
            onChip: toggleChip,
            onAll: setEntries,
            needs,
          }}
          cards={cards}
          onToggle={toggleKind}
          onAll={setAll}
        />
      )}

      {/* The groups only when merging: Replace and New vault take the file's settings whole. */}
      {advanced && mode === 'merge' && preview.hasSettings && settingsGroups.length > 0 && (
        <SettingsCheckboxGrid label={t('settings.importSettings')}>
          {VAULT_SETTING_GROUPS.map(({ id: group, labelKey }) => {
            const active = settingsGroups.includes(group);
            return (
              <BlockCheckbox
                key={group}
                checked={active}
                onChange={() => setSettingsGroups((groups) => (active ? groups.filter((g) => g !== group) : [...groups, group]))}
                label={t(labelKey)}
              />
            );
          })}
        </SettingsCheckboxGrid>
      )}

      {mode === 'merge' && (
        <div className="flex items-start gap-2 text-xs rounded-lg border border-edge px-3 py-2 text-muted">
          <Info size={12} className="shrink-0 mt-0.5" />
          <span className="min-w-0">{t('packing.note.merge')}</span>
        </div>
      )}

      {/* Replace warning — the danger tokens, not amber: the warning
          announces permanent data loss, and red means destructive
          (design.md), in both themes. It names what comes back and what is gone. */}
      {mode === 'replace' && (
        <div className="flex items-start gap-2 text-xs rounded-lg border px-3 py-2 text-[var(--danger-text)] bg-[var(--danger-bg)] border-[var(--danger-border)]">
          <AlertTriangle size={12} className="shrink-0 mt-0.5" />
          <span className="min-w-0">
            {replaceText}
            {preview.hasSettings && (advanced ? typeFilters.includeSettings : true) && ` ${t('settings.modeReplaceSettingsWarning')}`}
            {` ${t('packing.note.replaceBackup')}`}
          </span>
        </div>
      )}
    </div>
  );

  return { part, mode, ready: vaultBaseResolved, summary, run, error };
}
