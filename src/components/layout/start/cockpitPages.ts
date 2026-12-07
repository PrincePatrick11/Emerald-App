import { Archive, type LucideIcon } from 'lucide-react';
import { LISTED_SECTIONS, SETTINGS_SECTIONS, isDeviceSection, type SectionId } from '../../../lib/settings/catalog';
import { SECTION_SOON } from '../settings/settingViews';

/**
 * The pages of the cockpit besides its overview: every section the settings
 * list shows (from the catalog), and under a line the two that the overview
 * shows as cards of their own — the design and the backup. Neither of those
 * two needs a vault: the design and the backup belong to the installation.
 */
export interface CockpitExtraPage {
  id: 'design' | 'backup';
  icon: LucideIcon;
  labelKey: string;
}

/** Icon and name as the catalog gives them to the design's settings. */
const designSection = SETTINGS_SECTIONS.find((s) => s.id === 'design')!;

export const DESIGN_PAGE: CockpitExtraPage = { id: 'design', icon: designSection.icon, labelKey: designSection.labelKey };
export const BACKUP_PAGE: CockpitExtraPage = { id: 'backup', icon: Archive, labelKey: 'start.backup' };

export const COCKPIT_EXTRA_PAGES: readonly CockpitExtraPage[] = [DESIGN_PAGE, BACKUP_PAGE];

export const COCKPIT_SECTIONS = LISTED_SECTIONS;

/** A page of the cockpit: a section of the settings list, the design or the backup. */
export type CockpitPageId = SectionId | CockpitExtraPage['id'];

/**
 * Whether a page can open: design and backup always, and so a section whose
 * settings all belong to this installation (`isDeviceSection`); any other
 * section only with a vault to set — and, while that vault's settings cannot
 * be read (`settingsReadable` false: its folder is missing or denied), only a
 * section that needs no settings file; never one a later version brings (`SECTION_SOON`).
 */
export function canOpenCockpitPage(page: CockpitPageId, hasVault: boolean, settingsReadable = true): boolean {
  if (COCKPIT_EXTRA_PAGES.some((p) => p.id === page)) return true;
  if (SECTION_SOON[page as SectionId]) return false;
  if (isDeviceSection(page as SectionId)) return true;
  const section = SETTINGS_SECTIONS.find((s) => s.id === page);
  const withoutFile = Boolean(section && 'withoutSettingsFile' in section && section.withoutSettingsFile);
  return hasVault && (settingsReadable || withoutFile);
}
