import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { LucideFolderOpen, LucideSearch, LucideSettings, LucideStar, LucideTag, LucideTrash2 } from 'lucide-react';
import { Download, Plus, X } from '../../../lib/emeraldIconSet';
import { useDeviceStore } from '../../../store/deviceStore';
import { withEnding } from '../../../lib/export';
import {
  ICON_NAMES, ICON_PACK_OPTIONS, MAX_CUSTOM_ICON_PACKS, MAX_ICON_PACK_FILE_BYTES,
  customIconPackSelection, iconPackTemplate, parseIconPackFile, resolveIconPack,
  type ActiveIconPack, type IconPackSelection,
} from '../../../lib/iconPacks';
import SettingsChoiceButton from '../settings/SettingsChoiceButton';
import SettingsSection, { SettingsCardBody, SettingsStatus } from '../settings/SettingsSection';

/** The symbols a pack is shown by, with lucide's own glyph for a pack that leaves one out. */
const SAMPLE = [
  { name: 'search', Lucide: LucideSearch },
  { name: 'categories', Lucide: LucideFolderOpen },
  { name: 'tags', Lucide: LucideTag },
  { name: 'star', Lucide: LucideStar },
  { name: 'trash', Lucide: LucideTrash2 },
  { name: 'settings', Lucide: LucideSettings },
] as const;

/** A pack in small: a row of symbols as it draws them — not as the pack in use does. */
function PackSample({ pack }: { pack: ActiveIconPack }) {
  return (
    <span className="start-icon-pack-sample" aria-hidden>
      {SAMPLE.map(({ name, Lucide }) => {
        const d = pack.icons[name];
        return d ? (
          <svg key={name} width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth={pack.strokeWidth} strokeLinecap="round" strokeLinejoin="round">
            <path d={d} />
          </svg>
        ) : <Lucide key={name} size={16} />;
      })}
    </span>
  );
}

type Status = { tone: 'error' | 'muted'; text: string } | null;

/**
 * The design section's icon packs (APP → Design), below the themes: a card per
 * pack with a row of its symbols — the built-in ones, then the imported ones —,
 * a plus to import one from a JSON file, and at the right the template to
 * start an own pack from and, for an imported pack, the cross to remove it.
 */
export default function DesignIconPacks() {
  const { t } = useTranslation();
  const selected = useDeviceStore((s) => s.settings.iconPack);
  const customPacks = useDeviceStore((s) => s.settings.customIconPacks);
  const setIconPack = useDeviceStore((s) => s.setIconPack);
  const addCustomIconPack = useDeviceStore((s) => s.addCustomIconPack);
  const removeCustomIconPack = useDeviceStore((s) => s.removeCustomIconPack);
  const [status, setStatus] = useState<Status>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const packs: { selection: IconPackSelection; label: string; customId?: string }[] = [
    ...ICON_PACK_OPTIONS.map(({ id, label }) => ({ selection: id as IconPackSelection, label })),
    ...customPacks.map((pack) => ({ selection: customIconPackSelection(pack.id), label: pack.name, customId: pack.id })),
  ];
  const current = packs.find((pack) => pack.selection === selected) ?? packs[0];

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // The same file again has to fire `change` again.
    e.target.value = '';
    if (!file) return;
    if (useDeviceStore.getState().settings.customIconPacks.length >= MAX_CUSTOM_ICON_PACKS) {
      setStatus({ tone: 'error', text: t('settings.iconPackTooMany', { count: MAX_CUSTOM_ICON_PACKS }) });
      return;
    }
    if (file.size > MAX_ICON_PACK_FILE_BYTES) {
      setStatus({ tone: 'error', text: t('settings.iconPackInvalid') });
      return;
    }
    const result = parseIconPackFile(await file.text(), crypto.randomUUID());
    if ('error' in result) {
      setStatus({ tone: 'error', text: t('settings.iconPackInvalid') });
      return;
    }
    addCustomIconPack(result.pack);
    const drawn = Object.keys(result.pack.icons).length;
    setStatus(drawn < ICON_NAMES.length
      ? { tone: 'muted', text: t('settings.iconPackPartial', { count: drawn, total: ICON_NAMES.length }) }
      : null);
  };

  const saveTemplate = async () => {
    try {
      const chosen = await save({
        defaultPath: 'emerald-cut.json',
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (!chosen) return;
      await invoke('write_file', { path: withEnding(chosen, 'json'), content: iconPackTemplate('Emerald Cut') });
      setStatus(null);
    } catch (err) {
      console.error('[icon packs] saving the template failed', err);
      setStatus({ tone: 'error', text: t('settings.iconPackTemplateFailed') });
    }
  };

  return (
    <SettingsSection title={t('settings.iconPacks')} description={t('settings.iconPacksHint')}>
      <SettingsCardBody>
        <div className="start-icon-packs" role="group" aria-label={t('settings.iconPacks')}>
          {packs.map((pack) => (
            <SettingsChoiceButton
              key={pack.selection}
              active={pack.selection === selected}
              layout="card"
              className="start-icon-pack"
              onClick={() => { setIconPack(pack.selection); setStatus(null); }}
            >
              <PackSample pack={resolveIconPack(pack.selection, customPacks)} />
              <span className="start-icon-pack-name">{pack.label}</span>
            </SettingsChoiceButton>
          ))}
          <button
            type="button"
            className="start-icon-pack-add"
            title={t('settings.iconPackImport')}
            aria-label={t('settings.iconPackImport')}
            onClick={() => fileInput.current?.click()}
          >
            <Plus size={14} />
          </button>
        </div>
        <div className="start-icon-pack-actions">
          <button type="button" className="start-icon-pack-action" onClick={() => void saveTemplate()}>
            <Download size={12} />
            {t('settings.iconPackTemplate')}
          </button>
          {current.customId && (
            <button
              type="button"
              className="start-icon-pack-action"
              onClick={() => { removeCustomIconPack(current.customId as string); setStatus(null); }}
            >
              <X size={12} />
              {t('settings.iconPackRemove', { name: current.label })}
            </button>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void importFile(e)}
        />
        {status && <SettingsStatus tone={status.tone} className="mt-2">{status.text}</SettingsStatus>}
      </SettingsCardBody>
    </SettingsSection>
  );
}
