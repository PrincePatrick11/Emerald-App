import type { ComponentType } from 'react';
import type { ListViewId } from '../../../lib/settings/define';
import type { OwnSectionId, SectionId } from '../../../lib/settings/catalog';
import EmojiDefaultsList from './EmojiDefaultsList';
import TabColorsList from './TabColorsList';
import SecurityPage, { SecurityValue } from './SecurityPage';
import StorageCleanup from './StorageCleanup';
import DangerSection from './DangerSection';
import ShortcutsPage from './ShortcutsPage';
import RailSettings from './RailSettings';
import { EditorSample, ImageFlow } from './SectionIntros';
import DesignThemes from '../start/DesignThemes';
import DesignIconPacks from '../start/DesignIconPacks';
import UpdatesSection from '../start/UpdatesSection';
import { LanguageCard } from '../start/StartLanguage';
import { BackupPlan, VaultBackup } from '../start/AutoBackupSections';

/**
 * What the catalog's descriptions cannot draw by themselves, registered under
 * the id they name. A record each, so a view or section the catalog names
 * without its component here is a type error.
 */

/** The editor of a `list` setting. */
export interface ListViewProps {
  value: unknown;
  onChange: (value: unknown) => void;
}

export const LIST_VIEWS: Record<ListViewId, ComponentType<ListViewProps>> = {
  emojiDefaults: EmojiDefaultsList as ComponentType<ListViewProps>,
  tabColors: TabColorsList as ComponentType<ListViewProps>,
};

/** The vault the settings page shows the settings of: the open one. */
export interface SettingsVaultProps {
  /** `''` when there is none — then only the app's sections show. */
  vaultId: string;
}

/** What a section with content of its own gets from the settings page around it. */
export interface SectionContentProps extends SettingsVaultProps {
  /** Holds the section while `true` — a recovery key not yet stored, a re-encryption under way. */
  onBlockClose: (blocked: boolean) => void;
  /** Removes the vault from the list — with its files on `deleteFiles` — and goes back to the vaults. */
  onRemoveVault: (deleteFiles: boolean) => Promise<void>;
}

/** A section's own content, drawn after its rows. */
export const SECTION_CONTENT: Record<OwnSectionId, ComponentType<SectionContentProps>> = {
  backupPlan: BackupPlan,
  updates: UpdatesSection,
  shortcuts: ShortcutsPage,
  images: StorageCleanup,
  rail: RailSettings,
  security: SecurityPage,
  backup: VaultBackup,
  danger: DangerSection,
};

/** The design section's two choices of look: the theme, then the icon pack. */
function DesignLook() {
  return (
    <>
      <DesignThemes />
      <DesignIconPacks />
    </>
  );
}

/** A card above a section's rows that shows what they do: a sample, a chain. */
export const SECTION_INTRO: Partial<Record<SectionId, ComponentType>> = {
  general: LanguageCard,
  design: DesignLook,
  editor: EditorSample,
  images: ImageFlow,
};

/**
 * The short value of a section whose rows do not say it, beside the
 * section's heading on the settings page.
 */
export const SECTION_VALUE: Partial<Record<SectionId, ComponentType<SettingsVaultProps>>> = {
  security: SecurityValue,
};

/** A section that a later version brings: listed greyed out with the version, not to open. */
export const SECTION_SOON: Partial<Record<SectionId, string>> = {
  sync: '0.3.0',
};
