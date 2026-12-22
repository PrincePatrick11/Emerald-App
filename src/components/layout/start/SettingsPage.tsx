import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, type LucideIcon } from '../../../lib/emeraldIconSet';
import HelpTip from '../settings/HelpTip';
import SearchField from '../../ui/SearchField';
import SettingsSectionView from '../settings/SettingsSectionView';
import { VaultSign, useVaultColorStyle } from '../../ui/VaultSign';
import { DEFAULT_VAULT_LOOK } from '../../../lib/vaultSymbols';
import { SECTION_SOON, SECTION_VALUE, type SectionContentProps } from '../settings/settingViews';
import { APP_SECTIONS, SETTINGS_SECTIONS, VAULT_SECTIONS } from '../../../lib/settings/catalog';
import { searchSettings, type SettingsHit } from '../../../lib/settings/search';
import { VAULTS_PAGE, canOpenSettingsPage, type SettingsPageId } from './settingsPages';
import { openSettingsPage } from '../../../store/vaultPickerStore';
import { flashReveal, scrollIntoViewCentered } from '../../../lib/reveal';
import type { Vault as VaultRecord } from '../../../lib/vaultManager';

/**
 * The settings page (Z10): one page, the navigation on the left and the open page
 * on the right. The navigation has the search at the top, then APP — this
 * installation's sections —, then the open vault's sign and name over its
 * sections, and apart at its foot "Vaults", the choice of vault — an entry like
 * the others, with the number of vaults. Where a
 * section stands says what it applies to: everything under the vault's name is
 * that vault's, everything under APP this installation's. Without an open
 * vault the vault part stays, its sections greyed out and without a name.
 *
 * `blocked` holds the page: no other can be chosen (a recovery key not yet
 * stored, a re-encryption under way). `vaultsPage` is what "Vaults" shows.
 */
export default function SettingsPage({ page, blocked, vault, vaultCount, vaultsPage, ...contentProps }: {
  page: SettingsPageId;
  blocked: boolean;
  /** The open vault, `null` with none. */
  vault: VaultRecord | null;
  /** How many vaults the list holds, beside "Vaults" at the navigation's foot. */
  vaultCount: number;
  vaultsPage: ReactNode;
} & SectionContentProps) {
  const { t } = useTranslation();
  const vaultOpen = vault !== null;
  const vaultStyle = useVaultColorStyle(vault?.color ?? DEFAULT_VAULT_LOOK.color);
  const section = page === VAULTS_PAGE ? undefined : SETTINGS_SECTIONS.find((s) => s.id === page);
  const label = section ? t(section.labelKey) : t('start.vaults');
  const help = section && 'helpKey' in section ? t(section.helpKey) : undefined;
  const Value = section ? SECTION_VALUE[section.id] : undefined;
  const [query, setQuery] = useState('');
  // The row a search hit leads to, marked once its section shows.
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    const row = document.querySelector<HTMLElement>(`.settings-page-main [data-setting="${CSS.escape(target)}"]`);
    setTarget(null);
    if (!row) return;
    scrollIntoViewCentered(row);
    flashReveal(row, 'settings-row-found', 1600);
  }, [target, page]);

  const go = (id: SettingsPageId) => {
    if (blocked && id !== page) return;
    openSettingsPage(id);
  };

  // `note`: small and muted after the name — a later section's version, the number of vaults.
  const navItem = (id: SettingsPageId, Item: LucideIcon, labelKey: string, note?: string) => {
    const soon = id !== VAULTS_PAGE ? SECTION_SOON[id] : undefined;
    const after = soon ?? note;
    return (
      <button
        key={id}
        type="button"
        data-section={id}
        title={t(labelKey)}
        aria-label={after ? `${t(labelKey)} ${after}` : t(labelKey)}
        aria-current={id === page ? 'page' : undefined}
        disabled={!canOpenSettingsPage(id, vaultOpen) || (blocked && id !== page)}
        onClick={() => go(id)}
        // `border-transparent` as the base: the theme rule gives the active item a 1px border.
        className={`settings-page-nav-item border border-transparent ${id === page ? 'settings-nav-item-active' : 'settings-nav-item-idle'}${id === 'danger' ? ' settings-page-nav-item-danger' : ''}`}
      >
        <Item size={16} />
        <span className="truncate">{t(labelKey)}</span>
        {after && <span className="settings-page-nav-note">{after}</span>}
      </button>
    );
  };

  const hits = query.trim() ? searchSettings(query, t, (id) => canOpenSettingsPage(id, vaultOpen)) : null;
  const openHit = (hit: SettingsHit) => {
    if (blocked && hit.section !== page) return;
    openSettingsPage(hit.section);
    setQuery('');
    if (hit.setting) setTarget(hit.setting);
  };

  return (
    <div className="settings-page">
      <nav className="settings-page-nav" aria-label={t('nav.settings')}>
        <SearchField
          value={query}
          onValueChange={setQuery}
          placeholder={t('start.searchPlaceholder')}
          aria-label={t('start.searchPlaceholder')}
          className="settings-page-search"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hits?.[0]) openHit(hits[0]);
            if (e.key === 'Escape' && query) {
              // Clears the search, not the settings page.
              e.preventDefault();
              setQuery('');
            }
          }}
        />
        {hits ? (
          <ul className="settings-page-hits" aria-label={t('start.searchResults')}>
            {hits.length === 0 && <li className="settings-page-hits-none">{t('start.searchNone')}</li>}
            {hits.map((hit) => {
              const hitSection = SETTINGS_SECTIONS.find((s) => s.id === hit.section)!;
              const Icon = hitSection.icon;
              return (
                <li key={`${hit.section}:${hit.setting ?? ''}`}>
                  <button type="button" className="settings-page-hit" disabled={blocked && hit.section !== page} onClick={() => openHit(hit)}>
                    <Icon size={14} className="shrink-0" />
                    <span className="min-w-0">
                      <span className="block line-clamp-2">{hit.label}</span>
                      {hit.setting && <span className="settings-page-hit-section">{t(hitSection.labelKey)}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            <p className="settings-page-nav-group">{t('start.groupApp')}</p>
            {APP_SECTIONS.map((s) => navItem(s.id, s.icon, s.labelKey))}
            <hr className="settings-page-nav-rule" />
            <p className="settings-page-nav-group">{t('start.groupVault')}</p>
            {vault && (
              <p className="settings-page-nav-vault" style={vaultStyle} title={vault.name}>
                <VaultSign symbol={vault.symbol} size={16} className="shrink-0 text-[color:var(--vault-color)]" />
                <span className="truncate">{vault.name}</span>
              </p>
            )}
            {/* Without an open vault greyed out (`canOpenSettingsPage`). */}
            {VAULT_SECTIONS.map((s) => navItem(s.id, s.icon, s.labelKey))}
          </>
        )}
        <div className="settings-page-nav-foot">
          {navItem(VAULTS_PAGE, ArrowLeftRight, 'start.vaults', String(vaultCount))}
        </div>
      </nav>
      <div className="settings-page-main">
        <div className="settings-page-head">
          {section && <section.icon size={18} className={`settings-page-head-icon${section.id === 'danger' ? ' settings-page-head-icon-danger' : ''}`} />}
          <h2 className="settings-page-head-title" tabIndex={-1}>{label}</h2>
          {help && <HelpTip text={help} label={label} />}
          {Value && (
            <span className="settings-page-head-value">
              <Value vaultId={contentProps.vaultId} />
            </span>
          )}
        </div>
        {/* Keyed on the vault too: another vault opened starts the section afresh. */}
        {section
          ? <SettingsSectionView key={`${section.id}:${contentProps.vaultId}`} section={section} {...contentProps} />
          : vaultsPage}
      </div>
    </div>
  );
}
