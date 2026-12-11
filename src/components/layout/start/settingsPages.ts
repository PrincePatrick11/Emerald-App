import { VAULT_SECTIONS, isAppSection, type SectionId } from '../../../lib/settings/catalog';
import { SECTION_SOON } from '../settings/settingViews';

/**
 * The pages of Settings (Z10): the app's sections, the open vault's
 * sections — both from the catalog — and "Vaults", the choice of vault at the
 * foot of the navigation.
 */
export type SettingsPageId = SectionId | 'vaults';

export const VAULTS_PAGE = 'vaults' satisfies SettingsPageId;

/**
 * Whether a page can open: "Vaults" and the app's sections always; a vault's
 * section only while a vault is open — never one a later version brings
 * (`SECTION_SOON`), nor one the catalog keeps elsewhere.
 */
export function canOpenSettingsPage(page: SettingsPageId, vaultOpen: boolean): boolean {
  if (page === VAULTS_PAGE) return true;
  if (SECTION_SOON[page]) return false;
  if (isAppSection(page)) return true;
  return vaultOpen && VAULT_SECTIONS.some((s) => s.id === page);
}
