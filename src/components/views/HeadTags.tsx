import type { ReactNode } from 'react';
import { tagListChange } from '../../lib/tagRefs';
import { PageHeadTags } from '../ui/PageHead';
import TagInput, { type BlockTagChip } from '../ui/TagInput';

/**
 * The tags in the head of an entry or a task: chips that open the tag window;
 * editing, with "×" and "+ Tag". Reading without tags, nothing.
 *
 * Saved at once, one change after another: `onChange` gets what this list adds
 * and removes against the one it was made from, to apply to the tags as every
 * earlier save left them — a quick second change never overwrites a first one
 * still being saved.
 */
export default function HeadTags({ tags, isEditing, onChange, blockTags = [], after }: {
  tags: string[];
  isEditing: boolean;
  onChange: (change: (current: readonly string[]) => string[]) => void;
  blockTags?: readonly BlockTagChip[];
  /** Behind "+ Tag" (an entry's "+ Task"). */
  after?: ReactNode;
}) {
  if (!isEditing) {
    if (tags.length === 0 && blockTags.length === 0) return null;
    return <PageHeadTags><TagInput tags={tags} onChange={() => {}} readOnly blockTags={blockTags} /></PageHeadTags>;
  }
  return (
    <PageHeadTags>
      <TagInput
        tags={tags}
        onChange={(next, picked) => onChange(tagListChange(tags, next, picked))}
        blockTags={blockTags}
        inline
        after={after}
      />
    </PageHeadTags>
  );
}
