import { Archive, type LucideIcon } from 'lucide-react';
import { APART_SECTIONS, LISTED_SECTIONS, PAGE_SECTIONS, SETTINGS_SECTIONS, isDeviceSection, type SectionId } from '../../../lib/settings/catalog';
import { SECTION_SOON } from '../settings/settingViews';

/**
 * The pages of the cockpit besides its overview: every section the settings
 * list shows and the danger zone (from the catalog), and under a line General
 * followed by the two that the overview shows as cards of their own — the
 * design and the backup. None of these three needs a vault: they belong to the
 * installation.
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

/** The sections the overview lists. */
export const COCKPIT_SECTIONS = LISTED_SECTIONS;
/** The sections a page's navigation offers: those and the ones only a page shows (the danger zone). */
export const COCKPIT_PAGE_SECTIONS = PAGE_SECTIONS;
/** The sections first under the line (General), before design and backup. Not on the overview: a page's navigation leads there. */
export const COCKPIT_APART_SECTIONS = APART_SECTIONS;

/** A page of the cockpit: a section of the catalog (listed, page-only or apart), the design or the backup. */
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
