import type { ComponentType } from 'react';
import type { ListViewId } from '../../../lib/settings/define';
import type { OwnSectionId } from '../../../lib/settings/catalog';
import EmojiDefaultsList from './EmojiDefaultsList';
import SecurityPage from './SecurityPage';
import StorageCleanup from './StorageCleanup';
import SyncPage from './SyncPage';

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
};

/** What a section with content of its own gets from the window around it. */
export interface SectionContentProps {
  onClose: () => void;
  /** Keeps the window open while `true` — a recovery key not yet stored. */
  onBlockClose: (blocked: boolean) => void;
}

/** A section's own content, drawn after its rows. */
export const SECTION_CONTENT: Record<OwnSectionId, ComponentType<SectionContentProps>> = {
  security: SecurityPage,
  storage: StorageCleanup,
  sync: SyncPage,
};
