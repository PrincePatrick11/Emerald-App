import { useTranslation } from 'react-i18next';
import type { LucideIcon } from 'lucide-react';
import HelpTip from '../settings/HelpTip';
import SettingsSectionView from '../settings/SettingsSectionView';
import { SECTION_VALUE, type SectionContentProps } from '../settings/settingViews';
import { BACKUP_PAGE, COCKPIT_EXTRA_PAGES, COCKPIT_SECTIONS, DESIGN_PAGE, canOpenCockpitPage, type CockpitPageId } from './cockpitPages';
import StartAppearance from './StartAppearance';
import StartAutoBackup from './StartAutoBackup';
import { openCockpitPage } from '../../../store/vaultPickerStore';

/**
 * A page of the cockpit opened beside the overview (Z9 "Editor offen"): on
 * the left the pages — the settings' sections, under a line design and
 * backup — and on the right the open one, its heading and its cards.
 * `blocked` holds the page: the other pages cannot be chosen. Without a
 * vault to set (`vaultId` empty) only design, backup and the sections of this
 * installation's settings can be chosen (`canOpenCockpitPage`).
 */
export default function CockpitPage({ page, blocked, settingsReadable, ...contentProps }: {
  page: CockpitPageId;
  blocked: boolean;
  /** `false`: the vault's settings cannot be read — only a section that needs no settings file opens. */
  settingsReadable: boolean;
} & SectionContentProps) {
  const { t } = useTranslation();
  const section = COCKPIT_SECTIONS.find((s) => s.id === page);
  const extra = COCKPIT_EXTRA_PAGES.find((p) => p.id === page);
  const Icon = section?.icon ?? extra?.icon;
  const label = t(section?.labelKey ?? extra?.labelKey ?? '');
  const help = section && 'helpKey' in section ? t(section.helpKey) : undefined;
  const Value = section ? SECTION_VALUE[section.id] : undefined;

  const navItem = (id: CockpitPageId, Item: LucideIcon, labelKey: string) => (
    <button
      key={id}
      type="button"
      data-section={id}
      aria-current={id === page ? 'page' : undefined}
      disabled={!canOpenCockpitPage(id, Boolean(contentProps.vaultId), settingsReadable) || (blocked && id !== page)}
      onClick={() => openCockpitPage(id)}
      // `border-transparent` as the base: the theme rule gives the active item a 1px border.
      className={`cockpit-nav-item border border-transparent ${id === page ? 'settings-nav-item-active' : 'settings-nav-item-idle'}`}
    >
      <Item size={16} />
      <span className="truncate">{t(labelKey)}</span>
    </button>
  );

  return (
    <div className="cockpit-page">
      <nav className="cockpit-nav" aria-label={t('nav.settings')}>
        {COCKPIT_SECTIONS.map((s) => navItem(s.id, s.icon, s.labelKey))}
        <hr className="cockpit-nav-rule" />
        {COCKPIT_EXTRA_PAGES.map((p) => navItem(p.id, p.icon, p.labelKey))}
      </nav>
      <div className="cockpit-main">
        <div className="cockpit-head">
          {Icon && <Icon size={18} className="cockpit-head-icon" />}
          <h2 className="cockpit-head-title">{label}</h2>
          {help && <HelpTip text={help} label={label} />}
          {Value && (
            <span className="cockpit-head-value">
              <Value vaultId={contentProps.vaultId} vaultOpen={contentProps.vaultOpen} />
            </span>
          )}
        </div>
        {/* Keyed on the vault too: another vault chosen in the crumb starts the section afresh. */}
        {section && <SettingsSectionView key={`${section.id}:${contentProps.vaultId}`} section={section} {...contentProps} />}
        {page === DESIGN_PAGE.id && <StartAppearance />}
        {page === BACKUP_PAGE.id && <StartAutoBackup />}
      </div>
    </div>
  );
}
