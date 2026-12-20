import { useTranslation } from 'react-i18next';
import TagInput, { type DraftTag } from '../../ui/TagInput';
import { useTagMap, visibleTags } from '../../../store/tagStore';
import SidebarSection, { SidebarEmpty } from './SidebarSection';
import type { BlockTagChip } from '../../ui/TagInput';

/** Open/closed state of the tags; reading and editing share it. */
const OPEN_KEY = 'entry-sidebar-tags-open';

/** The user's tags and the blocks' that are not in the trash. */
function useTagCount(tags: string[], blockTags: readonly BlockTagChip[]): number {
  const tagMap = useTagMap();
  return visibleTags(tags, tagMap).length + blockTags.filter((tag) => tagMap.has(tag.id)).length;
}

/**
 * The tags when editing: the same section as when reading (`TagsSection`,
 * same counter, same open/closed state), the chips with "×", and below them the field
 * "Add tag …". A template's page shows it this way;
 * the entry's head uses `TagInput inline`. `blockTags` are those the entry's blocks give,
 * after the user's and marked as theirs (`useEntryBlockSources`).
 */
export default function TagsField({ tags, onChange, blockTags = [] }: {
  tags: string[];
  onChange: (tags: string[], picked?: string) => void;
  blockTags?: readonly BlockTagChip[];
}) {
  const { t } = useTranslation();
  const count = useTagCount(tags, blockTags);
  return (
    <SidebarSection storageKey={OPEN_KEY} label={t('properties.tags')} count={count}>
      {count === 0 && <SidebarEmpty>{t('properties.noTags')}</SidebarEmpty>}
      <div className="mt-1"><TagInput tags={tags} onChange={onChange} blockTags={blockTags} /></div>
    </SidebarSection>
  );
}

/**
 * The tags in a window that saves only on "Save" (a task, a picture): the
 * same section, with a tag typed here as a draft that Save creates
 * (`commitDraftTags`). Its chips do not open the tag window — it would
 * leave the unsaved window behind.
 */
export function DraftTagsField({ tags, onChange, drafts, onDraftsChange, pending, onPendingChange }: {
  tags: string[];
  onChange: (tags: string[]) => void;
  drafts: DraftTag[];
  onDraftsChange: (drafts: DraftTag[]) => void;
  /** The typed, not yet confirmed name (`TagInput`'s `pending`). */
  pending: string;
  onPendingChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  const count = useTagCount(tags, []) + drafts.filter((d) => tags.includes(d.id)).length;
  return (
    <SidebarSection storageKey={OPEN_KEY} label={t('properties.tags')} count={count}>
      {count === 0 && <SidebarEmpty>{t('properties.noTags')}</SidebarEmpty>}
      <div className="mt-1"><TagInput tags={tags} onChange={onChange} drafts={drafts} onDraftsChange={onDraftsChange} pending={pending} onPendingChange={onPendingChange} /></div>
    </SidebarSection>
  );
}

/** The tags in the read view: a section with a counter, the chips below it. */
export function TagsSection({ tags, blockTags = [] }: { tags: string[]; blockTags?: readonly BlockTagChip[] }) {
  const { t } = useTranslation();
  const count = useTagCount(tags, blockTags);
  return (
    <SidebarSection storageKey={OPEN_KEY} label={t('properties.tags')} count={count}>
      {count === 0
        ? <SidebarEmpty>{t('properties.noTags')}</SidebarEmpty>
        // Like a row: the chip starts where the icons of the rows start
        // (10px), and a 24px chip plus `py-1` gives their 32px height.
        : <div className="pl-2.5 pr-3 py-1"><TagInput tags={tags} onChange={() => {}} readOnly chipSize="row" blockTags={blockTags} /></div>}
    </SidebarSection>
  );
}
